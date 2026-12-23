import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

const TELEMETRY_INTERVAL_MS = 3_000;
const MIN_PUBLISH_GAP_MS = 2_000;
const GPS_REFRESH_STALE_MS = 12_000;
const STATIONARY_HEARTBEAT_GAP_MS = 8_000;
const MAX_HEARTBEAT_FIX_AGE_MS = 5 * 60 * 1000;
const OVERSPEED_COOLDOWN_MS = 30_000;
const OVERSPEED_BEEP_INTERVAL_MS = 4_000;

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
  onOverspeedLogged,
  onRequestGpsRefresh,
  showToast,
}: UseShiftTelemetryParams) {
  const { t } = useI18n();
  const [lastPublishMs, setLastPublishMs] = useState<number | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const latestFixRef = useRef<GpsFix | null>(null);
  latestFixRef.current = gpsFix;

  const publishingRef = useRef(false);
  const lastPublishAttemptRef = useRef(0);
  const lastGpsRefreshRef = useRef(0);
  const lastOverspeedLogAtRef = useRef(0);
  const lastBeepAtRef = useRef(0);
  const refreshCbRef = useRef(onRequestGpsRefresh);
  refreshCbRef.current = onRequestGpsRefresh;

  // Reset per-shift timers when shift changes
  useEffect(() => {
    setLastPublishMs(null);
    setTelemetryError(null);
    lastPublishAttemptRef.current = 0;
    lastOverspeedLogAtRef.current = 0;
  }, [activeShift?.id]);

  // 1-second clock ticker for live telemetry publish age ("2s ago")
  useEffect(() => {
    if (!activeShift) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, [activeShift]);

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

      publishingRef.current = true;
      lastPublishAttemptRef.current = now;
      try {
        await publishVehicleTelemetry(activeShift.id, payloadFix);
        setLastPublishMs(Date.now());
        setTelemetryError(null);
      } catch (err) {
        setTelemetryError(err instanceof Error ? err.message : 'Telemetry sync paused.');
      } finally {
        publishingRef.current = false;
      }
    },
    [activeShift],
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

  // Objective 4: Overspeeding (> 20 km/h) audio beep + 30s debounced `speed_events` log
  useEffect(() => {
    if (!activeShift || !userId || !gpsFix) return;
    if (currentSpeedKph <= OPERATOR_SPEED_CAP_KPH) return;

    const now = Date.now();
    if (now - lastBeepAtRef.current >= OVERSPEED_BEEP_INTERVAL_MS) {
      lastBeepAtRef.current = now;
      playOverspeedWarningBeep();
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

  return {
    currentSpeedKph,
    publishAgeSeconds,
    telemetryError,
    stopChecklistRows,
    broadcastLocationLabel,
    headingLabel,
  };
}
