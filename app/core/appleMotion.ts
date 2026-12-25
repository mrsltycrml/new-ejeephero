import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

/**
 * Apple WWDC *Designing Fluid Interfaces* momentum projection formula:
 * `(v / 1000) * d / (1 - d)` where `v` is velocity in px/sec and `d` is
 * deceleration rate per millisecond (0.998 = normal scroll, 0.99 = fast).
 */
export function projectMomentum(velocityPxPerSec: number, decelerationRate = 0.998): number {
  if (!Number.isFinite(velocityPxPerSec) || velocityPxPerSec === 0) return 0;
  if (!Number.isFinite(decelerationRate) || decelerationRate <= 0) return 0;
  const d = Math.min(0.9999, decelerationRate);
  const projected = ((velocityPxPerSec / 1000) * d) / (1 - d);
  return projected === 0 ? 0 : projected;
}

/**
 * Apple WWDC rubber-banding progressive resistance formula:
 * `(overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot))`
 */
export function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  if (
    !Number.isFinite(overshoot) ||
    overshoot === 0 ||
    !Number.isFinite(dimension) ||
    dimension <= 0 ||
    !Number.isFinite(constant) ||
    constant <= 0
  ) {
    return 0;
  }
  const result = (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
  return result === 0 ? 0 : result;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface VelocitySample {
  time: number;
  value: number;
}

function recordVelocitySample(samples: VelocitySample[], value: number, time: number): void {
  samples.push({ time, value });
  const cutoff = time - 120;
  while (samples.length > 2 && samples[0].time < cutoff) {
    samples.shift();
  }
}

function computeVelocity(samples: VelocitySample[], now: number): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  if (now - last.time > 100) return 0;
  const first = samples[0];
  const dt = (last.time - first.time) / 1000;
  if (dt <= 0.001) return 0;
  const v = (last.value - first.value) / dt;
  return Number.isFinite(v) ? v : 0;
}

interface SpringState {
  rafId: number | null;
  pos: number;
  vel: number;
  lastTime: number;
}

function stopSpring(state: SpringState): void {
  if (state.rafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(state.rafId);
  }
  state.rafId = null;
}

function startSpring(
  state: SpringState,
  target: number,
  initialVelocity: number,
  response: number,
  dampingFraction: number,
  onUpdate: (pos: number) => void,
  onComplete?: () => void,
): void {
  stopSpring(state);
  if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function') {
    state.pos = target;
    state.vel = 0;
    onUpdate(target);
    onComplete?.();
    return;
  }

  state.vel = Number.isFinite(initialVelocity) ? initialVelocity : 0;
  state.lastTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const omega = (2 * Math.PI) / Math.max(0.08, response);
  const stiffness = omega * omega;
  const damping = 2 * dampingFraction * omega;
  const subSteps = 4;

  const step = (now: number) => {
    const rawDt = (now - state.lastTime) / 1000;
    state.lastTime = now;
    const frameDt = Math.min(0.032, Math.max(0.001, rawDt));
    const dt = frameDt / subSteps;

    for (let i = 0; i < subSteps; i += 1) {
      const displacement = state.pos - target;
      const accel = -stiffness * displacement - damping * state.vel;
      state.vel += accel * dt;
      state.pos += state.vel * dt;
    }

    if (Math.abs(state.pos - target) < 0.35 && Math.abs(state.vel) < 8) {
      state.pos = target;
      state.vel = 0;
      state.rafId = null;
      onUpdate(target);
      onComplete?.();
      return;
    }

    onUpdate(state.pos);
    state.rafId = requestAnimationFrame(step);
  };

  state.rafId = requestAnimationFrame(step);
}

export interface UseSpringSheetOptions {
  expanded: boolean;
  onToggle: () => void;
  maxDragUp?: number;
  maxDragDown?: number;
}

export interface UseSpringSheetResult {
  dragOffsetY: number;
  isDragging: boolean;
  handleProps: {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void;
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void;
    onClick: (e: ReactMouseEvent<HTMLElement>) => void;
    style: CSSProperties;
  };
  style: CSSProperties;
}

export function useSpringSheet({
  expanded,
  onToggle,
  maxDragUp = 96,
  maxDragDown = 140,
}: UseSpringSheetOptions): UseSpringSheetResult {
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const springRef = useRef<SpringState>({ rafId: null, pos: 0, vel: 0, lastTime: 0 });
  const pointerIdRef = useRef<number | null>(null);
  const startYRef = useRef(0);
  const grabOffsetRef = useRef(0);
  const movedRef = useRef(false);
  const suppressClickRef = useRef(false);
  const samplesRef = useRef<VelocitySample[]>([]);
  const expandedRef = useRef(expanded);
  const onToggleRef = useRef(onToggle);

  expandedRef.current = expanded;
  onToggleRef.current = onToggle;

  useEffect(() => {
    return () => {
      stopSpring(springRef.current);
    };
  }, []);

  const applyBounds = useCallback(
    (rawDelta: number): number => {
      if (!expandedRef.current) {
        if (rawDelta < 0) {
          const abs = -rawDelta;
          if (abs <= maxDragUp) return rawDelta;
          return -(maxDragUp + rubberband(abs - maxDragUp, maxDragUp));
        }
        return rubberband(rawDelta, Math.max(24, maxDragDown * 0.45));
      }

      if (rawDelta > 0) {
        if (rawDelta <= maxDragDown) return rawDelta;
        return maxDragDown + rubberband(rawDelta - maxDragDown, maxDragDown);
      }
      return -rubberband(-rawDelta, Math.max(24, maxDragUp * 0.45));
    },
    [maxDragUp, maxDragDown],
  );

  const settleToZero = useCallback((initialVelocity: number, isFlick: boolean) => {
    startSpring(
      springRef.current,
      0,
      initialVelocity,
      isFlick ? 0.32 : 0.28,
      isFlick ? 0.84 : 1.0,
      (pos) => setDragOffsetY(pos),
      () => setDragOffsetY(0),
    );
  }, []);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    stopSpring(springRef.current);
    pointerIdRef.current = e.pointerId;
    startYRef.current = e.clientY;
    grabOffsetRef.current = springRef.current.pos;
    movedRef.current = false;
    suppressClickRef.current = false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    samplesRef.current = [{ time: now, value: springRef.current.pos }];
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events where pointer capture isn't supported.
    }
  }, []);

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (pointerIdRef.current !== e.pointerId) return;
      const rawDelta = e.clientY - startYRef.current + grabOffsetRef.current;
      if (!movedRef.current && Math.abs(e.clientY - startYRef.current) >= 6) {
        movedRef.current = true;
      }
      const next = applyBounds(rawDelta);
      springRef.current.pos = next;
      springRef.current.vel = 0;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      recordVelocitySample(samplesRef.current, next, now);
      setDragOffsetY(next);
    },
    [applyBounds],
  );

  const finishPointer = useCallback(
    (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
      if (pointerIdRef.current !== e.pointerId) return;
      pointerIdRef.current = null;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore capture release failures.
      }
      setIsDragging(false);

      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const velocityY = cancelled ? 0 : computeVelocity(samplesRef.current, now);
      const rawDelta = springRef.current.pos;
      const projected = rawDelta + projectMomentum(velocityY, 0.998);
      const isFlick = Math.abs(velocityY) >= 220;

      if (!cancelled && movedRef.current) {
        suppressClickRef.current = true;
        const shouldExpand = !expandedRef.current && (rawDelta < -48 || projected < -56);
        const shouldCollapse = expandedRef.current && (rawDelta > 48 || projected > 56);
        if (shouldExpand || shouldCollapse) {
          onToggleRef.current();
          settleToZero(velocityY * 0.2, true);
          return;
        }
        settleToZero(velocityY * 0.5, isFlick);
        return;
      }

      if (Math.abs(rawDelta) > 0.5) {
        settleToZero(0, false);
      } else {
        springRef.current.pos = 0;
        setDragOffsetY(0);
      }
    },
    [settleToZero],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => finishPointer(e, false),
    [finishPointer],
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => finishPointer(e, true),
    [finishPointer],
  );

  const onClick = useCallback((e: ReactMouseEvent<HTMLElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    onToggleRef.current();
  }, []);

  const isOffset = Math.abs(dragOffsetY) > 0.1;
  const style: CSSProperties = isOffset
    ? {
        transform: `translate3d(0, ${dragOffsetY.toFixed(2)}px, 0)`,
        willChange: 'transform',
      }
    : isDragging
      ? { willChange: 'transform' }
      : {};

  return {
    dragOffsetY,
    isDragging,
    handleProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onClick,
      style: { touchAction: 'none', userSelect: 'none' },
    },
    style,
  };
}

export interface UseSpringDrawerOptions {
  open: boolean;
  onClose: () => void;
}

export interface UseSpringDrawerResult {
  rendered: boolean;
  translateX: number;
  scrimProgress: number;
  isDragging: boolean;
  drawerProps: {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void;
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void;
    style: CSSProperties;
  };
  handleClose: () => void;
}

function getDrawerWidth(): number {
  if (typeof window === 'undefined') return 420;
  return Math.min(448, Math.max(280, window.innerWidth || 420));
}

export function useSpringDrawer({ open, onClose }: UseSpringDrawerOptions): UseSpringDrawerResult {
  const [rendered, setRendered] = useState(open);
  const [translateX, setTranslateX] = useState(() => (open ? 0 : getDrawerWidth()));
  const [scrimProgress, setScrimProgress] = useState(() => (open ? 1 : 0));
  const [isDragging, setIsDragging] = useState(false);

  const springRef = useRef<SpringState>({
    rafId: null,
    pos: open ? 0 : getDrawerWidth(),
    vel: 0,
    lastTime: 0,
  });
  const widthRef = useRef<number>(getDrawerWidth());
  const pointerIdRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const grabOffsetRef = useRef(0);
  const axisLockRef = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const samplesRef = useRef<VelocitySample[]>([]);
  const onCloseRef = useRef(onClose);
  const wasOpenRef = useRef(open);
  const closingViaHandleRef = useRef(false);

  onCloseRef.current = onClose;

  const updateProgress = useCallback((x: number) => {
    const w = Math.max(1, widthRef.current);
    const p = Math.max(0, Math.min(1, 1 - x / w));
    setTranslateX(x);
    setScrimProgress(p);
  }, []);

  const animateClosed = useCallback(
    (initialVelocity: number, notifyParent: boolean) => {
      const target = getDrawerWidth();
      widthRef.current = target;
      closingViaHandleRef.current = notifyParent;
      startSpring(
        springRef.current,
        target,
        initialVelocity,
        0.22,
        1.0,
        updateProgress,
        () => {
          setRendered(false);
          if (closingViaHandleRef.current) {
            closingViaHandleRef.current = false;
            onCloseRef.current();
          }
        },
      );
    },
    [updateProgress],
  );

  useEffect(() => {
    const prevOpen = wasOpenRef.current;
    wasOpenRef.current = open;

    if (open) {
      closingViaHandleRef.current = false;
      const w = getDrawerWidth();
      widthRef.current = w;
      setRendered(true);
      if (!prevOpen && springRef.current.pos <= 0.5) {
        springRef.current.pos = prefersReducedMotion() ? 0 : w;
        updateProgress(springRef.current.pos);
      }
      startSpring(springRef.current, 0, springRef.current.vel, 0.22, 1.0, updateProgress);
      return;
    }

    if (prevOpen && !closingViaHandleRef.current) {
      if (prefersReducedMotion() || springRef.current.pos >= getDrawerWidth() - 0.5) {
        stopSpring(springRef.current);
        const w = getDrawerWidth();
        springRef.current.pos = w;
        updateProgress(w);
        setRendered(false);
      } else {
        animateClosed(0, false);
      }
    }
  }, [open, updateProgress, animateClosed]);

  useEffect(() => {
    return () => {
      stopSpring(springRef.current);
    };
  }, []);

  const handleClose = useCallback(() => {
    if (prefersReducedMotion()) {
      stopSpring(springRef.current);
      const w = getDrawerWidth();
      springRef.current.pos = w;
      updateProgress(w);
      setRendered(false);
      onCloseRef.current();
      return;
    }
    animateClosed(0, true);
  }, [animateClosed, updateProgress]);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, button, a, [role="button"]')) return;
    widthRef.current = Math.max(240, e.currentTarget.getBoundingClientRect().width || getDrawerWidth());
    pointerIdRef.current = e.pointerId;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    grabOffsetRef.current = springRef.current.pos;
    axisLockRef.current = 'none';
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    samplesRef.current = [{ time: now, value: springRef.current.pos }];
  }, []);

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (pointerIdRef.current !== e.pointerId) return;
      const dx = e.clientX - startXRef.current;
      const dy = e.clientY - startYRef.current;

      if (axisLockRef.current === 'none') {
        if (Math.hypot(dx, dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.2) {
          axisLockRef.current = 'horizontal';
          stopSpring(springRef.current);
          setIsDragging(true);
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors on synthetic events.
          }
        } else {
          axisLockRef.current = 'vertical';
          pointerIdRef.current = null;
          return;
        }
      }

      if (axisLockRef.current !== 'horizontal') return;
      const rawX = dx + grabOffsetRef.current;
      const nextX = rawX < 0 ? -rubberband(-rawX, 64, 0.35) : rawX;
      springRef.current.pos = nextX;
      springRef.current.vel = 0;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      recordVelocitySample(samplesRef.current, nextX, now);
      updateProgress(nextX);
    },
    [updateProgress],
  );

  const finishPointer = useCallback(
    (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
      if (pointerIdRef.current !== e.pointerId) return;
      const wasHorizontal = axisLockRef.current === 'horizontal';
      pointerIdRef.current = null;
      axisLockRef.current = 'none';
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore capture release errors.
      }
      if (!wasHorizontal) return;
      setIsDragging(false);

      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const velocityX = cancelled ? 0 : computeVelocity(samplesRef.current, now);
      const rawX = springRef.current.pos;
      const w = widthRef.current;
      const projected = rawX + projectMomentum(velocityX, 0.998);

      if (!cancelled && (projected > w * 0.42 || rawX > w * 0.38 || velocityX > 650)) {
        animateClosed(Math.max(0, velocityX), true);
        return;
      }

      const isFlick = Math.abs(velocityX) >= 220;
      startSpring(
        springRef.current,
        0,
        velocityX * 0.45,
        isFlick ? 0.32 : 0.28,
        isFlick ? 0.86 : 1.0,
        updateProgress,
      );
    },
    [animateClosed, updateProgress],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => finishPointer(e, false),
    [finishPointer],
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => finishPointer(e, true),
    [finishPointer],
  );

  const style: CSSProperties = {
    transform: Math.abs(translateX) > 0.1 ? `translate3d(${translateX.toFixed(2)}px, 0, 0)` : undefined,
    willChange: isDragging || Math.abs(translateX) > 0.1 ? 'transform' : undefined,
    touchAction: 'pan-y',
  };

  return {
    rendered,
    translateX,
    scrimProgress,
    isDragging,
    drawerProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      style,
    },
    handleClose,
  };
}
