import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playStopCheckinChime, triggerHaptic } from '../core/alertSound';
import { useI18n } from '../core/i18n';
import { describeCorridorLocation, headingToCompass } from '../core/liveTracking';
import { OPERATOR_SPEED_CAP_KPH, haversineMeters } from '../core/transitMath';
import type { GpsFix, StopRecord } from '../core/types';
import {
  isPermanentTelemetryError,
  publishBufferedVehicleTelemetry,
  publishVehicleTelemetry,
} from './driverTelemetryService';
import {
  playOverspeedWarningBeep,
  type ActiveDriverShift,
  type DriverToast,
  type StopChecklistRow,
} from './driverTypes';
import {
  MAX_RLS_TELEMETRY_AGE_MS,
  MAX_TELEMETRY_QUEUE_ITEMS,
  enqueueTelemetryItem,
  getTelemetryQueueSize,
  isTelemetryItemEligibleForShift,
  partitionQueuedTelemetryItems,
  peekTelemetryItems,
  pruneTelemetryQueue,
  removeTelemetryItemsById,
} from './telemetryQueue';

const TELEMETRY_INTERVAL_MS = 3_000;
const MIN_PUBLISH_GAP_MS = 2_000;
const GPS_REFRESH_STALE_MS = 12_000;
const STATIONARY_HEARTBEAT_GAP_MS = 8_000;
const MAX_HEARTBEAT_FIX_AGE_MS = 5 * 60 * 1000;
const OVERSPEED_BEEP_INTERVAL_MS = 4_000;
const OVERSPEED_DEDUCTION_SYNC_DELAY_MS = 1_500;
const FLUSH_BATCH_SIZE = 5;
const SERVER_MAX_STOP_ACCURACY_M = 30;

function formatElapsed(createdAtIso: string, nowMs: number): string {
  const startMs = Date.parse(createdAtIso);
  if (!Number.isFinite(startMs)) return '00:00:00';
  const totalSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function readSavedVisitedStops(vehicleId: string): string[] {
  try {
    const raw = window.localStorage.getItem(`ejeephero_driver_stops_${vehicleId}`);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function saveVisitedStops(vehicleId: string, stopIds: string[]): void {
  try {
    window.localStorage.setItem(`ejeephero_driver_stops_${vehicleId}`, JSON.stringify(stopIds));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSavedVisitedStops(vehicleId: string): void {
  try {
    window.localStorage.removeItem(`ejeephero_driver_stops_${vehicleId}`);
  } catch {
    // Ignore storage errors
  }
}

interface UseShiftTelemetryParams {
  userId: string | null;
  activeShift: ActiveDriverShift | null;
  selectedRouteId: string;
  stops: StopRecord[];
  gpsFix: GpsFix | null;
  visitedStopIds: string[];
  setVisitedStopIds: (ids: string[]) => void;
  audioMuted?: boolean;
  onSyncDeductions: () => void;
  onRequestGpsRefresh?: () => void;
  showToast: (tone: DriverToast['tone'], message: string) => void;
}

export function useShiftTelemetry({
  userId,
  activeShift,
  selectedRouteId,
  stops,
  gpsFix,
  visitedStopIds,
  setVisitedStopIds,
  audioMuted = false,
  onSyncDeductions,
  onRequestGpsRefresh,
  showToast,
}: UseShiftTelemetryParams) {
  const { t } = useI18n();
  const [lastPublishMs, setLastPublishMs] = useState<number | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [queuedFixCount, setQueuedFixCount] = useState<number>(() => getTelemetryQueueSize());
  const [shiftDistanceKm, setShiftDistanceKm] = useState(0);
  const [shiftPeakSpeedKph, setShiftPeakSpeedKph] = useState(0);

  const latestFixRef = useRef<GpsFix | null>(null);
  latestFixRef.current = gpsFix;
  const lastTrackedFixRef = useRef<GpsFix | null>(null);
  const publishingRef = useRef(false);
  const flushingRef = useRef(false);
  const lastPublishAttemptRef = useRef(0);
  const lastGpsRefreshRef = useRef(0);
  const lastBeepAtRef = useRef(0);
  const deductionSyncTimerRef = useRef<number | null>(null);
  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;
  const refreshCbRef = useRef(onRequestGpsRefresh);
  refreshCbRef.current = onRequestGpsRefresh;
  const syncDeductionsRef = useRef(onSyncDeductions);
  syncDeductionsRef.current = onSyncDeductions;

  // Reset per-shift timers/counters and prune stale or previous-shift buffered fixes.
  useEffect(() => {
    setLastPublishMs(null);
    setTelemetryError(null);
    setShiftDistanceKm(0);
    setShiftPeakSpeedKph(0);
    lastTrackedFixRef.current = null;
    lastPublishAttemptRef.current = 0;
    if (deductionSyncTimerRef.current !== null) {
      window.clearTimeout(deductionSyncTimerRef.current);
      deductionSyncTimerRef.current = null;
    }
    if (activeShift?.id) {
      const now = Date.now();
      setQueuedFixCount(
        pruneTelemetryQueue((item) =>
          isTelemetryItemEligibleForShift(item, activeShift.id, activeShift.created_at, now),
        ),
      );
    } else {
      setQueuedFixCount(getTelemetryQueueSize());
    }
  }, [activeShift?.id, activeShift?.created_at]);

  // Accumulate odometer distance (5m..400m filter rejects GPS jitter & teleports) and peak speed
  useEffect(() => {
    if (!activeShift || !gpsFix) return;
    if (Number.isFinite(gpsFix.speedKph) && gpsFix.speedKph >= 0.5) {
      setShiftPeakSpeedKph((prev) => Math.max(prev, gpsFix.speedKph));
    }
    const prev = lastTrackedFixRef.current;
    if (!prev) {
      lastTrackedFixRef.current = gpsFix;
      return;
    }
    const moved = haversineMeters(prev, gpsFix);
    if (moved >= 5 && moved <= 400) {
      setShiftDistanceKm((sum) => Number((sum + moved / 1000).toFixed(3)));
      lastTrackedFixRef.current = gpsFix;
    } else if (moved > 400) {
      lastTrackedFixRef.current = gpsFix;
    }
  }, [activeShift, gpsFix]);

  // 1-second clock ticker for live telemetry publish age & shift elapsed timer
  useEffect(() => {
    if (!activeShift) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, [activeShift]);

  const flushQueuedFixes = useCallback(async () => {
    if (!activeShift || flushingRef.current) return;
    const now = Date.now();
    // Drop expired (>14m backfill window), pre-shift, or other-shift items so the queue never deadlocks.
    const prunedSize = pruneTelemetryQueue((item) =>
      isTelemetryItemEligibleForShift(item, activeShift.id, activeShift.created_at, now),
    );
    if (prunedSize === 0) {
      setQueuedFixCount(0);
      return;
    }

    const queued = peekTelemetryItems(MAX_TELEMETRY_QUEUE_ITEMS);
    if (queued.length === 0) return;

    const { fresh, backfill, expired } = partitionQueuedTelemetryItems(
      queued,
      activeShift.id,
      activeShift.created_at,
      now,
    );

    flushingRef.current = true;
    const removeIds = new Set<string>();
    for (const item of expired) {
      if (item.id) removeIds.add(item.id);
    }

    let transientFailed = false;
    try {
      if (backfill.length > 0) {
        try {
          await publishBufferedVehicleTelemetry(activeShift.id, backfill);
          for (const item of backfill) {
            if (item.id) removeIds.add(item.id);
          }
          setLastPublishMs(Date.now());
          setTelemetryError(null);
        } catch (err) {
          if (isPermanentTelemetryError(err)) {
            for (const item of backfill) {
              if (item.id) removeIds.add(item.id);
            }
          } else {
            transientFailed = true;
          }
        }
      }

      if (!transientFailed) {
        for (const item of fresh.slice(0, FLUSH_BATCH_SIZE)) {
          const itemTs = Date.parse(item.capturedAtIso);
          if (!Number.isFinite(itemTs)) {
            if (item.id) removeIds.add(item.id);
            continue;
          }
          if (Date.now() - itemTs > MAX_RLS_TELEMETRY_AGE_MS) {
            // Item aged past the 55s direct-INSERT RLS window; keep it for the next backfill flush.
            continue;
          }
          try {
            await publishVehicleTelemetry(item.vehicleId, item.fix, item.capturedAtIso);
            if (item.id) removeIds.add(item.id);
          } catch (err) {
            if (isPermanentTelemetryError(err)) {
              if (item.id) removeIds.add(item.id);
              continue;
            }
            // Transient network/5xx failure: stop and retry on next cycle.
            break;
          }
        }
      }
    } finally {
      if (removeIds.size > 0) {
        const remaining = removeTelemetryItemsById(removeIds);
        setQueuedFixCount(remaining);
      } else {
        setQueuedFixCount(getTelemetryQueueSize());
      }
      flushingRef.current = false;
    }
  }, [activeShift]);

  useEffect(() => {
    if (!activeShift) return;
    const onOnline = () => {
      void flushQueuedFixes();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshCbRef.current?.();
        void flushQueuedFixes();
      }
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeShift, flushQueuedFixes]);

  const sendFix = useCallback(
    async (opts?: { forceHeartbeat?: boolean }) => {
      if (!activeShift || publishingRef.current) return;
      const fix = latestFixRef.current;
      if (!fix) return;

      const now = Date.now();
      const fixAgeMs = Math.max(0, now - fix.timestamp);

      // Proactively nudge the browser GPS chip if fixes pause while stationary indoors/parked
      if (fixAgeMs > GPS_REFRESH_STALE_MS && now - lastGpsRefreshRef.current >= GPS_REFRESH_STALE_MS) {
        lastGpsRefreshRef.current = now;
        refreshCbRef.current?.();
      }

      if (fixAgeMs > MAX_HEARTBEAT_FIX_AGE_MS) return;

      const isHeartbeat = fixAgeMs > 60_000 || Boolean(opts?.forceHeartbeat);
      const minGap = isHeartbeat ? STATIONARY_HEARTBEAT_GAP_MS : MIN_PUBLISH_GAP_MS;
      if (now - lastPublishAttemptRef.current < minGap) return;

      const payloadFix: GpsFix = isHeartbeat
        ? { ...fix, speedKph: 0, timestamp: now }
        : fix;
      const capturedAtIso = new Date(payloadFix.timestamp || now).toISOString();

      publishingRef.current = true;
      lastPublishAttemptRef.current = now;
      try {
        await publishVehicleTelemetry(activeShift.id, payloadFix, capturedAtIso);
        setLastPublishMs(Date.now());
        setTelemetryError(null);
        // Postgres trigger is the single source of truth for speed_events deductions.
        if (payloadFix.speedKph > OPERATOR_SPEED_CAP_KPH && userId) {
          if (deductionSyncTimerRef.current !== null) {
            window.clearTimeout(deductionSyncTimerRef.current);
          }
          deductionSyncTimerRef.current = window.setTimeout(() => {
            deductionSyncTimerRef.current = null;
            syncDeductionsRef.current();
          }, OVERSPEED_DEDUCTION_SYNC_DELAY_MS);
        }
        if (getTelemetryQueueSize() > 0) {
          void flushQueuedFixes();
        }
      } catch (err) {
        if (isPermanentTelemetryError(err)) {
          setTelemetryError(err instanceof Error ? err.message : 'Telemetry update rejected.');
        } else {
          const qSize = enqueueTelemetryItem({
            vehicleId: activeShift.id,
            fix: payloadFix,
            capturedAtIso,
          });
          setQueuedFixCount(qSize);
          setTelemetryError(
            err instanceof Error
              ? `${err.message} (${qSize} buffered)`
              : `Offline — ${qSize} GPS point(s) buffered.`,
          );
        }
      } finally {
        publishingRef.current = false;
      }
    },
    [activeShift, userId, flushQueuedFixes],
  );

  // Immediate debounced publish on every fresh GPS fix
  useEffect(() => {
    if (!activeShift || !gpsFix) return;
    void sendFix();
  }, [activeShift, gpsFix, sendFix]);

  // 3-second interval ticker (ensures stationary heartbeat keeps driver live on maps)
  useEffect(() => {
    if (!activeShift) return;
    const timer = window.setInterval(() => {
      const fix = latestFixRef.current;
      if (!fix) return;
      const stale = Date.now() - fix.timestamp > 8_000;
      void sendFix({ forceHeartbeat: stale });
    }, TELEMETRY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [activeShift, sendFix]);

  // Cleanup pending deduction sync timer on unmount.
  useEffect(() => {
    return () => {
      if (deductionSyncTimerRef.current !== null) {
        window.clearTimeout(deductionSyncTimerRef.current);
        deductionSyncTimerRef.current = null;
      }
    };
  }, []);

  // Current speed (0.0 when stationary)
  const currentSpeedKph =
    gpsFix && Number.isFinite(gpsFix.speedKph) && gpsFix.speedKph >= 0.5 ? gpsFix.speedKph : 0;

  // Immediate dashboard audio/haptic overspeed warning (> 20 km/h); DB penalties are owned solely by Postgres triggers.
  useEffect(() => {
    if (!activeShift || !userId || !gpsFix) return;
    if (currentSpeedKph <= OPERATOR_SPEED_CAP_KPH) return;

    const now = Date.now();
    if (now - lastBeepAtRef.current >= OVERSPEED_BEEP_INTERVAL_MS) {
      lastBeepAtRef.current = now;
      if (!audioMutedRef.current) {
        playOverspeedWarningBeep();
      }
      triggerHaptic([220, 100, 220]);
    }
  }, [activeShift, userId, gpsFix, currentSpeedKph]);

  // Ordered Anti-Trip-Cutting Stop Checklist geofence progression aligned strictly with Postgres compliance:
  // accuracy <= 30m AND distance + accuracy <= geofence_radius_meters.
  const activeRouteStops = useMemo(() => {
    const routeId = activeShift?.route_id || selectedRouteId;
    return stops
      .filter((s) => s.route_id === routeId)
      .sort((a, b) => a.sequence_order - b.sequence_order);
  }, [stops, activeShift?.route_id, selectedRouteId]);

  const weakGpsNearNextStop = useMemo(() => {
    if (!activeShift || !gpsFix || activeRouteStops.length === 0) return false;
    const nextStop = activeRouteStops.find((s) => !visitedStopIds.includes(s.id));
    if (!nextStop) return false;
    const radius = nextStop.geofence_radius_meters || 45;
    const dist = haversineMeters(gpsFix, nextStop);
    const acc = Number.isFinite(gpsFix.accuracy) ? Math.max(0, gpsFix.accuracy) : 999;
    return dist <= radius && (acc > SERVER_MAX_STOP_ACCURACY_M || dist + acc > radius);
  }, [activeShift, gpsFix, activeRouteStops, visitedStopIds]);

  useEffect(() => {
    if (!activeShift || !gpsFix || activeRouteStops.length === 0) return;
    const nextStop = activeRouteStops.find((s) => !visitedStopIds.includes(s.id));
    if (!nextStop) return;

    const radius = nextStop.geofence_radius_meters || 45;
    const acc = Number.isFinite(gpsFix.accuracy) ? Math.max(0, gpsFix.accuracy) : Infinity;
    const dist = haversineMeters(gpsFix, nextStop);

    if (acc <= SERVER_MAX_STOP_ACCURACY_M && dist + acc <= radius) {
      const updated = [...visitedStopIds, nextStop.id];
      setVisitedStopIds(updated);
      saveVisitedStops(activeShift.id, updated);
      if (!audioMutedRef.current) {
        playStopCheckinChime();
      }
      triggerHaptic([80, 40, 80]);
      showToast('success', t(`✓ Stop visited: ${nextStop.name}`, `✓ Nadaanan: ${nextStop.name}`));
    }
  }, [activeShift, gpsFix, activeRouteStops, visitedStopIds, setVisitedStopIds, showToast, t]);

  const stopChecklistRows: StopChecklistRow[] = useMemo(() => {
    let foundNext = false;
    return activeRouteStops.map((stop) => {
      const visited = visitedStopIds.includes(stop.id);
      const isNextRequired = !visited && !foundNext;
      if (isNextRequired) foundNext = true;
      return {
        id: stop.id,
        name: stop.name,
        sequence_order: stop.sequence_order,
        latitude: stop.latitude,
        longitude: stop.longitude,
        geofence_radius_meters: stop.geofence_radius_meters || 45,
        visited,
        isNextRequired,
        distanceMeters: gpsFix ? haversineMeters(gpsFix, stop) : null,
      };
    });
  }, [activeRouteStops, visitedStopIds, gpsFix]);

  const broadcastLocationLabel = useMemo(() => {
    if (!gpsFix) return null;
    const desc = describeCorridorLocation(gpsFix, activeRouteStops.length ? activeRouteStops : stops);
    return desc.placeLabel;
  }, [gpsFix, activeRouteStops, stops]);

  const headingLabel = useMemo(() => {
    if (!gpsFix || gpsFix.heading == null || !Number.isFinite(gpsFix.heading)) return null;
    const compass = headingToCompass(gpsFix.heading);
    return `${compass ?? ''} ${Math.round(((gpsFix.heading % 360) + 360) % 360)}°`.trim();
  }, [gpsFix]);

  const publishAgeSeconds =
    lastPublishMs != null ? Math.max(0, Math.floor((nowMs - lastPublishMs) / 1000)) : null;

  const shiftElapsedLabel = activeShift ? formatElapsed(activeShift.created_at, nowMs) : '00:00:00';

  return {
    currentSpeedKph,
    publishAgeSeconds,
    telemetryError,
    queuedFixCount,
    shiftDistanceKm,
    shiftPeakSpeedKph,
    shiftElapsedLabel,
    stopChecklistRows,
    weakGpsNearNextStop,
    broadcastLocationLabel,
    headingLabel,
  };
}
