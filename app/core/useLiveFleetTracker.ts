import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  appendVehicleTrail,
  classifySignalFreshness,
  classifySpeedState,
  computeBearingDegrees,
  describeCorridorLocation,
  headingToCompass,
  speedGaugePercent,
  toNullableFiniteNumber,
} from './liveTracking';
import { supabase } from './supabase';
import { fetchFleetSnapshot } from './transitStore';
import type {
  LiveVehicle,
  StaleActiveShift,
  StopRecord,
  TrackedVehicleTelemetry,
  TrailPoint,
  UserProfile,
} from './types';

const ACTIVE_POLL_MS = 2500;
const HIDDEN_POLL_MS = 10000;
const REALTIME_THROTTLE_MS = 700;
const BRIEF_DROPOUT_GRACE_MS = 45_000;
const STALE_SUPERVISOR_HIDE_MS = 5 * 60 * 1000;
const HYDRATE_LOOKBACK_MS = 15 * 60 * 1000;

function allowQaUnitsInCommuterView(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('qa') === '1') return true;
    const unit = params.get('unit');
    return Boolean(unit && /^TEST-/i.test(unit.trim()));
  } catch {
    return false;
  }
}

interface ActiveVehicleMeta {
  id: string;
  route_id: string;
  body_number: string;
  plate_number: string;
  passenger_count: number;
  max_capacity: number;
  driver_id: string | null;
  driver_name: string | null;
  shift_started_at: string | null;
}

interface VehicleMemory {
  lastVehicle: LiveVehicle;
  lastSeenMs: number;
  peakSpeedKph: number;
  trail: TrailPoint[];
}

export interface UseLiveFleetTrackerOptions {
  stops: readonly StopRecord[];
  drivers?: readonly UserProfile[];
  currentProfile?: UserProfile | null;
  includeSupervisorMetadata?: boolean;
  enabled?: boolean;
}

export interface LiveFleetTrackerResult {
  vehicles: TrackedVehicleTelemetry[];
  loading: boolean;
  lastUpdatedAt: number | null;
  realtimeConnected: boolean;
  catalogVersion: string | null;
  staleShifts: StaleActiveShift[];
  refresh: () => Promise<void>;
}

function toTimestampMs(iso: string | null | undefined, fallback = Date.now()): number {
  if (!iso) return fallback;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function extractTrailPoint(v: LiveVehicle, fallbackMs: number): TrailPoint {
  return {
    latitude: v.latitude,
    longitude: v.longitude,
    speedKph: Number.isFinite(v.speed) ? Math.max(0, v.speed) : 0,
    heading: typeof v.heading === 'number' && Number.isFinite(v.heading) ? v.heading : null,
    accuracy: typeof v.accuracy === 'number' && Number.isFinite(v.accuracy) ? v.accuracy : null,
    timestamp: toTimestampMs(v.recorded_at, fallbackMs),
  };
}

export function useLiveFleetTracker({
  stops,
  drivers = [],
  currentProfile = null,
  includeSupervisorMetadata = false,
  enabled = true,
}: UseLiveFleetTrackerOptions): LiveFleetTrackerResult {
  const [rawVehicles, setRawVehicles] = useState<LiveVehicle[]>([]);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(false);
  const [catalogVersion, setCatalogVersion] = useState<string | null>(null);
  const [staleShifts, setStaleShifts] = useState<StaleActiveShift[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const memoryRef = useRef<Map<string, VehicleMemory>>(new Map());
  const hydratedShiftIdsRef = useRef<Set<string>>(new Set());
  const inFlightRef = useRef(false);
  const lastRealtimeRefreshRef = useRef(0);
  const driversRef = useRef(drivers);
  driversRef.current = drivers;
  const currentProfileRef = useRef(currentProfile);
  currentProfileRef.current = currentProfile;

  const lookupDriverName = useCallback((driverId: string | null | undefined): string | null => {
    if (!driverId) return null;
    const match = driversRef.current.find((d) => d.id === driverId);
    if (match?.full_name?.trim()) return match.full_name.trim();
    if (match?.email?.trim()) return match.email.trim();
    const me = currentProfileRef.current;
    if (me && me.id === driverId) {
      return me.full_name?.trim() || me.email?.trim() || null;
    }
    return null;
  }, []);

  const hydrateShiftTrail = useCallback(async (vehicleId: string): Promise<TrailPoint[]> => {
    try {
      const sinceIso = new Date(Date.now() - HYDRATE_LOOKBACK_MS).toISOString();
      const { data, error } = await supabase
        .from('vehicle_positions')
        .select('latitude, longitude, speed, heading, accuracy, captured_at, timestamp')
        .eq('vehicle_id', vehicleId)
        .gte('timestamp', sinceIso)
        .order('timestamp', { ascending: false })
        .limit(40);

      if (error || !Array.isArray(data) || data.length === 0) return [];

      const ascending = [...data].reverse();
      let built: TrailPoint[] = [];
      for (const raw of ascending) {
        const row = raw as Record<string, unknown>;
        const lat = Number(row.latitude);
        const lng = Number(row.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const speedVal = Number(row.speed);
        const headingVal = toNullableFiniteNumber(row.heading);
        const accVal = toNullableFiniteNumber(row.accuracy);
        const tsIso =
          typeof row.captured_at === 'string'
            ? row.captured_at
            : typeof row.timestamp === 'string'
              ? row.timestamp
              : null;
        const point: TrailPoint = {
          latitude: lat,
          longitude: lng,
          speedKph: Number.isFinite(speedVal) ? Math.max(0, speedVal) : 0,
          heading: headingVal,
          accuracy: accVal,
          timestamp: toTimestampMs(tsIso),
        };
        built = appendVehicleTrail(built, point);
      }
      return built;
    } catch {
      return [];
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!enabled || inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const now = Date.now();
      const includeQaInCommuter = includeSupervisorMetadata || allowQaUnitsInCommuterView();
      const snapshotPromise = fetchFleetSnapshot();
      const activeMetaPromise = includeSupervisorMetadata
        ? supabase
            .from('vehicles')
            .select(
              'id, route_id, body_number, plate_number, passenger_count, max_capacity, driver_id, created_at, is_active, ended_at',
            )
            .eq('is_active', true)
            .is('ended_at', null)
        : null;

      const [snapshot, activeMetaRes] = await Promise.all([snapshotPromise, activeMetaPromise]);

      const activeMetaMap = new Map<string, ActiveVehicleMeta>();
      let verifiedActiveIds: Set<string> | null = null;

      if (activeMetaRes && !activeMetaRes.error && Array.isArray(activeMetaRes.data)) {
        verifiedActiveIds = new Set<string>();
        for (const raw of activeMetaRes.data) {
          const row = raw as Record<string, unknown>;
          const id = String(row.id);
          verifiedActiveIds.add(id);
          const driverId = typeof row.driver_id === 'string' ? row.driver_id : null;
          activeMetaMap.set(id, {
            id,
            route_id: String(row.route_id ?? ''),
            body_number: typeof row.body_number === 'string' ? row.body_number : 'EJEEP',
            plate_number: typeof row.plate_number === 'string' ? row.plate_number : 'N/A',
            passenger_count: Number.isFinite(Number(row.passenger_count)) ? Number(row.passenger_count) : 0,
            max_capacity: Number(row.max_capacity) > 0 ? Number(row.max_capacity) : 22,
            driver_id: driverId,
            driver_name: lookupDriverName(driverId),
            shift_started_at: typeof row.created_at === 'string' ? row.created_at : null,
          });
        }
      }

      // Immediately prune ended shifts when supervisor queried active vehicles table.
      if (verifiedActiveIds) {
        for (const existingId of Array.from(memoryRef.current.keys())) {
          if (!verifiedActiveIds.has(existingId)) {
            memoryRef.current.delete(existingId);
            hydratedShiftIdsRef.current.delete(existingId);
          }
        }
      }

      const incomingById = new Map<string, LiveVehicle>();
      for (const v of snapshot.vehicles) {
        if (!includeQaInCommuter && /^TEST-/i.test(v.body_number.trim())) {
          continue;
        }
        const meta = activeMetaMap.get(v.id);
        incomingById.set(v.id, {
          ...v,
          driver_id: meta?.driver_id ?? v.driver_id ?? null,
          driver_name: meta?.driver_name ?? v.driver_name ?? null,
          shift_started_at: meta?.shift_started_at ?? v.shift_started_at ?? null,
        });
      }

      // For supervisors, hydrate recent breadcrumb history once per active shift
      // (also recovers parked vehicles whose latest fix is slightly older than the 30s snapshot window).
      if (includeSupervisorMetadata && verifiedActiveIds && verifiedActiveIds.size > 0) {
        const unhydrated = Array.from(verifiedActiveIds).filter(
          (id) => !hydratedShiftIdsRef.current.has(id),
        );
        if (unhydrated.length > 0) {
          await Promise.all(
            unhydrated.map(async (id) => {
              hydratedShiftIdsRef.current.add(id);
              const history = await hydrateShiftTrail(id);
              if (history.length === 0) return;

              const latest = history[history.length - 1];
              const existing = memoryRef.current.get(id);
              const mergedTrail = existing
                ? existing.trail.reduce((acc, pt) => appendVehicleTrail(acc, pt), history)
                : history;
              const peakFromHistory = mergedTrail.reduce((max, pt) => Math.max(max, pt.speedKph), 0);
              const meta = activeMetaMap.get(id);

              if (!incomingById.has(id) && meta) {
                incomingById.set(id, {
                  id: meta.id,
                  route_id: meta.route_id,
                  body_number: meta.body_number,
                  plate_number: meta.plate_number,
                  passenger_count: meta.passenger_count,
                  max_capacity: meta.max_capacity,
                  latitude: latest.latitude,
                  longitude: latest.longitude,
                  speed: latest.speedKph,
                  speed_kph: latest.speedKph,
                  heading: latest.heading,
                  accuracy: latest.accuracy,
                  recorded_at: new Date(latest.timestamp).toISOString(),
                  driver_id: meta.driver_id,
                  driver_name: meta.driver_name,
                  shift_started_at: meta.shift_started_at,
                });
              }

              if (existing) {
                memoryRef.current.set(id, {
                  ...existing,
                  trail: mergedTrail,
                  peakSpeedKph: Math.max(existing.peakSpeedKph, peakFromHistory),
                });
              } else if (incomingById.has(id)) {
                memoryRef.current.set(id, {
                  lastVehicle: incomingById.get(id)!,
                  lastSeenMs: now,
                  peakSpeedKph: peakFromHistory,
                  trail: mergedTrail,
                });
              }
            }),
          );
        }
      }

      // Merge incoming live fixes into memory and update trails/peaks.
      for (const [id, v] of incomingById.entries()) {
        const pt = extractTrailPoint(v, now);
        const prev = memoryRef.current.get(id);
        const nextTrail = prev ? appendVehicleTrail(prev.trail, pt) : [pt];
        const nextPeak = Math.max(prev?.peakSpeedKph ?? 0, pt.speedKph);
        memoryRef.current.set(id, {
          lastVehicle: v,
          lastSeenMs: now,
          peakSpeedKph: nextPeak,
          trail: nextTrail,
        });
      }

      // Apply brief-dropout grace buffer for vehicles not present in this snapshot tick,
      // and prune vehicles that have gone completely silent (> 5 min) even if is_active=true.
      for (const [id, mem] of Array.from(memoryRef.current.entries())) {
        if (incomingById.has(id)) continue;
        const fixAgeMs = now - toTimestampMs(mem.lastVehicle.recorded_at, mem.lastSeenMs);
        const graceExpired = now - mem.lastSeenMs > BRIEF_DROPOUT_GRACE_MS;
        const supervisorSilenceExpired = includeSupervisorMetadata && fixAgeMs > STALE_SUPERVISOR_HIDE_MS;
        if (supervisorSilenceExpired || (graceExpired && (!verifiedActiveIds || !verifiedActiveIds.has(id)))) {
          memoryRef.current.delete(id);
          hydratedShiftIdsRef.current.delete(id);
          continue;
        }
        // Refresh driver metadata label even if fix came from grace buffer.
        const meta = activeMetaMap.get(id);
        if (meta) {
          memoryRef.current.set(id, {
            ...mem,
            lastVehicle: {
              ...mem.lastVehicle,
              passenger_count: meta.passenger_count,
              max_capacity: meta.max_capacity,
              driver_id: meta.driver_id,
              driver_name: meta.driver_name,
              shift_started_at: meta.shift_started_at,
            },
          });
        }
      }

      const nextList = Array.from(memoryRef.current.values())
        .map((m) => m.lastVehicle)
        .sort((a, b) => a.body_number.localeCompare(b.body_number));

      if (snapshot.catalogVersion) {
        setCatalogVersion(snapshot.catalogVersion);
      }

      if (!includeSupervisorMetadata) {
        setStaleShifts((prev) => (prev.length === 0 ? prev : []));
      } else if (verifiedActiveIds) {
        const nextStaleShifts: StaleActiveShift[] = Array.from(activeMetaMap.values())
          .filter((meta) => !memoryRef.current.has(meta.id))
          .sort((a, b) => a.body_number.localeCompare(b.body_number))
          .map((meta) => ({
            id: meta.id,
            route_id: meta.route_id,
            body_number: meta.body_number,
            plate_number: meta.plate_number,
            driver_id: meta.driver_id,
            driver_name: meta.driver_name,
            shift_started_at: meta.shift_started_at,
          }));
        setStaleShifts(nextStaleShifts);
      }

      setRawVehicles(nextList);
      setLastUpdatedAt(now);
      setNowMs(now);
    } catch {
      // Preserve last valid grace-buffered vehicles on transient network errors.
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [enabled, includeSupervisorMetadata, hydrateShiftTrail, lookupDriverName]);

  // Single monotonic adaptive polling loop (2.5s active / 10s hidden) without multiplying timers.
  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    let disposed = false;
    let timerId: number | null = null;
    let loopRunning = false;
    let pendingImmediate = false;

    const clearTimer = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
    };

    const scheduleNext = (delayOverride?: number) => {
      if (disposed) return;
      clearTimer();
      const delay =
        delayOverride !== undefined
          ? delayOverride
          : typeof document !== 'undefined' && document.visibilityState === 'hidden'
            ? HIDDEN_POLL_MS
            : ACTIVE_POLL_MS;
      timerId = window.setTimeout(() => {
        timerId = null;
        void runCycle();
      }, delay);
    };

    const runCycle = async () => {
      if (disposed) return;
      if (loopRunning) {
        pendingImmediate = true;
        return;
      }
      loopRunning = true;
      try {
        await refresh();
      } finally {
        loopRunning = false;
        if (disposed) return;
        if (pendingImmediate) {
          pendingImmediate = false;
          scheduleNext(0);
        } else {
          scheduleNext();
        }
      }
    };

    void runCycle();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        clearTimer();
        void runCycle();
      }
    };

    const handleOnline = () => {
      clearTimer();
      void runCycle();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    return () => {
      disposed = true;
      clearTimer();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [enabled, refresh]);

  // Subscribe to Supabase Realtime across initial session & subsequent sign-ins/sign-outs.
  useEffect(() => {
    if (!enabled) return;
    let activeChannel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    const detachChannel = () => {
      setRealtimeConnected(false);
      if (activeChannel) {
        const ch = activeChannel;
        activeChannel = null;
        void supabase.removeChannel(ch);
      }
    };

    const triggerThrottled = () => {
      const now = Date.now();
      if (now - lastRealtimeRefreshRef.current < REALTIME_THROTTLE_MS) return;
      lastRealtimeRefreshRef.current = now;
      void refresh();
    };

    const attachChannel = () => {
      if (cancelled || activeChannel) return;
      const channelName = includeSupervisorMetadata
        ? 'life360-supervisor-fleet'
        : 'life360-commuter-fleet';
      activeChannel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'vehicle_positions' },
          triggerThrottled,
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'vehicles' },
          triggerThrottled,
        )
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'vehicles' },
          triggerThrottled,
        )
        .subscribe((status) => {
          if (!cancelled) {
            setRealtimeConnected(status === 'SUBSCRIBED');
          }
        });
    };

    void supabase.auth.getSession().then(({ data }) => {
      if (!cancelled && data.session) {
        attachChannel();
      }
    });

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (cancelled) return;
      if (session) {
        attachChannel();
      } else {
        detachChannel();
      }
    });

    return () => {
      cancelled = true;
      authSub.subscription.unsubscribe();
      detachChannel();
    };
  }, [enabled, includeSupervisorMetadata, refresh]);

  // 1-second clock tick while vehicles are active so "Live now" / "4s ago" ticks smoothly.
  useEffect(() => {
    if (!enabled || rawVehicles.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [enabled, rawVehicles.length]);

  const vehicles = useMemo<TrackedVehicleTelemetry[]>(() => {
    return rawVehicles.map((v) => {
      const mem = memoryRef.current.get(v.id);
      const trail = mem?.trail ?? [];
      const peakSpeedKph = Math.max(mem?.peakSpeedKph ?? 0, Number.isFinite(v.speed) ? v.speed : 0);

      let headingDeg: number | null =
        typeof v.heading === 'number' && Number.isFinite(v.heading)
          ? Number((((v.heading % 360) + 360) % 360).toFixed(1))
          : null;
      if (headingDeg === null && trail.length >= 2) {
        headingDeg = computeBearingDegrees(trail[trail.length - 2], trail[trail.length - 1]);
      }

      const ageSeconds = Math.max(0, Math.floor((nowMs - toTimestampMs(v.recorded_at, nowMs)) / 1000));
      const speedState = classifySpeedState(v.speed);
      const loc = describeCorridorLocation(v, stops);
      const driverName = v.driver_name ?? lookupDriverName(v.driver_id);

      return {
        ...v,
        driver_name: driverName,
        speedState,
        speedGaugePct: speedGaugePercent(v.speed),
        peakSpeedKph: Number(peakSpeedKph.toFixed(1)),
        headingDeg,
        compassLabel: headingToCompass(headingDeg),
        nearestStop: loc.nearestStop,
        nearestStopMeters: loc.nearestMeters,
        corridorPlaceLabel: loc.placeLabel,
        streetSegment: loc.streetSegment,
        signalFreshness: classifySignalFreshness(ageSeconds),
        ageSeconds,
        trail,
      };
    });
  }, [rawVehicles, stops, nowMs, lookupDriverName]);

  return {
    vehicles,
    loading,
    lastUpdatedAt,
    realtimeConnected,
    catalogVersion,
    staleShifts,
    refresh,
  };
}
