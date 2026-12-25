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
const SELECTED_ROUTE_KEY = 'ejeephero_selected_route_v1';

function readStoredRouteId(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(SELECTED_ROUTE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function useCommuterTransit() {
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [stops, setStops] = useState<StopRecord[]>([]);
  const [fareMatrices, setFareMatrices] = useState<FareMatrixRecord[]>([]);
  const [fallbackFareMatrix, setFallbackFareMatrix] = useState<FareMatrixRecord | null>(null);
  const [selectedRouteId, setSelectedRouteIdState] = useState<string>(readStoredRouteId);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [activeRide, setActiveRide] = useState<ActiveRideLink | null>(() => loadActiveRideLink());
  const [serviceNotices, setServiceNotices] = useState<ActiveServiceNotice[]>([]);
  const [dismissedNoticeId, setDismissedNoticeId] = useState<string | null>(null);
  const [liveGeofenceAlert, setLiveGeofenceAlert] = useState<GeofenceAlert | null>(null);

  const isMountedRef = useRef(true);
  const lastCatalogVersionRef = useRef<string | null>(null);
  const dwellStartRef = useRef<number | null>(null);
  const prevFixRef = useRef<GpsFix | null>(null);
  const dismissedVehiclesRef = useRef<Map<string, number>>(new Map());
  const divergedSinceRef = useRef<number | null>(null);

  const gpsState = useBrowserGps(true);
  const gps = gpsState.fix;

  const setSelectedRouteId = useCallback((nextId: string) => {
    setSelectedRouteIdState(nextId);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(SELECTED_ROUTE_KEY, nextId);
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  useEffect(() => {
    if (routes.length === 0) return;
    if (selectedRouteId && routes.some((r) => r.id === selectedRouteId)) return;
    const defaultRoute =
      routes.find((r) => r.id === '550e8400-e29b-41d4-a716-446655440000') ??
      routes.find((r) => !r.is_coming_soon) ??
      routes[0];
    if (defaultRoute) {
      setSelectedRouteId(defaultRoute.id);
    }
  }, [routes, selectedRouteId, setSelectedRouteId]);

  const selectedRoute = useMemo(() => {
    if (routes.length === 0) return null;
    return (
      routes.find((r) => r.id === selectedRouteId) ??
      routes.find((r) => r.id === '550e8400-e29b-41d4-a716-446655440000') ??
      routes.find((r) => !r.is_coming_soon) ??
      routes[0] ??
      null
    );
  }, [routes, selectedRouteId]);

  const routeStops = useMemo(() => {
    if (!selectedRoute) return stops;
    return stops
      .filter((s) => s.route_id === selectedRoute.id)
      .sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0));
  }, [stops, selectedRoute]);

  const isRoute1Selected =
    !selectedRoute || selectedRoute.id === '550e8400-e29b-41d4-a716-446655440000';

  const routeCoords = useMemo(
    () => extractRouteCoords(selectedRoute, routeStops),
    [selectedRoute, routeStops],
  );
  const displayStops = routeStops.length
    ? routeStops
    : isRoute1Selected
      ? ROUTE1_FALLBACK_STOPS
      : [];

  const fareMatrix = useMemo(() => {
    if (selectedRoute) {
      const routeMatch =
        fareMatrices.find((m) => !m.effective_to && m.route_id === selectedRoute.id) ??
        fareMatrices.find((m) => m.route_id === selectedRoute.id);
      if (routeMatch) return routeMatch;
    }
    return fallbackFareMatrix ?? fareMatrices.find((m) => !m.effective_to) ?? fareMatrices[0] ?? null;
  }, [fareMatrices, fallbackFareMatrix, selectedRoute]);

  const fleetTracker = useLiveFleetTracker({
    stops: displayStops,
    includeSupervisorMetadata: false,
    enabled: true,
  });
  const allVehicles = fleetTracker.vehicles;
  const vehicles = useMemo(() => {
    if (routes.length <= 1 || !selectedRoute) return allVehicles;
    return allVehicles.filter((v) => v.route_id === selectedRoute.id);
  }, [allVehicles, routes.length, selectedRoute]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadCatalog = useCallback(async (silent = false) => {
    if (!silent) setLoadingCatalog(true);
    try {
      const cat = await fetchTransitCatalog();
      if (!isMountedRef.current) return;
      setRoutes(cat.routes);
      setStops(cat.stops);
      setFareMatrices(cat.fareMatrices);
      setFallbackFareMatrix(cat.activeFareMatrix ?? cat.fareMatrices[0] ?? null);
    } catch {
      // Offline / fallback Route 1 reference geometry & Sept 28 2026 matrix stay active.
    } finally {
      if (isMountedRef.current && !silent) setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog(false);
  }, [loadCatalog]);

  useEffect(() => {
    if (!fleetTracker.catalogVersion) return;
    if (lastCatalogVersionRef.current === null) {
      lastCatalogVersionRef.current = fleetTracker.catalogVersion;
      return;
    }
    if (lastCatalogVersionRef.current !== fleetTracker.catalogVersion) {
      lastCatalogVersionRef.current = fleetTracker.catalogVersion;
      void loadCatalog(true);
    }
  }, [fleetTracker.catalogVersion, loadCatalog]);

  useEffect(() => {
    let alive = true;
    async function refreshNotices() {
      try {
        const { data, error } = await supabase
          .from('service_notices')
          .select('id, route_id, notice_type, title, body')
          .is('cancelled_at', null)
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false })
          .limit(10);
        if (alive && !error && Array.isArray(data)) {
          setServiceNotices(data as ActiveServiceNotice[]);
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

  const serviceNotice = useMemo(() => {
    return (
      serviceNotices.find(
        (n) => !n.route_id || !selectedRoute || n.route_id === selectedRoute.id,
      ) ?? null
    );
  }, [serviceNotices, selectedRoute]);

  // Track unauthorized-corridor 8s dwell inside useEffect (StrictMode-safe and works even if GPS stops emitting identical coords).
  useEffect(() => {
    if (!gps || activeRide || routeCoords.length < 2 || displayStops.length === 0) {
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
      const linked = allVehicles.find((v) => v.id === activeRide.vehicleId);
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

    if (!allVehicles.length) return;
    const now = Date.now();
    const eligibleVehicles = allVehicles.filter((v) => {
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
  }, [gps, allVehicles, activeRide]);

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
    routes,
    selectedRoute,
    selectedRouteId,
    setSelectedRouteId,
    stops: routeStops,
    routeStops,
    displayStops,
    routeCoords,
    fareMatrix,
    vehicles,
    allVehicles,
    loadingCatalog,
    loadingFleet: fleetTracker.loading,
    realtimeConnected: fleetTracker.realtimeConnected,
    refreshFleet: fleetTracker.refresh,
    lastUpdatedAt: fleetTracker.lastUpdatedAt,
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
