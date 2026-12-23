import { useCallback, useEffect, useRef, useState } from 'react';

export interface ActiveDriverShift {
  id: string;
  driver_id: string;
  route_id: string;
  body_number: string;
  plate_number: string;
  passenger_count: number;
  max_capacity: number;
  is_active: boolean;
  created_at: string;
  ended_at: string | null;
}

export interface AvailableFleetUnit {
  body_number: string;
  plate_number: string;
  in_use_elsewhere?: boolean;
}

export interface StopChecklistRow {
  id: string;
  name: string;
  sequence_order: number;
  latitude: number;
  longitude: number;
  geofence_radius_meters: number;
  visited: boolean;
  isNextRequired: boolean;
  distanceMeters: number | null;
}

export interface DriverToast {
  id: string;
  tone: 'success' | 'warning' | 'danger';
  message: string;
}

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
}

let sharedAudioCtx: AudioContext | null = null;

/**
 * Plays a short, high-contrast dual-tone dashboard warning chime using Web Audio API
 * when the driver exceeds the 20 km/h operator speed cap. Safe no-op if audio is blocked.
 */
export function playOverspeedWarningBeep(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }

    const now = sharedAudioCtx.currentTime;
    const playTone = (freq: number, startOffset: number, duration: number) => {
      if (!sharedAudioCtx) return;
      const osc = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.22, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(sharedAudioCtx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.01);
    };

    playTone(880, 0, 0.14);
    playTone(988, 0.18, 0.18);
  } catch {
    // Ignore Web Audio autoplay restrictions before user gesture
  }
}

/**
 * Requests and maintains a Web Screen Wake Lock (`navigator.wakeLock?.request('screen')`)
 * while `enabled` is true, automatically re-acquiring on `document.visibilitychange`.
 */
export function useScreenWakeLock(enabled: boolean): {
  wakeLockActive: boolean;
  wakeLockSupported: boolean;
  reacquireWakeLock: () => Promise<void>;
} {
  const supported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof (navigator as Navigator & { wakeLock?: { request?: unknown } }).wakeLock?.request ===
      'function';

  const [wakeLockActive, setWakeLockActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  const releaseCurrent = useCallback(async () => {
    const current = sentinelRef.current;
    sentinelRef.current = null;
    if (current && !current.released) {
      try {
        await current.release();
      } catch {
        // Ignore release errors
      }
    }
    setWakeLockActive(false);
  }, []);

  const acquire = useCallback(async () => {
    if (!enabled || !supported || typeof document === 'undefined') return;
    if (document.visibilityState !== 'visible') return;
    if (sentinelRef.current && !sentinelRef.current.released) {
      setWakeLockActive(true);
      return;
    }
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      const sentinel = await nav.wakeLock?.request('screen');
      if (!sentinel) return;
      sentinelRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener?.('release', () => {
        if (sentinelRef.current === sentinel) {
          setWakeLockActive(false);
        }
      });
    } catch {
      setWakeLockActive(false);
    }
  }, [enabled, supported]);

  useEffect(() => {
    if (!enabled) {
      void releaseCurrent();
      return;
    }

    void acquire();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquire();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      void releaseCurrent();
    };
  }, [enabled, acquire, releaseCurrent]);

  return {
    wakeLockActive,
    wakeLockSupported: supported,
    reacquireWakeLock: acquire,
  };
}
