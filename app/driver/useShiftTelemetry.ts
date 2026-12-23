import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playStopCheckinChime, triggerHaptic } from '../core/alertSound';
import { useI18n } from '../core/i18n';
import { describeCorridorLocation, headingToCompass } from '../core/liveTracking';
import { OPERATOR_SPEED_CAP_KPH, haversineMeters } from '../core/transitMath';
import type { GpsFix, StopRecord } from '../core/types';
import { logOverspeedEvent, publishVehicleTelemetry } from './driverTelemetryService';
import {
  playOverspeedWarningBeep,
  type ActiveDriverShift,
  type DriverToast,
  type StopChecklistRow,
} from './driverTypes';
import {
  dropTelemetryItems,
  enqueueTelemetryItem,
  getTelemetryQueueSize,
  peekTelemetryItems,
} from './telemetryQueue';

const TELEMETRY_INTERVAL_MS = 3_000;
const MIN_PUBLISH_GAP_MS = 2_000;
const GPS_REFRESH_STALE_MS = 12_000;
const STATIONARY_HEARTBEAT_GAP_MS = 8_000;
const MAX_HEARTBEAT_FIX_AGE_MS = 5 * 60 * 1000;
const OVERSPEED_COOLDOWN_MS = 30_000;
const OVERSPEED_BEEP_INTERVAL_MS = 4_000;
const FLUSH_BATCH_SIZE = 5;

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
  onOverspeedLogged: () => void;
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
  onOverspeedLogged,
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
  const lastOverspeedLogAtRef = useRef(0);
  const lastBeepAtRef = useRef(0);
  const audioMutedRef = useRef(audioMuted);
  audioMutedRef.current = audioMuted;
  const refreshCbRef = useRef(onRequestGpsRefresh);
  refreshCbRef.current = onRequestGpsRefresh;

  // Reset per-shift timers and counters when shift changes
  useEffect(() => {
    setLastPublishMs(null);
    setTelemetryError(null);
    setShiftDistanceKm(0);
    setShiftPeakSpeedKph(0);
    lastTrackedFixRef.current = null;
    lastPublishAttemptRef.current = 0;
    lastOverspeedLogAtRef.current = 0;
    setQueuedFixCount(getTelemetryQueueSize());
  }, [activeShift?.id]);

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
    if (flushingRef.current) return;
    const batch = peekTelemetryItems(FLUSH_BATCH_SIZE);
    if (batch.length === 0) return;

    flushingRef.current = true;
    let flushedCount = 0;
    try {
      for (const item of batch) {
        try {
          await publishVehicleTelemetry(item.vehicleId, item.fix, item.capturedAtIso);
          flushedCount += 1;
        } catch {
          break;
        }
      }
      if (flushedCount > 0) {
        const remaining = dropTelemetryItems(flushedCount);
        setQueuedFixCount(remaining);
      }
    } finally {
      flushingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!activeShift) return;
    const onOnline = () => {
      void flushQueuedFixes();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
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
        if (getTelemetryQueueSize() > 0) {
          void flushQueuedFixes();
        }
      } catch (err) {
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
      } finally {
        publishingRef.current = false;
      }
    },
    [activeShift, flushQueuedFixes],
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

  // Current speed (0.0 when stationary)
  const currentSpeedKph =
    gpsFix && Number.isFinite(gpsFix.speedKph) && gpsFix.speedKph >= 0.5 ? gpsFix.speedKph : 0;

  // Objective 4: Overspeeding (> 20 km/h) audio beep + haptic + 30s debounced `speed_events` log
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

    if (now - lastOverspeedLogAtRef.current < OVERSPEED_COOLDOWN_MS) return;
    lastOverspeedLogAtRef.current = now;
    onOverspeedLogged();

    void logOverspeedEvent({
      driverId: userId,
      vehicleId: activeShift.id,
      routeId: activeShift.route_id,
      bodyNumber: activeShift.body_number,
      plateNumber: activeShift.plate_number,
      latitude: gpsFix.latitude,
      longitude: gpsFix.longitude,
      speedKph: currentSpeedKph,
    });
  }, [activeShift, userId, gpsFix, currentSpeedKph, onOverspeedLogged]);

  // Objective 4: Ordered Anti-Trip-Cutting Stop Checklist geofence progression
  const activeRouteStops = useMemo(() => {
    const routeId = activeShift?.route_id || selectedRouteId;
    return stops
      .filter((s) => s.route_id === routeId)
      .sort((a, b) => a.sequence_order - b.sequence_order);
  }, [stops, activeShift?.route_id, selectedRouteId]);

  useEffect(() => {
    if (!activeShift || !gpsFix || activeRouteStops.length === 0) return;
    const nextStop = activeRouteStops.find((s) => !visitedStopIds.includes(s.id));
    if (!nextStop) return;

    const radius = nextStop.geofence_radius_meters || 45;
    const accuracyPad = Math.min(gpsFix.accuracy || 15, 25);
    const dist = haversineMeters(gpsFix, nextStop);

    if (dist <= radius + accuracyPad) {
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
    broadcastLocationLabel,
    headingLabel,
  };
}
