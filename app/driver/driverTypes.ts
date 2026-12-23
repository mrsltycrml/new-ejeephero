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

export { playOverspeedWarningBeep } from '../core/alertSound';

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
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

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
    if (!enabledRef.current || !supported || typeof document === 'undefined') return;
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
      // Guard against shift ending while request('screen') was still pending.
      if (!enabledRef.current || document.visibilityState !== 'visible') {
        try {
          await sentinel.release();
        } catch {
          // Ignore release errors
        }
        setWakeLockActive(false);
        return;
      }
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
  }, [supported]);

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
