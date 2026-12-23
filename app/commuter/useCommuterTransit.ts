import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveRideLink,
  FareMatrixRecord,
  GeofenceAlert,
  GpsFix,
  RouteRecord,
  StopRecord,
} from '../core/types';
import { supabase } from '../core/supabase';
import { detectCoMovingVehicle, evaluateCommuterGeofence, haversineMeters } from '../core/transitMath';
import {
  fetchTransitCatalog,
  loadActiveRideLink,
  saveActiveRideLink,
  useBrowserGps,
} from '../core/transitStore';
import { useLiveFleetTracker } from '../core/useLiveFleetTracker';
import type { ActiveServiceNotice } from './ContextualBanners';
import { ROUTE1_FALLBACK_STOPS, extractRouteCoords } from './commuterHelpers';

const END_RIDE_COOLDOWN_MS = 5 * 60 * 1000;
const AUTO_DETACH_DISTANCE_M = 250;
const AUTO_DETACH_DURATION_MS = 30_000;
const UNAUTHORIZED_DWELL_MS = 8_000;

export function useCommuterTransit() {
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [stops, setStops] = useState<StopRecord[]>([]);
  const [fareMatrix, setFareMatrix] = useState<FareMatrixRecord | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [activeRide, setActiveRide] = useState<ActiveRideLink | null>(() => loadActiveRideLink());
  const [serviceNotice, setServiceNotice] = useState<ActiveServiceNotice | null>(null);
  const [dismissedNoticeId, setDismissedNoticeId] = useState<string | null>(null);
  const [liveGeofenceAlert, setLiveGeofenceAlert] = useState<GeofenceAlert | null>(null);

  const dwellStartRef = useRef<number | null>(null);
  const prevFixRef = useRef<GpsFix | null>(null);
  const dismissedVehiclesRef = useRef<Map<string, number>>(new Map());
  const divergedSinceRef = useRef<number | null>(null);

  const gpsState = useBrowserGps(true);
  const gps = gpsState.fix;

  const primaryRoute = useMemo(
    () => routes.find((r) => !r.is_coming_soon) ?? routes[0] ?? null,
    [routes],
  );
  const routeCoords = useMemo(() => extractRouteCoords(primaryRoute), [primaryRoute]);
  const displayStops = stops.length ? stops : ROUTE1_FALLBACK_STOPS;

  const fleetTracker = useLiveFleetTracker({
    stops: displayStops,
    includeSupervisorMetadata: false,
    enabled: true,
  });
  const vehicles = fleetTracker.vehicles;

  useEffect(() => {
    let alive = true;
    async function loadCatalog() {
      setLoadingCatalog(true);
      try {
        const cat = await fetchTransitCatalog();
        if (!alive) return;
        setRoutes(cat.routes);
        setStops(cat.stops);
        setFareMatrix(cat.activeFareMatrix ?? cat.fareMatrices[0] ?? null);
      } catch {
        // Offline / fallback Route 1 reference geometry & Sept 28 2026 matrix stay active.
      } finally {
        if (alive) setLoadingCatalog(false);
      }
    }
    void loadCatalog();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    async function refreshNotices() {
      try {
        const { data } = await supabase
          .from('service_notices')
          .select('id, notice_type, title, body')
          .is('cancelled_at', null)
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false })
          .limit(1);
        if (alive && Array.isArray(data) && data.length > 0) {
          setServiceNotice(data[0] as ActiveServiceNotice);
        } else if (alive) {
          setServiceNotice(null);
        }
      } catch {
        // Service notice fetch is optional
      }
    }

    void refreshNotices();
    const timer = window.setInterval(() => void refreshNotices(), 20000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  // Track unauthorized-corridor 8s dwell inside useEffect (StrictMode-safe and works even if GPS stops emitting identical coords).
  useEffect(() => {
    if (!gps || activeRide) {
      dwellStartRef.current = null;
      setLiveGeofenceAlert(null);
      return;
    }

    const rawCheck = evaluateCommuterGeofence(gps, routeCoords, displayStops, UNAUTHORIZED_DWELL_MS);
    if (!rawCheck.inUnauthorizedCorridor) {
      dwellStartRef.current = null;
      setLiveGeofenceAlert(rawCheck);
      return;
    }

    const now = Date.now();
    if (dwellStartRef.current === null) {
      dwellStartRef.current = now;
    }
    const elapsed = Math.max(0, now - dwellStartRef.current);
    if (elapsed >= UNAUTHORIZED_DWELL_MS) {
      setLiveGeofenceAlert(evaluateCommuterGeofence(gps, routeCoords, displayStops, elapsed));
      return;
    }

    setLiveGeofenceAlert(evaluateCommuterGeofence(gps, routeCoords, displayStops, elapsed));
    const timer = window.setTimeout(() => {
      const dwellMs = Math.max(UNAUTHORIZED_DWELL_MS, Date.now() - (dwellStartRef.current ?? now));
      setLiveGeofenceAlert(evaluateCommuterGeofence(gps, routeCoords, displayStops, dwellMs));
    }, UNAUTHORIZED_DWELL_MS - elapsed);

    return () => window.clearTimeout(timer);
  }, [gps, activeRide, routeCoords, displayStops]);

  useEffect(() => {
    if (!gps) return;

    // Auto-detach an auto-detected ride if the linked vehicle is live and >250m away for >30s.
    if (activeRide?.autoDetected) {
      const linked = vehicles.find((v) => v.id === activeRide.vehicleId);
      if (linked) {
        const dist = haversineMeters(gps, linked);
        if (dist > AUTO_DETACH_DISTANCE_M) {
          if (divergedSinceRef.current === null) {
            divergedSinceRef.current = Date.now();
          } else if (Date.now() - divergedSinceRef.current >= AUTO_DETACH_DURATION_MS) {
            divergedSinceRef.current = null;
            setActiveRide(null);
            saveActiveRideLink(null);
          }
        } else {
          divergedSinceRef.current = null;
        }
      }
      return;
    }
    divergedSinceRef.current = null;

    if (!vehicles.length) return;
    const now = Date.now();
    const eligibleVehicles = vehicles.filter((v) => {
      const cooldownUntil = dismissedVehiclesRef.current.get(v.id);
      if (cooldownUntil && now < cooldownUntil) return false;
      if (cooldownUntil && now >= cooldownUntil) dismissedVehiclesRef.current.delete(v.id);
      return true;
    });

    const match = detectCoMovingVehicle(gps, eligibleVehicles, prevFixRef.current);
    if (!prevFixRef.current || gps.timestamp !== prevFixRef.current.timestamp) {
      prevFixRef.current = gps;
    }
    if (match && !activeRide) {
      const link: ActiveRideLink = {
        vehicleId: match.id,
        bodyNumber: match.body_number,
        plateNumber: match.plate_number,
        autoDetected: true,
        linkedAt: new Date().toISOString(),
      };
      setActiveRide(link);
      saveActiveRideLink(link);
    }
  }, [gps, vehicles, activeRide]);

  const selectRide = useCallback((ride: ActiveRideLink) => {
    if (ride.vehicleId) {
      dismissedVehiclesRef.current.delete(ride.vehicleId);
    }
    divergedSinceRef.current = null;
    setActiveRide(ride);
    saveActiveRideLink(ride);
  }, []);

  const endRide = useCallback(() => {
    if (activeRide?.vehicleId) {
      dismissedVehiclesRef.current.set(activeRide.vehicleId, Date.now() + END_RIDE_COOLDOWN_MS);
    }
    divergedSinceRef.current = null;
    setActiveRide(null);
    saveActiveRideLink(null);
  }, [activeRide]);

  const visibleNotice = serviceNotice && serviceNotice.id !== dismissedNoticeId ? serviceNotice : null;

  return {
    stops,
    displayStops,
    routeCoords,
    fareMatrix,
    vehicles,
    loadingCatalog,
    loadingFleet: fleetTracker.loading,
    realtimeConnected: fleetTracker.realtimeConnected,
    gps,
    gpsPermission: gpsState.permissionState,
    activeRide,
    selectRide,
    endRide,
    liveGeofenceAlert,
    visibleNotice,
    dismissNotice: () => setDismissedNoticeId(serviceNotice?.id ?? null),
  };
}
