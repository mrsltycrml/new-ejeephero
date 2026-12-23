let sharedAudioCtx: AudioContext | null = null;
let audioUnlockBound = false;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function unlockAlertAudio(): void {
  if (audioUnlockBound || typeof window === 'undefined') return;
  audioUnlockBound = true;
  const resumeOnGesture = () => {
    const ctx = getOrCreateAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  };
  window.addEventListener('pointerdown', resumeOnGesture, { once: true, passive: true });
  window.addEventListener('keydown', resumeOnGesture, { once: true, passive: true });
}

function scheduleNotes(
  ctx: AudioContext,
  notes: ReadonlyArray<{ freq: number; offset: number; duration: number; gain?: number; type?: OscillatorType }>,
): void {
  try {
    const now = ctx.currentTime;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type ?? 'triangle';
      osc.frequency.setValueAtTime(note.freq, now + note.offset);
      const peak = note.gain ?? 0.16;
      gain.gain.setValueAtTime(0.001, now + note.offset);
      gain.gain.exponentialRampToValueAtTime(peak, now + note.offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + note.offset + note.duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.offset);
      osc.stop(now + note.offset + note.duration + 0.015);
    }
  } catch {
    // Ignore Web Audio autoplay restrictions before user gesture.
  }
}

function playNotes(
  notes: ReadonlyArray<{ freq: number; offset: number; duration: number; gain?: number; type?: OscillatorType }>,
): void {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') scheduleNotes(ctx, notes);
      })
      .catch(() => {});
    return;
  }
  scheduleNotes(ctx, notes);
}

export function triggerHaptic(pattern: number | number[]): void {
  if (typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore browsers blocking vibration API.
  }
}

/** Warm two-note arrival chime (D5 -> A5) for commuter boarding/drop-off alarms. */
export function playArrivalChime(): void {
  playNotes([
    { freq: 587.33, offset: 0, duration: 0.18, gain: 0.18, type: 'sine' },
    { freq: 880, offset: 0.2, duration: 0.28, gain: 0.2, type: 'sine' },
  ]);
}

/** Crisp confirmation chime (E5 -> B5) when a driver checks into a Route 1 stop. */
export function playStopCheckinChime(): void {
  playNotes([
    { freq: 659.25, offset: 0, duration: 0.12, gain: 0.14, type: 'triangle' },
    { freq: 987.77, offset: 0.14, duration: 0.2, gain: 0.16, type: 'triangle' },
  ]);
}

/** Dual-tone dashboard warning chime when a driver exceeds the 20 km/h operator speed cap. */
export function playOverspeedWarningBeep(): void {
  playNotes([
    { freq: 880, offset: 0, duration: 0.14, gain: 0.22, type: 'triangle' },
    { freq: 988, offset: 0.18, duration: 0.18, gain: 0.22, type: 'triangle' },
  ]);
}

/** Real-time dispatch chime for supervisors: urgent triple pulse (SOS) or double tone (overspeed). */
export function playDispatchAlertChime(severity: 'sos' | 'overspeed'): void {
  if (severity === 'sos') {
    playNotes([
      { freq: 1046.5, offset: 0, duration: 0.14, gain: 0.22, type: 'sawtooth' },
      { freq: 880, offset: 0.18, duration: 0.14, gain: 0.22, type: 'sawtooth' },
      { freq: 1046.5, offset: 0.36, duration: 0.24, gain: 0.24, type: 'sawtooth' },
    ]);
    return;
  }
  playNotes([
    { freq: 784, offset: 0, duration: 0.14, gain: 0.16, type: 'triangle' },
    { freq: 932.33, offset: 0.17, duration: 0.18, gain: 0.18, type: 'triangle' },
  ]);
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return 'default';
  }
}

export function sendBrowserNotification(title: string, body: string, tag?: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const opts: NotificationOptions = {
    body,
    tag,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
  };

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
    void navigator.serviceWorker.ready
      .then((reg) => reg.showNotification(title, opts))
      .catch(() => {
        try {
          new Notification(title, opts);
        } catch {
          // Ignore unsupported browser notification context.
        }
      });
    return;
  }

  try {
    new Notification(title, opts);
  } catch {
    // Some mobile contexts restrict direct Notification construction outside SW.
  }
}
