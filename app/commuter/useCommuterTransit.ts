import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveRideLink,
  FareMatrixRecord,
  GeofenceAlert,
  GpsFix,
  LiveVehicle,
  RouteRecord,
  StopRecord,
} from '../core/types';
import { supabase } from '../core/supabase';
import { detectCoMovingVehicle, evaluateCommuterGeofence } from '../core/transitMath';
import {
  fetchFleetSnapshot,
  fetchTransitCatalog,
  loadActiveRideLink,
  saveActiveRideLink,
  useBrowserGps,
} from '../core/transitStore';
import type { ActiveServiceNotice } from './ContextualBanners';
import { ROUTE1_FALLBACK_STOPS, extractRouteCoords } from './commuterHelpers';

export function useCommuterTransit() {
  const [routes, setRoutes] = useState<RouteRecord[]>([]);
  const [stops, setStops] = useState<StopRecord[]>([]);
  const [fareMatrix, setFareMatrix] = useState<FareMatrixRecord | null>(null);
  const [vehicles, setVehicles] = useState<LiveVehicle[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loadingFleet, setLoadingFleet] = useState(true);
  const [activeRide, setActiveRide] = useState<ActiveRideLink | null>(() => loadActiveRideLink());
  const [serviceNotice, setServiceNotice] = useState<ActiveServiceNotice | null>(null);
  const [dismissedNoticeId, setDismissedNoticeId] = useState<string | null>(null);

  const dwellStartRef = useRef<number | null>(null);
  const prevFixRef = useRef<GpsFix | null>(null);

  const gpsState = useBrowserGps(true);
  const gps = gpsState.fix;

  const primaryRoute = useMemo(
    () => routes.find((r) => !r.is_coming_soon) ?? routes[0] ?? null,
    [routes],
  );
  const routeCoords = useMemo(() => extractRouteCoords(primaryRoute), [primaryRoute]);
  const displayStops = stops.length ? stops : ROUTE1_FALLBACK_STOPS;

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
    async function refreshLive() {
      try {
        const snap = await fetchFleetSnapshot();
        if (!alive) return;
        setVehicles(snap.vehicles);
      } catch {
        if (alive) setVehicles([]);
      } finally {
        if (alive) setLoadingFleet(false);
      }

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

    void refreshLive();
    const timer = window.setInterval(() => void refreshLive(), 6000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  const liveGeofenceAlert = useMemo<GeofenceAlert | null>(() => {
    if (!gps || activeRide) {
      dwellStartRef.current = null;
      return null;
    }
    const rawCheck = evaluateCommuterGeofence(gps, routeCoords, displayStops, 8000);
    if (rawCheck.inUnauthorizedCorridor) {
      if (dwellStartRef.current == null) dwellStartRef.current = gps.timestamp || Date.now();
      const dwellMs = Math.max(0, (gps.timestamp || Date.now()) - dwellStartRef.current);
      return evaluateCommuterGeofence(gps, routeCoords, displayStops, dwellMs);
    }
    dwellStartRef.current = null;
    return rawCheck;
  }, [gps, activeRide, routeCoords, displayStops]);

  useEffect(() => {
    if (!gps || !vehicles.length) return;
    const match = detectCoMovingVehicle(gps, vehicles, prevFixRef.current);
    prevFixRef.current = gps;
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
    setActiveRide(ride);
    saveActiveRideLink(ride);
  }, []);

  const endRide = useCallback(() => {
    setActiveRide(null);
    saveActiveRideLink(null);
  }, []);

  const visibleNotice = serviceNotice && serviceNotice.id !== dismissedNoticeId ? serviceNotice : null;

  return {
    stops,
    displayStops,
    routeCoords,
    fareMatrix,
    vehicles,
    loadingCatalog,
    loadingFleet,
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
