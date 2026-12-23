import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { maplibregl } from '../core/maplibreSetup';
import { Bell, BellOff, Eye, LocateFixed, Maximize2, Play, Route, X } from 'lucide-react';
import type {
  ActiveRideLink,
  GeoPoint,
  GpsFix,
  StopRecord,
  TrackedVehicleTelemetry,
} from '../core/types';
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
import { normalizeDisplayStopNumber } from '../core/liveTracking';
import { computeVehicleEtaMinutes, haversineMeters } from '../core/transitMath';
import {
  createVehicleMarkerEngine,
  syncAccuracyCircleLayer,
  syncVehicleTrailLayers,
} from '../core/vehicleMarkerEngine';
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
  routeCoords: GeoPoint[];
  stops: StopRecord[];
  vehicles: TrackedVehicleTelemetry[];
  gps: GpsFix | null;
  gpsPermission: 'prompt' | 'granted' | 'denied' | 'unsupported';
  loadingCatalog: boolean;
  loadingFleet?: boolean;
  focusStop: StopRecord | null;
  focusSeq: number;
  activeRide: ActiveRideLink | null;
  onSelectRide: (ride: ActiveRideLink) => void;
  onEndRide: () => void;
  onOpenRidePicker: () => void;
  onOpenGuidelines: () => void;
  topBannerCount?: number;
}

export function LiveMapTab({
  isActive,
  routeCoords,
  stops,
  vehicles,
  gps,
  gpsPermission,
  loadingCatalog,
  loadingFleet = false,
  focusStop,
  focusSeq,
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
  const mapRef = useRef<maplibregl.Map | null>(null);
  const stopMarkersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const markerEngineRef = useRef<ReturnType<typeof createVehicleMarkerEngine> | null>(null);
  const currentStyleRef = useRef<string>(isDark ? DARK_STYLE_URL : LIGHT_STYLE_URL);
  const hasFittedInitialRef = useRef(false);
  const lastFollowCoordRef = useRef<string | null>(null);
  const pendingDeepLinkUnitRef = useRef<string | null>(
    typeof window !== 'undefined' ? parseUnitQueryParam(window.location.search) : null,
  );
  const alertFiredKeyRef = useRef<string | null>(null);

  const [styleSeq, setStyleSeq] = useState(0);
  const [fallbackMode, setFallbackMode] = useState(() => !hasWebGlSupport());
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [demoVehicles, setDemoVehicles] = useState<TrackedVehicleTelemetry[]>([]);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [followVehicleId, setFollowVehicleId] = useState<string | null>(null);
  const [showTrails, setShowTrails] = useState(true);
  const [arrivalWatch, setArrivalWatch] = useState<ArrivalWatch | null>(null);
  const [triggeredAlert, setTriggeredAlert] = useState<ArrivalWatchEvaluation | null>(null);
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);

  const displayStops = stops.length ? stops : ROUTE1_FALLBACK_STOPS;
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
      mapRef.current?.flyTo({
        center: [match.longitude, match.latitude],
        zoom: 16,
        duration: 700,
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
  }, [vehicles, loadingFleet, t]);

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
    mapRef.current?.easeTo({
      center: [v.longitude, v.latitude],
      zoom: Math.max(mapRef.current.getZoom(), 15.6),
      duration: 600,
    });
  }, []);

  const handleSelectStop = useCallback((stop: StopRecord) => {
    setSelectedStopId(stop.id);
    setSelectedVehicleId(null);
    setFollowVehicleId(null);
    lastFollowCoordRef.current = null;
    setSheetExpanded(true);
    mapRef.current?.flyTo({
      center: [stop.longitude, stop.latitude],
      zoom: Math.max(mapRef.current.getZoom(), 15.5),
      duration: 600,
    });
  }, []);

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
    map.fitBounds(bounds, {
      padding: { top: 86, bottom: 245, left: 40, right: 68 },
      maxZoom: 14.5,
      duration: 650,
    });
  }, [orderedStops, routeCoords]);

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
        map.fitBounds(bounds, {
          padding: { top: 112, bottom: 255, left: 56, right: 72 },
          maxZoom: 15.2,
          duration: 700,
        });
      }
    }
  }, [vehicles.length, isDemoActive, routeCoords, orderedStops]);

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

  // Route 1 polyline layer — Life360 Royal Violet with soft lavender casing
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleSeq === 0 || routeCoords.length < 2) return;
    const geojson: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: routeCoords.map((p) => [p.longitude, p.latitude]),
      },
    };
    const casingColor = isDark ? '#4C1D95' : '#EDE9FE';
    try {
      const existing = map.getSource('route1-line') as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(geojson);
        if (map.getLayer('route1-casing')) {
          map.setPaintProperty('route1-casing', 'line-color', casingColor);
        }
        if (map.getLayer('route1-stroke')) {
          map.setPaintProperty('route1-stroke', 'line-color', '#7C3AED');
        }
      } else {
        map.addSource('route1-line', { type: 'geojson', data: geojson });
        map.addLayer({
          id: 'route1-casing',
          type: 'line',
          source: 'route1-line',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': casingColor, 'line-width': 8, 'line-opacity': 0.94 },
        });
        map.addLayer({
          id: 'route1-stroke',
          type: 'line',
          source: 'route1-line',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#7C3AED', 'line-width': 4.5, 'line-opacity': 0.98 },
        });
      }
    } catch {
      // Safe guard during style switch transitions
    }
  }, [styleSeq, routeCoords, isDark]);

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
    syncAccuracyCircleLayer(map, selectedVehicle);
  }, [styleSeq, trailLayerSig, selectedVehicleId, showTrails]);

  // Smooth animated Life360 vehicle markers
  useEffect(() => {
    if (!markerEngineRef.current) return;
    markerEngineRef.current.sync(displayedVehicles, selectedVehicleId);
  }, [displayedVehicles, selectedVehicleId]);

  // Camera follow lock — pan only when followed vehicle coordinates move so user zoom stays respected.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !followVehicleId) {
      lastFollowCoordRef.current = null;
      return;
    }
    const target = displayedVehicles.find((v) => v.id === followVehicleId);
    if (!target) return;
    const coordKey = `${target.id}:${target.latitude.toFixed(6)}:${target.longitude.toFixed(6)}`;
    if (lastFollowCoordRef.current === coordKey) return;
    const isInitialLock = !lastFollowCoordRef.current?.startsWith(`${target.id}:`);
    lastFollowCoordRef.current = coordKey;
    map.easeTo({
      center: [target.longitude, target.latitude],
      zoom: isInitialLock ? Math.max(map.getZoom(), 15.8) : map.getZoom(),
      duration: 650,
    });
  }, [displayedVehicles, followVehicleId]);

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
        map.flyTo({ center: [stop.longitude, stop.latitude], zoom: Math.max(map.getZoom(), 15.5), duration: 600 });
      });
      stopMarkersRef.current.push(
        new maplibregl.Marker({ element: el }).setLngLat([stop.longitude, stop.latitude]).addTo(map),
      );
    });

    if (stops.length >= 2 && !hasFittedInitialRef.current && !pendingDeepLinkUnitRef.current) {
      hasFittedInitialRef.current = true;
      const bounds = new maplibregl.LngLatBounds();
      orderedStops.forEach((s) => bounds.extend([s.longitude, s.latitude]));
      routeCoords.forEach((p) => bounds.extend([p.longitude, p.latitude]));
      map.fitBounds(bounds, {
        padding: { top: 86, bottom: 245, left: 40, right: 68 },
        maxZoom: 14.5,
        duration: 0,
      });
    }
  }, [orderedStops, activeStop?.id, stops.length, routeCoords]);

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
      userMarkerRef.current = new maplibregl.Marker({ element: createUserDotEl() })
        .setLngLat([gps.longitude, gps.latitude])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([gps.longitude, gps.latitude]);
    }
  }, [gps]);

  useEffect(() => {
    if (!focusStop || !mapRef.current || focusSeq === 0) return;
    setSelectedStopId(focusStop.id);
    setSelectedVehicleId(null);
    setFollowVehicleId(null);
    lastFollowCoordRef.current = null;
    setSheetExpanded(true);
    mapRef.current.flyTo({ center: [focusStop.longitude, focusStop.latitude], zoom: 16.4, duration: 850 });
  }, [focusStop, focusSeq]);

  const handleFitFleet = () => {
    const map = mapRef.current;
    if (!map) return;
    setFollowVehicleId(null);
    lastFollowCoordRef.current = null;
    if (displayedVehicles.length === 0) {
      handleFitCorridor();
      return;
    }
    if (displayedVehicles.length === 1) {
      map.flyTo({
        center: [displayedVehicles[0].longitude, displayedVehicles[0].latitude],
        zoom: 15.8,
        duration: 650,
      });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    displayedVehicles.forEach((v) => bounds.extend([v.longitude, v.latitude]));
    map.fitBounds(bounds, {
      padding: { top: 112, bottom: 280, left: 60, right: 96 },
      maxZoom: 15.5,
      duration: 700,
    });
  };

  const walkDistanceLabel = gps && activeStop ? formatMeters(haversineMeters(gps, activeStop)) : null;
  const overlayBasePx = 72 + topBannerCount * 52;
  const secondaryOffsetPx =
    overlayBasePx + (isDemoActive ? 46 : 0) + (deepLinkNotice ? 52 : 0) + (triggeredAlert ? 56 : 0);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#F7F5FC] dark:bg-[#0B0914]">
      {fallbackMode ? (
        <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            {t('Map Unavailable', 'Walang Mapa')}
          </p>
          <p className="mt-1 text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
            {displayedVehicles.length}{' '}
            {isDemoActive ? t('demo below', 'demo sa ibaba') : t('live below', 'live sa ibaba')}
          </p>
        </div>
      ) : (
        <div ref={containerRef} className="h-full w-full" />
      )}

      {/* Subtle loading pill */}
      {(loadingCatalog || (!fallbackMode && styleSeq === 0)) && (
        <div
          className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 rounded-full border border-white/80 bg-white/92 px-3.5 py-1.5 text-xs font-bold text-slate-700 shadow-lg backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/92 dark:text-slate-200"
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
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/80 bg-white/92 text-slate-700 shadow-lg shadow-slate-900/14 backdrop-blur-xl transition active:scale-[0.95] hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/92 dark:text-slate-100 dark:hover:bg-slate-800"
          style={{ touchAction: 'manipulation', userSelect: 'none' }}
        >
          <LocateFixed
            className={`h-5 w-5 ${
              gps
                ? 'text-violet-600 dark:text-violet-400'
                : gpsPermission === 'denied'
                  ? 'text-amber-500 dark:text-amber-400'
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
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/80 bg-white/92 text-slate-700 shadow-lg shadow-slate-900/14 backdrop-blur-xl transition active:scale-[0.95] hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/92 dark:text-slate-100 dark:hover:bg-slate-800"
          style={{ touchAction: 'manipulation', userSelect: 'none' }}
        >
          <Maximize2 className="h-4 w-4 text-slate-700 dark:text-slate-200" aria-hidden="true" />
        </button>

        <button
          type="button"
          aria-pressed={showTrails}
          onClick={() => setShowTrails((prev) => !prev)}
          title={t('Trails', 'Bakas')}
          aria-label={showTrails ? t('Hide speed trails', 'Itago ang bakas') : t('Show speed trails', 'Ipakita ang bakas')}
          className={`flex h-11 w-11 items-center justify-center rounded-full border shadow-lg backdrop-blur-xl transition active:scale-[0.95] ${
            showTrails
              ? 'border-violet-500 bg-violet-600 text-white shadow-violet-600/35 hover:bg-violet-700'
              : 'border-white/80 bg-white/92 text-slate-700 shadow-slate-900/14 hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/92 dark:text-slate-200 dark:hover:bg-slate-800'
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
                ? 'border-violet-500 bg-violet-600 text-white shadow-violet-600/40 hover:bg-violet-700'
                : 'border-white/80 bg-white/92 text-violet-600 shadow-slate-900/14 hover:bg-violet-50 dark:border-slate-700/80 dark:bg-slate-900/92 dark:text-violet-400 dark:hover:bg-slate-800'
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
          className="absolute left-1/2 z-20 inline-flex min-h-9 -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-violet-300/70 bg-violet-600/95 px-3.5 text-xs font-bold text-white shadow-lg shadow-violet-600/35 backdrop-blur-xl transition active:scale-[0.97] hover:bg-violet-700"
          style={{
            top: `calc(env(safe-area-inset-top, 0px) + ${overlayBasePx}px)`,
            touchAction: 'manipulation',
            userSelect: 'none',
          }}
        >
          <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('Demo Preview · Exit', 'Demo Preview · Isara')}</span>
        </button>
      )}

      {/* Offline ?unit= deep link notice */}
      {deepLinkNotice && (
        <div
          role="status"
          className="absolute left-3 right-16 z-20 mx-auto flex min-h-11 max-w-md items-center justify-between gap-2 rounded-full border border-amber-300/90 bg-amber-50/95 pl-3.5 pr-1 text-xs font-bold text-amber-950 shadow-lg backdrop-blur-xl sm:right-3 dark:border-amber-700 dark:bg-amber-950/90 dark:text-amber-100"
          style={{ top: `calc(env(safe-area-inset-top, 0px) + ${overlayBasePx + (isDemoActive ? 46 : 0)}px)` }}
        >
          <span className="truncate">{deepLinkNotice}</span>
          <button
            type="button"
            aria-label={t('Dismiss notice', 'Isara')}
            onClick={() => setDeepLinkNotice(null)}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-amber-700 transition active:scale-[0.97] hover:bg-amber-200/70 dark:text-amber-300 dark:hover:bg-amber-900"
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

      {/* Armed silent badge when alarm is waiting — constrained against right rail & 390px viewport */}
      {arrivalWatch && !triggeredAlert && (
        <button
          type="button"
          onClick={handleCancelArrivalAlert}
          aria-label={t('Cancel arrival alert', 'Kanselahin ang alerto')}
          className="absolute left-3 right-16 z-10 inline-flex min-h-11 max-w-[calc(100%-5rem)] items-center gap-1.5 rounded-full border border-violet-300/90 bg-violet-600/94 px-3.5 text-xs font-bold tabular-nums text-white shadow-lg shadow-violet-600/30 backdrop-blur-xl transition active:scale-[0.97] hover:bg-violet-700 sm:right-auto sm:max-w-sm"
          style={{
            top: `calc(env(safe-area-inset-top, 0px) + ${secondaryOffsetPx}px)`,
            touchAction: 'manipulation',
            userSelect: 'none',
          }}
        >
          <Bell className="h-3.5 w-3.5 shrink-0 animate-pulse" aria-hidden="true" />
          <span className="truncate">
            {arrivalWatch.kind === 'alight_stop'
              ? `${t('Drop-off', 'Babaan')} · ${arrivalWatch.stopName.split('/')[0].trim()}`
              : `${t(`Alert ≤${arrivalWatch.thresholdMinutes}m`, `Alerto ≤${arrivalWatch.thresholdMinutes}m`)} · ${arrivalWatch.stopName.split('/')[0].trim()}`}
          </span>
          <BellOff className="h-3.5 w-3.5 shrink-0 opacity-85" aria-hidden="true" />
        </button>
      )}

      <LiveMapSheet
        expanded={sheetExpanded}
        onToggle={() => setSheetExpanded((p) => !p)}
        hasGps={Boolean(gps)}
        gps={gps}
        stops={orderedStops}
        activeStop={activeStop}
        activeStopNumber={activeStopNumber}
        walkDistanceLabel={walkDistanceLabel}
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
