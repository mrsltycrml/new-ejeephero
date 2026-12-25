import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { maplibregl } from '../core/maplibreSetup';
import { Bell, BellOff, ExternalLink, Eye, Footprints, LocateFixed, Maximize2, Play, Route, X } from 'lucide-react';
import type {
  ActiveRideLink,
  GeoPoint,
  GpsFix,
  RouteRecord,
  StopRecord,
  TrackedVehicleTelemetry,
} from '../core/types';
import { ROUTE1_OUTBOUND_ID, resolveRouteStrokeColor, shortRouteLabel } from '../core/routeVisuals';
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from '../core/supabase';
import { useTheme } from '../core/theme';
import { useI18n } from '../core/i18n';
import {
  playArrivalChime,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
  triggerHaptic,
} from '../core/alertSound';
import {
  evaluateArrivalWatch,
  parseUnitQueryParam,
  type ArrivalWatch,
  type ArrivalWatchEvaluation,
} from '../core/arrivalAlerts';
import { buildDemoFleetVehicles, isDemoVehicleId } from '../core/demoFleet';
import {
  LIFE360_FOLLOW_DURATION_MS,
  computeCommuterMapPadding,
  life360CubicEaseOut,
} from '../core/mapViewport';
import { normalizeDisplayStopNumber } from '../core/liveTracking';
import { computeVehicleEtaMinutes, haversineMeters } from '../core/transitMath';
import {
  createVehicleMarkerEngine,
  syncAccuracyCircleLayer,
  syncVehicleTrailLayers,
} from '../core/vehicleMarkerEngine';
import {
  buildGoogleMapsWalkUrl,
  fetchWalkingPath,
  formatWalkEta,
  type WalkingPathResult,
} from '../core/walkingDirections';
import { ROUTE1_FALLBACK_STOPS, formatMeters } from './commuterHelpers';
import { createStopMarkerEl, createUserDotEl } from './mapMarkerDom';
import { LiveMapSheet } from './LiveMapSheet';

const LIGHT_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const MAKATI_CENTER: [number, number] = [121.0298, 14.5665];

function hasWebGlSupport(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

interface LiveMapTabProps {
  isActive: boolean;
  routes?: RouteRecord[];
  selectedRoute?: RouteRecord | null;
  onSelectRoute?: (routeId: string) => void;
  routeCoords: GeoPoint[];
  stops: StopRecord[];
  vehicles: TrackedVehicleTelemetry[];
  gps: GpsFix | null;
  gpsPermission: 'prompt' | 'granted' | 'denied' | 'unsupported';
  loadingCatalog: boolean;
  loadingFleet?: boolean;
  focusStop: StopRecord | null;
  focusWalk?: boolean;
  focusSeq: number;
  onOpenFareForStop?: (originId: string, destId: string) => void;
  activeRide: ActiveRideLink | null;
  onSelectRide: (ride: ActiveRideLink) => void;
  onEndRide: () => void;
  onOpenRidePicker: () => void;
  onOpenGuidelines: () => void;
  topBannerCount?: number;
}

export function LiveMapTab({
  isActive,
  routes,
  selectedRoute,
  onSelectRoute,
  routeCoords,
  stops,
  vehicles,
  gps,
  gpsPermission,
  loadingCatalog,
  loadingFleet = false,
  focusStop,
  focusWalk = false,
  focusSeq,
  onOpenFareForStop,
  activeRide,
  onSelectRide,
  onEndRide,
  onOpenRidePicker,
  onOpenGuidelines,
  topBannerCount = 0,
}: LiveMapTabProps) {
  const { isDark } = useTheme();
  const { lang, t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sheetBoxRef = useRef<HTMLDivElement | null>(null);
  const lastMeasuredSheetHeightRef = useRef<number>(0);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const stopMarkersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const markerEngineRef = useRef<ReturnType<typeof createVehicleMarkerEngine> | null>(null);
  const currentStyleRef = useRef<string>(isDark ? DARK_STYLE_URL : LIGHT_STYLE_URL);
  const hasFittedInitialRef = useRef(false);
  const lastSelectedRouteIdRef = useRef<string | null>(selectedRoute?.id ?? null);
  const lastFollowCoordRef = useRef<string | null>(null);
  const lastFollowLayoutKeyRef = useRef<string>('');
  const lastHandledFocusSeqRef = useRef(0);
  const pendingDeepLinkUnitRef = useRef<string | null>(
    typeof window !== 'undefined' ? parseUnitQueryParam(window.location.search) : null,
  );
  const alertFiredKeyRef = useRef<string | null>(null);
  const gpsRef = useRef<GpsFix | null>(gps);
  gpsRef.current = gps;
  const walkAbortRef = useRef<AbortController | null>(null);
  const walkReqSeqRef = useRef(0);

  const [styleSeq, setStyleSeq] = useState(0);
  const [fallbackMode, setFallbackMode] = useState(() => !hasWebGlSupport());
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [sheetLayoutSeq, setSheetLayoutSeq] = useState(0);
  const [selectFocusSeq, setSelectFocusSeq] = useState(0);
  const [demoMode, setDemoMode] = useState(false);
  const [demoVehicles, setDemoVehicles] = useState<TrackedVehicleTelemetry[]>([]);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [followVehicleId, setFollowVehicleId] = useState<string | null>(null);
  const [showTrails, setShowTrails] = useState(true);
  const [arrivalWatch, setArrivalWatch] = useState<ArrivalWatch | null>(null);
  const [triggeredAlert, setTriggeredAlert] = useState<ArrivalWatchEvaluation | null>(null);
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);
  const [walkGuide, setWalkGuide] = useState<{ stop: StopRecord; result: WalkingPathResult } | null>(null);
  const [loadingWalk, setLoadingWalk] = useState(false);
  const walkGuideRef = useRef<{ stop: StopRecord; result: WalkingPathResult } | null>(walkGuide);
  walkGuideRef.current = walkGuide;

  const isRoute1Selected = !selectedRoute || selectedRoute.id === ROUTE1_OUTBOUND_ID;
  const hasMultiRoutes = (routes?.length ?? 0) > 1 && Boolean(onSelectRoute);
  const displayStops = stops.length ? stops : isRoute1Selected ? ROUTE1_FALLBACK_STOPS : [];
  const orderedStops = useMemo(
    () => [...displayStops].sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0)),
    [displayStops],
  );

  // Auto-exit local demo preview whenever real fleet vehicles come online.
  useEffect(() => {
    if (vehicles.length > 0 && demoMode) {
      setDemoMode(false);
      setSelectedVehicleId((curr) => (isDemoVehicleId(curr) ? null : curr));
      setFollowVehicleId((curr) => (isDemoVehicleId(curr) ? null : curr));
      lastFollowCoordRef.current = null;
    }
  }, [vehicles.length, demoMode]);

  const isDemoActive = demoMode && vehicles.length === 0;

  useEffect(() => {
    if (!isDemoActive) {
      setDemoVehicles([]);
      return;
    }
    const tick = () => {
      setDemoVehicles(buildDemoFleetVehicles(routeCoords, orderedStops, Date.now()));
    };
    tick();
    const timer = window.setInterval(tick, 1200);
    return () => window.clearInterval(timer);
  }, [isDemoActive, routeCoords, orderedStops]);

  const displayedVehicles = isDemoActive ? demoVehicles : vehicles;

  const nearestStop = useMemo(() => {
    if (!gps) return orderedStops[0];
    return [...orderedStops].sort((a, b) => haversineMeters(gps, a) - haversineMeters(gps, b))[0];
  }, [orderedStops, gps]);

  const activeStop = useMemo(() => {
    if (selectedStopId) {
      const found = orderedStops.find((s) => s.id === selectedStopId);
      if (found) return found;
    }
    return nearestStop;
  }, [orderedStops, nearestStop, selectedStopId]);

  const activeStopNumber = useMemo(() => {
    if (!activeStop) return 1;
    const idx = orderedStops.findIndex((s) => s.id === activeStop.id);
    return normalizeDisplayStopNumber(activeStop, Math.max(0, idx), orderedStops);
  }, [activeStop, orderedStops]);

  const selectedVehicle = useMemo(
    () => (selectedVehicleId ? displayedVehicles.find((v) => v.id === selectedVehicleId) ?? null : null),
    [displayedVehicles, selectedVehicleId],
  );
  const selectedIsDemo = Boolean(selectedVehicle && isDemoVehicleId(selectedVehicle.id));

  // Clear selection/follow cleanly if a real vehicle ends its shift or demo preview exits.
  useEffect(() => {
    if (!selectedVehicleId) return;
    if (isDemoActive && demoVehicles.length === 0) return;
    if (!displayedVehicles.some((v) => v.id === selectedVehicleId)) {
      setSelectedVehicleId(null);
      setFollowVehicleId(null);
      lastFollowCoordRef.current = null;
    }
  }, [displayedVehicles, isDemoActive, demoVehicles.length, selectedVehicleId]);

  const handleClearWalkGuide = useCallback(() => {
    walkReqSeqRef.current += 1;
    walkAbortRef.current?.abort();
    walkAbortRef.current = null;
    setLoadingWalk(false);
    setWalkGuide(null);
  }, []);

  useEffect(() => {
    return () => {
      walkAbortRef.current?.abort();
    };
  }, []);

  // Auto-clear walking guide once commuter arrives within 25m of the target stop.
  useEffect(() => {
    if (!gps || !walkGuide) return;
    if (haversineMeters(gps, walkGuide.stop) <= 25) {
      handleClearWalkGuide();
    }
  }, [gps, walkGuide, handleClearWalkGuide]);

  // Reset selection, follow & walk guide when user switches to a different route, and re-fit corridor bounds.
  useEffect(() => {
    const nextId = selectedRoute?.id ?? null;
    if (lastSelectedRouteIdRef.current === nextId) return;
    lastSelectedRouteIdRef.current = nextId;
    hasFittedInitialRef.current = false;
    setSelectedStopId(null);
    setSelectedVehicleId(null);
    setFollowVehicleId(null);
    handleClearWalkGuide();
    lastFollowCoordRef.current = null;
    lastFollowLayoutKeyRef.current = '';
  }, [selectedRoute?.id, handleClearWalkGuide]);

  const hasWalkGuide = Boolean(walkGuide);
  const overlayBasePx = 72 + (hasMultiRoutes ? 48 : 0) + topBannerCount * 52;
  const walkGuideTopPx =
    overlayBasePx + (isDemoActive ? 46 : 0) + (deepLinkNotice ? 52 : 0) + (triggeredAlert ? 56 : 0);
  const secondaryOffsetPx = walkGuideTopPx + (hasWalkGuide ? 52 : 0);

  // Measure the live bottom sheet occlusion whenever it mounts or resizes (e.g. Details toggle).
  useEffect(() => {
    const el = sheetBoxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const record = () => {
      const container = containerRef.current;
      const box = sheetBoxRef.current;
      if (!container || !box) return;
      const cRect = container.getBoundingClientRect();
      const sRect = box.getBoundingClientRect();
      const occlusion = Math.max(0, Math.round(cRect.bottom - sRect.top));
      if (Math.abs(occlusion - lastMeasuredSheetHeightRef.current) > 12) {
        lastMeasuredSheetHeightRef.current = occlusion;
        setSheetLayoutSeq((n) => n + 1);
      }
    };
    const ro = new ResizeObserver(record);
    ro.observe(el);
    const raf = requestAnimationFrame(record);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [Boolean(selectedVehicle), sheetExpanded]);

  const getCameraPadding = useCallback(
    (expectDriverCard?: boolean) => {
      const container = containerRef.current;
      const h = container ? container.getBoundingClientRect().height : window.innerHeight || 844;
      const sheet = sheetBoxRef.current;
      let bottomOcclusion: number;
      if (expectDriverCard) {
        if (sheet && selectedVehicleId) {
          const cBottom = container?.getBoundingClientRect().bottom ?? h;
          bottomOcclusion = Math.max(0, cBottom - sheet.getBoundingClientRect().top);
        } else {
          bottomOcclusion = Math.round(h * 0.5);
        }
      } else if (sheet) {
        const cBottom = container?.getBoundingClientRect().bottom ?? h;
        bottomOcclusion = Math.max(0, cBottom - sheet.getBoundingClientRect().top);
      } else {
        bottomOcclusion = 230;
      }
      const topOverlayHeight =
        overlayBasePx +
        (isDemoActive ? 44 : 0) +
        (deepLinkNotice ? 48 : 0) +
        (triggeredAlert ? 52 : 0) +
        (hasWalkGuide ? 52 : 0);
      return computeCommuterMapPadding({
        viewportHeight: h,
        topOverlayHeight,
        bottomSheetOcclusion: bottomOcclusion,
      });
    },
    [selectedVehicleId, overlayBasePx, isDemoActive, deepLinkNotice, triggeredAlert, hasWalkGuide],
  );

  const handleToggleWalkToStop = useCallback(
    async (stop: StopRecord) => {
      if (walkGuideRef.current?.stop.id === stop.id) {
        handleClearWalkGuide();
        return;
      }
      const currentGps = gpsRef.current;
      if (!currentGps) return;

      walkAbortRef.current?.abort();
      const controller = new AbortController();
      walkAbortRef.current = controller;
      const seq = ++walkReqSeqRef.current;
      setLoadingWalk(true);
      try {
        const { data } = await supabase.auth.getSession();
        const result = await fetchWalkingPath({
          from: currentGps,
          to: stop,
          supabaseUrl: SUPABASE_URL,
          anonKey: SUPABASE_ANON_KEY,
          accessToken: data.session?.access_token ?? null,
          signal: controller.signal,
        });
        if (seq !== walkReqSeqRef.current) return;
        setWalkGuide({ stop, result });

        const map = mapRef.current;
        if (map) {
          const bounds = new maplibregl.LngLatBounds();
          bounds.extend([currentGps.longitude, currentGps.latitude]);
          bounds.extend([stop.longitude, stop.latitude]);
          result.points.forEach((p) => bounds.extend([p.longitude, p.latitude]));
          const pad = getCameraPadding(false);
          map.fitBounds(bounds, {
            padding: { top: Math.max(pad.top, 112), bottom: pad.bottom, left: 52, right: 76 },
            maxZoom: 17,
            duration: 600,
          });
        }
      } finally {
        if (seq === walkReqSeqRef.current) {
          setLoadingWalk(false);
        }
      }
    },
    [handleClearWalkGuide, getCameraPadding],
  );

  const handleToggleWalkToStopRef = useRef(handleToggleWalkToStop);
  handleToggleWalkToStopRef.current = handleToggleWalkToStop;

  // Honor ?unit=BODY deep links strictly against REAL live vehicles.
  useEffect(() => {
    const targetUnit = pendingDeepLinkUnitRef.current;
    if (!targetUnit) return;
    const match = vehicles.find((v) => v.body_number.trim().toUpperCase() === targetUnit);
    if (match) {
      pendingDeepLinkUnitRef.current = null;
      hasFittedInitialRef.current = true;
      setDeepLinkNotice(null);
      setDemoMode(false);
      setSelectedVehicleId(match.id);
      setFollowVehicleId(match.id);
      setSheetExpanded(true);
      setSelectFocusSeq((n) => n + 1);
      requestAnimationFrame(() => {
        mapRef.current?.flyTo({
          center: [match.longitude, match.latitude],
          zoom: 16,
          padding: getCameraPadding(true),
          duration: 700,
        });
      });
      return;
    }
    if (!loadingFleet) {
      pendingDeepLinkUnitRef.current = null;
      setDeepLinkNotice(
        t(
          `Unit ${targetUnit} offline`,
          `Offline ang yunit ${targetUnit}`,
        ),
      );
    }
  }, [vehicles, loadingFleet, t, getCameraPadding]);

  // Evaluate armed boarding/drop-off alarm strictly against REAL live vehicles (never demo).
  useEffect(() => {
    if (!arrivalWatch) return;
    const result = evaluateArrivalWatch(arrivalWatch, vehicles, orderedStops, routeCoords, gps);
    const key = `${arrivalWatch.kind}:${arrivalWatch.stopId}:${arrivalWatch.createdAt}`;
    if (result.triggered && alertFiredKeyRef.current !== key) {
      alertFiredKeyRef.current = key;
      setTriggeredAlert(result);
      playArrivalChime();
      triggerHaptic([160, 80, 160]);
      sendBrowserNotification(
        lang === 'fil' ? result.titleFil : result.titleEn,
        lang === 'fil' ? result.detailFil : result.detailEn,
        `ejeephero-alert-${arrivalWatch.stopId}`,
      );
    }
  }, [arrivalWatch, vehicles, orderedStops, routeCoords, gps, lang]);

  const nextUnitEta = useMemo(() => {
    if (!displayedVehicles.length || !activeStop) return null;
    const ranked = displayedVehicles
      .map((v) => ({ vehicle: v, etaMinutes: computeVehicleEtaMinutes(v, activeStop, routeCoords) }))
      .sort((a, b) => (a.etaMinutes ?? 999) - (b.etaMinutes ?? 999));
    return ranked[0] ?? null;
  }, [displayedVehicles, activeStop, routeCoords]);

  const selectedVehicleEta = useMemo(() => {
    if (!selectedVehicle || !activeStop) return null;
    return computeVehicleEtaMinutes(selectedVehicle, activeStop, routeCoords);
  }, [selectedVehicle, activeStop, routeCoords]);

  const handleSelectVehicle = useCallback((v: TrackedVehicleTelemetry) => {
    setSelectedVehicleId(v.id);
    setSheetExpanded(true);
    setSelectFocusSeq((n) => n + 1);
  }, []);

  // Re-center selected vehicle after the Life360DriverCard mounts so padding reflects its real height.
  useEffect(() => {
    if (selectFocusSeq === 0 || !selectedVehicleId) return;
    const target = displayedVehicles.find((v) => v.id === selectedVehicleId);
    if (!target) return;
    const raf = requestAnimationFrame(() => {
      const map = mapRef.current;
      if (!map) return;
      map.easeTo({
        center: [target.longitude, target.latitude],
        zoom: Math.max(map.getZoom(), 15.6),
        padding: getCameraPadding(true),
        duration: 550,
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [selectFocusSeq]);

  const handleSelectStop = useCallback(
    (stop: StopRecord) => {
      setSelectedStopId(stop.id);
      setSelectedVehicleId(null);
      setFollowVehicleId(null);
      lastFollowCoordRef.current = null;
      setSheetExpanded(true);
      requestAnimationFrame(() => {
        const map = mapRef.current;
        if (!map) return;
        map.flyTo({
          center: [stop.longitude, stop.latitude],
          zoom: Math.max(map.getZoom(), 15.5),
          padding: getCameraPadding(false),
          duration: 600,
        });
      });
    },
    [getCameraPadding],
  );

  const handleCancelArrivalAlert = useCallback(() => {
    setArrivalWatch(null);
    setTriggeredAlert(null);
    alertFiredKeyRef.current = null;
  }, []);

  const handleToggleArrivalAlert = useCallback(() => {
    if (!activeStop) return;
    if (selectedIsDemo) return;
    if (arrivalWatch && arrivalWatch.stopId === activeStop.id) {
      handleCancelArrivalAlert();
      return;
    }
    void requestBrowserNotificationPermission();
    alertFiredKeyRef.current = null;
    setTriggeredAlert(null);
    setArrivalWatch(
      activeRide
        ? {
            kind: 'alight_stop',
            stopId: activeStop.id,
            stopName: activeStop.name,
            radiusMeters: 250,
            createdAt: Date.now(),
          }
        : {
            kind: 'board_stop',
            stopId: activeStop.id,
            stopName: activeStop.name,
            thresholdMinutes: 2,
            createdAt: Date.now(),
          },
    );
  }, [activeStop, selectedIsDemo, arrivalWatch, activeRide, handleCancelArrivalAlert]);

  const handleSelectRideSafe = useCallback(
    (ride: ActiveRideLink) => {
      if (isDemoVehicleId(ride.vehicleId)) return;
      onSelectRide(ride);
    },
    [onSelectRide],
  );

  const handleFitCorridor = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const bounds = new maplibregl.LngLatBounds();
    let count = 0;
    orderedStops.forEach((s) => {
      bounds.extend([s.longitude, s.latitude]);
      count += 1;
    });
    routeCoords.forEach((p) => {
      bounds.extend([p.longitude, p.latitude]);
      count += 1;
    });
    if (count < 2) return;
    const pad = getCameraPadding(false);
    map.fitBounds(bounds, {
      padding: { top: pad.top, bottom: pad.bottom, left: 40, right: 76 },
      maxZoom: 14.5,
      duration: 650,
    });
  }, [orderedStops, routeCoords, getCameraPadding]);

  const handleToggleDemo = useCallback(() => {
    if (vehicles.length > 0) return;
    if (isDemoActive) {
      setDemoMode(false);
      setSelectedVehicleId((curr) => (isDemoVehicleId(curr) ? null : curr));
      setFollowVehicleId((curr) => (isDemoVehicleId(curr) ? null : curr));
      lastFollowCoordRef.current = null;
      return;
    }
    setDemoMode(true);
    setSelectedStopId(null);
    setSheetExpanded(false);
    const map = mapRef.current;
    if (map) {
      const preview = buildDemoFleetVehicles(routeCoords, orderedStops, Date.now());
      const bounds = new maplibregl.LngLatBounds();
      preview.forEach((v) => bounds.extend([v.longitude, v.latitude]));
      if (preview.length >= 2) {
        const pad = getCameraPadding(false);
        map.fitBounds(bounds, {
          padding: { top: Math.max(pad.top, 120), bottom: pad.bottom, left: 56, right: 78 },
          maxZoom: 15.2,
          duration: 700,
        });
      }
    }
  }, [vehicles.length, isDemoActive, routeCoords, orderedStops, getCameraPadding]);

  const selectVehicleRef = useRef(handleSelectVehicle);
  selectVehicleRef.current = handleSelectVehicle;

  // Initialize MapLibre once
  useEffect(() => {
    if (fallbackMode || !containerRef.current || mapRef.current) return;
    const initialStyle = isDark ? DARK_STYLE_URL : LIGHT_STYLE_URL;
    currentStyleRef.current = initialStyle;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: initialStyle,
        center: MAKATI_CENTER,
        zoom: 13.6,
        attributionControl: false,
      });
    } catch {
      setFallbackMode(true);
      return;
    }

    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');

    const collapseAttribution = () => {
      requestAnimationFrame(() => {
        containerRef.current?.querySelectorAll('.maplibregl-ctrl-attrib').forEach((el) => {
          el.classList.remove('maplibregl-compact-show');
          el.removeAttribute('open');
        });
      });
    };
    collapseAttribution();

    map.on('style.load', () => {
      collapseAttribution();
      setStyleSeq((n) => n + 1);
    });
    map.on('load', collapseAttribution);
    map.on('dragstart', () => {
      setFollowVehicleId(null);
    });
    map.on('error', () => {
      // Suppress transient tile errors without crashing map
    });

    markerEngineRef.current = createVehicleMarkerEngine(map, {
      showDriverName: false,
      onSelect: (v) => selectVehicleRef.current(v),
    });

    mapRef.current = map;

    return () => {
      markerEngineRef.current?.clear();
      markerEngineRef.current = null;
      stopMarkersRef.current.forEach((m) => m.remove());
      stopMarkersRef.current = [];
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      setStyleSeq(0);
    };
  }, [fallbackMode]);

  // Resize MapLibre when returning from another tab
  useEffect(() => {
    if (!isActive || !mapRef.current) return;
    requestAnimationFrame(() => {
      mapRef.current?.resize();
    });
  }, [isActive]);

  // Native Light / Dark style swap without destroying map instance
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const nextStyle = isDark ? DARK_STYLE_URL : LIGHT_STYLE_URL;
    if (currentStyleRef.current === nextStyle) return;
    currentStyleRef.current = nextStyle;
    map.setStyle(nextStyle);
  }, [isDark]);

  // Active route polyline layer — respects custom route color with dark-mode contrast fallback
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleSeq === 0) return;
    const geojson: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates:
          routeCoords.length >= 2 ? routeCoords.map((p) => [p.longitude, p.latitude]) : [],
      },
    };
    const casingColor = isDark ? '#0A2540' : '#FFFFFF';
    const strokeColor = resolveRouteStrokeColor(
      selectedRoute?.color_code,
      isDark,
      isRoute1Selected,
    );
    try {
      const existing = map.getSource('route1-line') as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(geojson);
        if (map.getLayer('route1-casing')) {
          map.setPaintProperty('route1-casing', 'line-color', casingColor);
        }
        if (map.getLayer('route1-stroke')) {
          map.setPaintProperty('route1-stroke', 'line-color', strokeColor);
        }
      } else {
        map.addSource('route1-line', { type: 'geojson', data: geojson });
        map.addLayer({
          id: 'route1-casing',
          type: 'line',
          source: 'route1-line',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': casingColor, 'line-width': 8.5, 'line-opacity': 0.94 },
        });
        map.addLayer({
          id: 'route1-stroke',
          type: 'line',
          source: 'route1-line',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': strokeColor, 'line-width': isDark ? 4.5 : 5, 'line-opacity': 0.98 },
        });
      }
    } catch {
      // Safe guard during style switch transitions
    }
  }, [styleSeq, routeCoords, isDark, selectedRoute?.color_code, isRoute1Selected]);

  // Walking guide dashed GeoJSON path — synced with styleSeq so it survives light/dark swaps
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleSeq === 0) return;
    const coordinates =
      walkGuide && walkGuide.result.points.length >= 2
        ? walkGuide.result.points.map((p) => [p.longitude, p.latitude])
        : [];
    const geojson: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates,
      },
    };
    const casingColor = isDark ? '#0A2540' : '#FFFFFF';
    const strokeColor = isDark ? '#FACC15' : '#0A2540';
    try {
      const existing = map.getSource('walk-guide') as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(geojson);
        if (map.getLayer('walk-guide-casing')) {
          map.setPaintProperty('walk-guide-casing', 'line-color', casingColor);
        }
        if (map.getLayer('walk-guide-stroke')) {
          map.setPaintProperty('walk-guide-stroke', 'line-color', strokeColor);
        }
      } else {
        map.addSource('walk-guide', { type: 'geojson', data: geojson });
        map.addLayer({
          id: 'walk-guide-casing',
          type: 'line',
          source: 'walk-guide',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': casingColor, 'line-width': 6, 'line-opacity': 0.85 },
        });
        map.addLayer({
          id: 'walk-guide-stroke',
          type: 'line',
          source: 'walk-guide',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': strokeColor,
            'line-width': 3.5,
            'line-opacity': 0.95,
            'line-dasharray': [2, 1.5],
          },
        });
      }
    } catch {
      // Safe guard during style switch transitions
    }
  }, [styleSeq, walkGuide, isDark]);

  // Speed-colored trails & selected-vehicle GPS accuracy circle (keyed on coords/trail length, not 1s clock ticks)
  const trailLayerSig = useMemo(
    () =>
      displayedVehicles
        .map((v) => `${v.id}:${v.latitude.toFixed(5)}:${v.longitude.toFixed(5)}:${v.trail.length}:${v.accuracy ?? ''}`)
        .join('|'),
    [displayedVehicles],
  );
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleSeq === 0) return;
    syncVehicleTrailLayers(map, displayedVehicles, selectedVehicleId, showTrails);
    syncAccuracyCircleLayer(map, selectedVehicle, isDark);
  }, [styleSeq, trailLayerSig, selectedVehicleId, showTrails, isDark]);

  // Smooth animated Life360 vehicle markers
  useEffect(() => {
    if (!markerEngineRef.current) return;
    markerEngineRef.current.sync(displayedVehicles, selectedVehicleId);
  }, [displayedVehicles, selectedVehicleId]);

  // Camera follow lock — pan with measured padding so the driver sits centered above the card
  // while respecting user zoom on subsequent ticks.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !followVehicleId) {
      lastFollowCoordRef.current = null;
      lastFollowLayoutKeyRef.current = '';
      return;
    }
    const target = displayedVehicles.find((v) => v.id === followVehicleId);
    if (!target) return;
    const coordKey = `${target.id}:${target.latitude.toFixed(6)}:${target.longitude.toFixed(6)}`;
    const layoutKey = `${sheetLayoutSeq}:${topBannerCount}:${isDemoActive ? 1 : 0}`;
    if (lastFollowCoordRef.current === coordKey && lastFollowLayoutKeyRef.current === layoutKey) {
      return;
    }
    const isInitialLock = !lastFollowCoordRef.current?.startsWith(`${target.id}:`);
    lastFollowCoordRef.current = coordKey;
    lastFollowLayoutKeyRef.current = layoutKey;
    map.easeTo({
      center: [target.longitude, target.latitude],
      zoom: isInitialLock ? Math.max(map.getZoom(), 15.8) : map.getZoom(),
      padding: getCameraPadding(true),
      duration: LIFE360_FOLLOW_DURATION_MS,
      easing: life360CubicEaseOut,
    });
  }, [displayedVehicles, followVehicleId, sheetLayoutSeq, topBannerCount, isDemoActive, getCameraPadding]);

  // Designated stops pins (1-based display numbering)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    stopMarkersRef.current.forEach((m) => m.remove());
    stopMarkersRef.current = [];
    orderedStops.forEach((stop, idx) => {
      const num = normalizeDisplayStopNumber(stop, idx, orderedStops);
      const el = createStopMarkerEl(stop, num, activeStop?.id === stop.id, () => {
        setSelectedStopId(stop.id);
        setSelectedVehicleId(null);
        setFollowVehicleId(null);
        lastFollowCoordRef.current = null;
        setSheetExpanded(true);
        requestAnimationFrame(() => {
          map.flyTo({
            center: [stop.longitude, stop.latitude],
            zoom: Math.max(map.getZoom(), 15.5),
            padding: getCameraPadding(false),
            duration: 600,
          });
        });
      });
      stopMarkersRef.current.push(
        new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([stop.longitude, stop.latitude])
          .addTo(map),
      );
    });

    if (stops.length >= 2 && !hasFittedInitialRef.current && !pendingDeepLinkUnitRef.current) {
      hasFittedInitialRef.current = true;
      const bounds = new maplibregl.LngLatBounds();
      orderedStops.forEach((s) => bounds.extend([s.longitude, s.latitude]));
      routeCoords.forEach((p) => bounds.extend([p.longitude, p.latitude]));
      map.fitBounds(bounds, {
        padding: { top: 88, bottom: 245, left: 40, right: 76 },
        maxZoom: 14.5,
        duration: 0,
      });
    }
  }, [orderedStops, activeStop?.id, stops.length, routeCoords, getCameraPadding]);

  // Commuter blue dot
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!gps) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      return;
    }
    if (!userMarkerRef.current) {
      userMarkerRef.current = new maplibregl.Marker({ element: createUserDotEl(), anchor: 'center' })
        .setLngLat([gps.longitude, gps.latitude])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([gps.longitude, gps.latitude]);
    }
  }, [gps]);

  useEffect(() => {
    if (!focusStop || !mapRef.current || focusSeq === 0) return;
    if (lastHandledFocusSeqRef.current === focusSeq) return;
    lastHandledFocusSeqRef.current = focusSeq;
    setSelectedStopId(focusStop.id);
    setSelectedVehicleId(null);
    setFollowVehicleId(null);
    lastFollowCoordRef.current = null;
    setSheetExpanded(true);
    if (focusWalk && gpsRef.current && walkGuideRef.current?.stop.id !== focusStop.id) {
      void handleToggleWalkToStopRef.current(focusStop);
      return;
    }
    requestAnimationFrame(() => {
      mapRef.current?.flyTo({
        center: [focusStop.longitude, focusStop.latitude],
        zoom: 16.4,
        padding: getCameraPadding(false),
        duration: 850,
      });
    });
  }, [focusStop, focusSeq, focusWalk, getCameraPadding]);

  const handleFitFleet = () => {
    const map = mapRef.current;
    if (!map) return;
    setFollowVehicleId(null);
    lastFollowCoordRef.current = null;
    const pad = getCameraPadding(Boolean(selectedVehicle));
    if (displayedVehicles.length === 0) {
      handleFitCorridor();
      return;
    }
    if (displayedVehicles.length === 1) {
      map.flyTo({
        center: [displayedVehicles[0].longitude, displayedVehicles[0].latitude],
        zoom: 15.8,
        padding: pad,
        duration: 650,
      });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    displayedVehicles.forEach((v) => bounds.extend([v.longitude, v.latitude]));
    map.fitBounds(bounds, {
      padding: { top: Math.max(pad.top, 112), bottom: pad.bottom, left: 60, right: 96 },
      maxZoom: 15.5,
      duration: 700,
    });
  };

  const walkDistanceLabel = gps && activeStop ? formatMeters(haversineMeters(gps, activeStop)) : null;
  const walkEtaLabel = gps && activeStop ? formatWalkEta(haversineMeters(gps, activeStop), lang) : null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#F4F7FC] dark:bg-[#061121]">
      {fallbackMode ? (
        <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
          <p className="text-sm font-bold text-[#0A2540] dark:text-slate-100">
            {t('Map Unavailable', 'Walang Mapa')}
          </p>
          <p className="mt-1 text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
            {displayedVehicles.length}{' '}
            {isDemoActive ? t('demo below', 'demo sa ibaba') : t('live below', 'live sa ibaba')}
          </p>
        </div>
      ) : (
        <div ref={containerRef} className="relative z-0 isolate h-full w-full" />
      )}

      {/* Multi-route switcher pill bar (hidden when only Route 1 is live) */}
      {hasMultiRoutes && routes && onSelectRoute && (
        <div
          role="tablist"
          aria-label={t('Select route', 'Pumili ng ruta')}
          className="no-scrollbar pointer-events-auto absolute left-3 right-16 z-20 flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:right-auto sm:max-w-lg"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 68px)' }}
        >
          {routes.map((r) => {
            const active = r.id === selectedRoute?.id;
            return (
              <button
                key={r.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectRoute(r.id)}
                className={`apple-press inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-bold shadow-md backdrop-blur-xl ${
                  active
                    ? 'border-[#0A2540] bg-[#0A2540]/95 text-white dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'apple-glass border-white/85 text-[#0A2540] hover:bg-white dark:border-[#1E3A5F] dark:text-slate-100'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/80"
                  style={{ backgroundColor: r.color_code || '#0A2540' }}
                  aria-hidden="true"
                />
                <span>{shortRouteLabel(r.name)}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Subtle loading pill */}
      {(loadingCatalog || (!fallbackMode && styleSeq === 0)) && (
        <div
          className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 rounded-full border border-white/85 bg-white/95 px-3.5 py-1.5 text-xs font-bold text-[#0A2540] shadow-lg backdrop-blur-xl dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95 dark:text-slate-100"
          style={{ top: `calc(env(safe-area-inset-top, 0px) + ${overlayBasePx}px)` }}
        >
          {t('Loading…', 'Nilo-load…')}
        </div>
      )}

      {/* Sleek floating vertical right-side circular rail */}
      <div
        className="pointer-events-auto absolute right-3 top-20 z-10 flex flex-col gap-2"
        style={{ top: 'calc(env(safe-area-inset-top, 0px) + 5rem)' }}
      >
        <button
          type="button"
          onClick={() => {
            setFollowVehicleId(null);
            lastFollowCoordRef.current = null;
            mapRef.current?.flyTo({
              center: gps ? [gps.longitude, gps.latitude] : MAKATI_CENTER,
              zoom: gps ? 15.5 : 13.8,
              padding: getCameraPadding(Boolean(selectedVehicle)),
              duration: 650,
            });
          }}
          title={t('GPS', 'GPS')}
          aria-label={
            gps
              ? t('Center on my GPS', 'Itutok sa GPS ko')
              : gpsPermission === 'denied'
                ? t('GPS off, center on Route 1', 'Walang GPS, itutok sa Route 1')
                : t('Center on Route 1', 'Itutok sa Route 1')
          }
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/85 bg-white/95 text-[#0A2540] shadow-lg shadow-[#0A2540]/16 backdrop-blur-xl transition active:scale-[0.95] hover:bg-white dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95 dark:text-white dark:hover:bg-[#102647]"
          style={{ touchAction: 'manipulation', userSelect: 'none' }}
        >
          <LocateFixed
            className={`h-5 w-5 ${
              gps
                ? 'text-[#0A2540] dark:text-[#FACC15]'
                : gpsPermission === 'denied'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-500 dark:text-slate-400'
            }`}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={handleFitFleet}
          title={t('Fit', 'Lahat')}
          aria-label={
            displayedVehicles.length > 0
              ? t('Fit all units', 'Ipakita lahat ng unit')
              : t('Fit Route 1', 'Ipakita ang Route 1')
          }
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/85 bg-white/95 text-[#0A2540] shadow-lg shadow-[#0A2540]/16 backdrop-blur-xl transition active:scale-[0.95] hover:bg-white dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95 dark:text-white dark:hover:bg-[#102647]"
          style={{ touchAction: 'manipulation', userSelect: 'none' }}
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          aria-pressed={showTrails}
          onClick={() => setShowTrails((prev) => !prev)}
          title={t('Trails', 'Bakas')}
          aria-label={showTrails ? t('Hide speed trails', 'Itago ang bakas') : t('Show speed trails', 'Ipakita ang bakas')}
          className={`flex h-11 w-11 items-center justify-center rounded-full border shadow-lg backdrop-blur-xl transition active:scale-[0.95] ${
            showTrails
              ? 'border-[#FACC15] bg-[#0A2540] text-[#FACC15] shadow-[#0A2540]/35 hover:bg-[#103466] dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]'
              : 'border-white/85 bg-white/95 text-[#0A2540] shadow-[#0A2540]/16 hover:bg-white dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95 dark:text-white dark:hover:bg-[#102647]'
          }`}
          style={{ touchAction: 'manipulation', userSelect: 'none' }}
        >
          <Route className="h-4.5 w-4.5" aria-hidden="true" />
        </button>

        {vehicles.length === 0 && (
          <button
            type="button"
            aria-pressed={isDemoActive}
            onClick={handleToggleDemo}
            title={isDemoActive ? t('Exit Demo', 'Isara ang Demo') : t('Preview Demo', 'Tingnan ang Demo')}
            aria-label={isDemoActive ? t('Exit demo preview', 'Isara ang demo preview') : t('Preview demo fleet', 'Tingnan ang demo fleet')}
            className={`flex h-11 w-11 items-center justify-center rounded-full border shadow-lg backdrop-blur-xl transition active:scale-[0.95] ${
              isDemoActive
                ? 'border-[#FACC15] bg-[#0A2540] text-[#FACC15] shadow-[#0A2540]/40 hover:bg-[#103466] dark:border-[#FACC15] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]'
                : 'border-white/85 bg-white/95 text-[#0A2540] shadow-[#0A2540]/16 hover:bg-[#FEF9C3] dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95 dark:text-[#FACC15] dark:hover:bg-[#102647]'
            }`}
            style={{ touchAction: 'manipulation', userSelect: 'none' }}
          >
            {isDemoActive ? (
              <Eye className="h-4.5 w-4.5" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 translate-x-[1px]" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {/* Floating Demo Preview pill at top-center */}
      {isDemoActive && (
        <button
          type="button"
          onClick={handleToggleDemo}
          aria-label={t('Exit demo preview', 'Isara ang demo preview')}
          className="absolute left-1/2 z-20 inline-flex min-h-9 -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#FACC15]/80 bg-[#0A2540]/95 px-3.5 text-xs font-bold text-white shadow-lg shadow-[#0A2540]/35 backdrop-blur-xl transition active:scale-[0.97] hover:bg-[#103466] dark:border-[#FACC15] dark:bg-[#0C1D36]/95"
          style={{
            top: `calc(env(safe-area-inset-top, 0px) + ${overlayBasePx}px)`,
            touchAction: 'manipulation',
            userSelect: 'none',
          }}
        >
          <Eye className="h-3.5 w-3.5 shrink-0 text-[#FACC15]" aria-hidden="true" />
          <span>{t('Demo Preview · Exit', 'Demo Preview · Isara')}</span>
        </button>
      )}

      {/* Offline ?unit= deep link notice */}
      {deepLinkNotice && (
        <div
          role="status"
          className="absolute left-3 right-16 z-20 mx-auto flex min-h-11 max-w-md items-center justify-between gap-2 rounded-full border border-[#FACC15]/80 bg-[#FEF9C3]/95 pl-3.5 pr-1 text-xs font-bold text-[#0A2540] shadow-lg backdrop-blur-xl sm:right-3 dark:border-[#FACC15]/60 dark:bg-[#1C2A3F]/95 dark:text-[#FEF08A]"
          style={{ top: `calc(env(safe-area-inset-top, 0px) + ${overlayBasePx + (isDemoActive ? 46 : 0)}px)` }}
        >
          <span className="truncate">{deepLinkNotice}</span>
          <button
            type="button"
            aria-label={t('Dismiss notice', 'Isara')}
            onClick={() => setDeepLinkNotice(null)}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#0A2540] transition active:scale-[0.97] hover:bg-[#FDE047]/70 dark:text-[#FACC15] dark:hover:bg-[#0A2540]"
            style={{ touchAction: 'manipulation', userSelect: 'none' }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Arrival / Drop-off Alarm Triggered Banner */}
      {triggeredAlert && (
        <div
          role="alert"
          className="absolute left-3 right-16 z-20 mx-auto flex min-h-12 max-w-md items-center justify-between gap-2 rounded-full border border-emerald-400 bg-emerald-600/95 pl-3.5 pr-1 text-white shadow-xl backdrop-blur-xl sm:right-3"
          style={{
            top: `calc(env(safe-area-inset-top, 0px) + ${overlayBasePx + (isDemoActive ? 46 : 0) + (deepLinkNotice ? 52 : 0)}px)`,
          }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <Bell className="h-4 w-4 shrink-0 animate-bounce" aria-hidden="true" />
            <div className="min-w-0 text-xs leading-snug">
              <p className="truncate font-extrabold">{t(triggeredAlert.titleEn, triggeredAlert.titleFil)}</p>
              <p className="truncate text-emerald-50">{t(triggeredAlert.detailEn, triggeredAlert.detailFil)}</p>
            </div>
          </div>
          <button
            type="button"
            aria-label={t('Dismiss arrival alert', 'Isara ang alerto')}
            onClick={handleCancelArrivalAlert}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-emerald-100 transition active:scale-[0.97] hover:bg-emerald-500"
            style={{ touchAction: 'manipulation', userSelect: 'none' }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Floating walking guide pill */}
      {walkGuide && (
        <div
          role="status"
          className="apple-glass-thick pointer-events-auto absolute left-3 right-16 z-20 flex min-h-11 max-w-sm items-center justify-between gap-2 rounded-full border border-[#0A2540]/15 pl-3 pr-1 text-xs font-bold text-[#0A2540] shadow-lg backdrop-blur-xl sm:right-auto dark:border-[#FACC15]/55 dark:text-slate-100"
          style={{ top: `calc(env(safe-area-inset-top, 0px) + ${walkGuideTopPx}px)` }}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <Footprints className="h-4 w-4 shrink-0 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
            <span className="truncate tabular-nums">
              {walkGuide.result.durationMinutes > 0
                ? `~${walkGuide.result.durationMinutes}m ${t('walk', 'lakad')} · ${formatMeters(walkGuide.result.distanceMeters)}`
                : `${t('Here', 'Dito')} · ${formatMeters(walkGuide.result.distanceMeters)}`}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <a
              href={buildGoogleMapsWalkUrl(walkGuide.stop, gps)}
              target="_blank"
              rel="noreferrer"
              className="apple-press inline-flex min-h-9 items-center gap-1 rounded-full bg-[#0A2540] px-2.5 text-[11px] font-bold text-[#FACC15] hover:bg-[#103466] dark:bg-[#FACC15] dark:text-[#0A2540] dark:hover:bg-[#FDE047]"
              style={{ userSelect: 'none' }}
            >
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Maps</span>
            </a>
            <button
              type="button"
              aria-label={t('Clear walk guide', 'Isara ang gabay sa lakad')}
              onClick={handleClearWalkGuide}
              className="apple-press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#0A2540] hover:bg-[#EBF2FF] dark:text-[#FACC15] dark:hover:bg-[#102647]"
              style={{ userSelect: 'none' }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Armed silent badge when alarm is waiting — constrained against right rail & 390px viewport */}
      {arrivalWatch && !triggeredAlert && (
        <button
          type="button"
          onClick={handleCancelArrivalAlert}
          aria-label={t('Cancel arrival alert', 'Kanselahin ang alerto')}
          className="absolute left-3 right-16 z-10 inline-flex min-h-11 max-w-[calc(100%-5rem)] items-center gap-1.5 rounded-full border border-[#FACC15]/80 bg-[#0A2540]/95 px-3.5 text-xs font-bold tabular-nums text-white shadow-lg shadow-[#0A2540]/30 backdrop-blur-xl transition active:scale-[0.97] hover:bg-[#103466] sm:right-auto sm:max-w-sm dark:bg-[#FACC15] dark:text-[#0A2540]"
          style={{
            top: `calc(env(safe-area-inset-top, 0px) + ${secondaryOffsetPx}px)`,
            touchAction: 'manipulation',
            userSelect: 'none',
          }}
        >
          <Bell className="h-3.5 w-3.5 shrink-0 animate-pulse text-[#FACC15] dark:text-[#0A2540]" aria-hidden="true" />
          <span className="truncate">
            {arrivalWatch.kind === 'alight_stop'
              ? `${t('Drop-off', 'Babaan')} · ${arrivalWatch.stopName.split('/')[0].trim()}`
              : `${t(`Alert ≤${arrivalWatch.thresholdMinutes}m`, `Alerto ≤${arrivalWatch.thresholdMinutes}m`)} · ${arrivalWatch.stopName.split('/')[0].trim()}`}
          </span>
          <BellOff className="h-3.5 w-3.5 shrink-0 opacity-85" aria-hidden="true" />
        </button>
      )}

      <LiveMapSheet
        sheetRef={sheetBoxRef}
        expanded={sheetExpanded}
        onToggle={() => setSheetExpanded((p) => !p)}
        hasGps={Boolean(gps)}
        gps={gps}
        selectedRoute={selectedRoute}
        stops={orderedStops}
        nearestStop={nearestStop}
        activeStop={activeStop}
        activeStopNumber={activeStopNumber}
        walkDistanceLabel={walkDistanceLabel}
        walkEtaLabel={walkEtaLabel}
        walkGuideStopId={walkGuide?.stop.id ?? null}
        loadingWalk={loadingWalk}
        onToggleWalkToStop={handleToggleWalkToStop}
        onOpenFareForStop={onOpenFareForStop}
        onSelectStop={handleSelectStop}
        arrivalAlertActive={Boolean(activeStop && arrivalWatch?.stopId === activeStop.id)}
        arrivalAlertLabel={
          activeStop && arrivalWatch?.stopId === activeStop.id
            ? t('Alert On', 'Naka-on')
            : null
        }
        onToggleArrivalAlert={selectedIsDemo ? undefined : handleToggleArrivalAlert}
        vehicles={displayedVehicles}
        selectedVehicle={selectedVehicle}
        selectedVehicleEta={selectedVehicleEta}
        onSelectVehicle={handleSelectVehicle}
        onClearSelectedVehicle={() => {
          setSelectedVehicleId(null);
          setFollowVehicleId(null);
          lastFollowCoordRef.current = null;
          lastFollowLayoutKeyRef.current = '';
          requestAnimationFrame(() => {
            mapRef.current?.easeTo({ padding: getCameraPadding(false), duration: 350 });
          });
        }}
        isFollowingSelected={Boolean(selectedVehicle && followVehicleId === selectedVehicle.id)}
        onToggleFollowSelected={() => {
          if (!selectedVehicle) return;
          setFollowVehicleId((curr) => (curr === selectedVehicle.id ? null : selectedVehicle.id));
        }}
        showTrails={showTrails}
        onToggleTrails={() => setShowTrails((p) => !p)}
        nextUnitEta={nextUnitEta}
        activeRide={activeRide}
        onSelectRide={handleSelectRideSafe}
        onEndRide={onEndRide}
        onOpenGuidelines={onOpenGuidelines}
        onOpenRidePicker={onOpenRidePicker}
        demoMode={isDemoActive}
        onToggleDemo={vehicles.length === 0 ? handleToggleDemo : undefined}
      />
    </div>
  );
}
