import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../core/i18n';
import { OPERATOR_SPEED_CAP_KPH, haversineMeters } from '../core/transitMath';
import type { GpsFix, StopRecord } from '../core/types';
import { logOverspeedEvent, publishVehicleTelemetry } from './driverTelemetryService';
import {
  playOverspeedWarningBeep,
  type ActiveDriverShift,
  type DriverToast,
  type StopChecklistRow,
} from './driverTypes';

const TELEMETRY_INTERVAL_MS = 3_500;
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
  showToast,
}: UseShiftTelemetryParams) {
  const { t } = useI18n();
  const [lastPublishMs, setLastPublishMs] = useState<number | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const latestFixRef = useRef<GpsFix | null>(null);
  latestFixRef.current = gpsFix;

  const publishingRef = useRef(false);
  const lastOverspeedLogAtRef = useRef(0);
  const lastBeepAtRef = useRef(0);

  // Reset per-shift timers when shift changes
  useEffect(() => {
    setLastPublishMs(null);
    setTelemetryError(null);
    lastOverspeedLogAtRef.current = 0;
  }, [activeShift?.id]);

  // 1-second clock ticker for live telemetry publish age ("2s ago")
  useEffect(() => {
    if (!activeShift) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, [activeShift]);

  // 3.5-second live telemetry publisher into `public.vehicle_positions`
  useEffect(() => {
    if (!activeShift) return;
    let disposed = false;

    const sendFix = async () => {
      const fix = latestFixRef.current;
      if (!fix || publishingRef.current || disposed) return;
      if (Date.now() - fix.timestamp > 60_000) return;

      publishingRef.current = true;
      try {
        await publishVehicleTelemetry(activeShift.id, fix);
        if (!disposed) {
          setLastPublishMs(Date.now());
          setTelemetryError(null);
        }
      } catch (err) {
        if (!disposed) {
          setTelemetryError(err instanceof Error ? err.message : 'Telemetry sync paused.');
        }
      } finally {
        publishingRef.current = false;
      }
    };

    void sendFix();
    const timer = window.setInterval(() => void sendFix(), TELEMETRY_INTERVAL_MS);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [activeShift]);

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

  const publishAgeSeconds =
    lastPublishMs != null ? Math.max(0, Math.floor((nowMs - lastPublishMs) / 1000)) : null;

  return {
    currentSpeedKph,
    publishAgeSeconds,
    telemetryError,
    stopChecklistRows,
  };
}
