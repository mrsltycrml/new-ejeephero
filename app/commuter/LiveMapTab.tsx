import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { maplibregl } from '../core/maplibreSetup';
import { Bell, BellOff, LocateFixed, Maximize2, Route, X } from 'lucide-react';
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
  const [sheetExpanded, setSheetExpanded] = useState(true);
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
    () => (selectedVehicleId ? vehicles.find((v) => v.id === selectedVehicleId) ?? null : null),
    [vehicles, selectedVehicleId],
  );

  // Clear selection/follow cleanly if the vehicle ends its shift.
  useEffect(() => {
    if (selectedVehicleId && !vehicles.some((v) => v.id === selectedVehicleId)) {
      setSelectedVehicleId(null);
      setFollowVehicleId(null);
      lastFollowCoordRef.current = null;
    }
  }, [vehicles, selectedVehicleId]);

  // Honor ?unit=BODY deep links once when matching live vehicle arrives, or notify if offline after sync.
  useEffect(() => {
    const targetUnit = pendingDeepLinkUnitRef.current;
    if (!targetUnit) return;
    const match = vehicles.find((v) => v.body_number.trim().toUpperCase() === targetUnit);
    if (match) {
      pendingDeepLinkUnitRef.current = null;
      hasFittedInitialRef.current = true;
      setDeepLinkNotice(null);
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

  // Evaluate armed boarding/drop-off alarm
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
    if (!vehicles.length || !activeStop) return null;
    const ranked = vehicles
      .map((v) => ({ vehicle: v, etaMinutes: computeVehicleEtaMinutes(v, activeStop, routeCoords) }))
      .sort((a, b) => (a.etaMinutes ?? 999) - (b.etaMinutes ?? 999));
    return ranked[0] ?? null;
  }, [vehicles, activeStop, routeCoords]);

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
  }, [activeStop, arrivalWatch, activeRide, handleCancelArrivalAlert]);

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

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-right');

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

  // Route 1 polyline layer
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
    try {
      const existing = map.getSource('route1-line') as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(geojson);
      } else {
        map.addSource('route1-line', { type: 'geojson', data: geojson });
        map.addLayer({
          id: 'route1-casing',
          type: 'line',
          source: 'route1-line',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': isDark ? '#0f172a' : '#ffffff', 'line-width': 7, 'line-opacity': 0.88 },
        });
        map.addLayer({
          id: 'route1-stroke',
          type: 'line',
          source: 'route1-line',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#0066CC', 'line-width': 4.5, 'line-opacity': 0.95 },
        });
      }
    } catch {
      // Safe guard during style switch transitions
    }
  }, [styleSeq, routeCoords, isDark]);

  // Speed-colored trails & selected-vehicle GPS accuracy circle (keyed on coords/trail length, not 1s clock ticks)
  const trailLayerSig = useMemo(
    () =>
      vehicles
        .map((v) => `${v.id}:${v.latitude.toFixed(5)}:${v.longitude.toFixed(5)}:${v.trail.length}:${v.accuracy ?? ''}`)
        .join('|'),
    [vehicles],
  );
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleSeq === 0) return;
    syncVehicleTrailLayers(map, vehicles, selectedVehicleId, showTrails);
    syncAccuracyCircleLayer(map, selectedVehicle);
  }, [styleSeq, trailLayerSig, selectedVehicleId, showTrails]);

  // Smooth animated Life360 vehicle markers
  useEffect(() => {
    if (!markerEngineRef.current) return;
    markerEngineRef.current.sync(vehicles, selectedVehicleId);
  }, [vehicles, selectedVehicleId]);

  // Camera follow lock — pan only when followed vehicle coordinates move so user zoom stays respected.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !followVehicleId) {
      lastFollowCoordRef.current = null;
      return;
    }
    const target = vehicles.find((v) => v.id === followVehicleId);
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
  }, [vehicles, followVehicleId]);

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
        padding: { top: 82, bottom: 350, left: 48, right: 56 },
        maxZoom: 14.4,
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
    if (!map || vehicles.length === 0) return;
    setFollowVehicleId(null);
    lastFollowCoordRef.current = null;
    if (vehicles.length === 1) {
      map.flyTo({ center: [vehicles[0].longitude, vehicles[0].latitude], zoom: 15.8, duration: 650 });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    vehicles.forEach((v) => bounds.extend([v.longitude, v.latitude]));
    map.fitBounds(bounds, { padding: { top: 80, bottom: 260, left: 48, right: 48 }, maxZoom: 16, duration: 700 });
  };

  const walkDistanceLabel = gps && activeStop ? formatMeters(haversineMeters(gps, activeStop)) : null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-100 dark:bg-slate-900">
      {fallbackMode ? (
        <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            {t('Map Unavailable', 'Walang Mapa')}
          </p>
          <p className="mt-1 text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
            {vehicles.length} {t('live below', 'live sa ibaba')}
          </p>
        </div>
      ) : (
        <div ref={containerRef} className="h-full w-full" />
      )}

      {/* Top map controls */}
      <div className="pointer-events-none absolute top-3 left-3 right-14 z-10 flex flex-wrap items-center gap-1.5">
        {(loadingCatalog || (!fallbackMode && styleSeq === 0)) && (
          <div className="pointer-events-auto inline-flex min-h-11 items-center rounded-full border border-slate-200/80 bg-white/85 px-3.5 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/85 dark:text-slate-200">
            {t('Loading…', 'Nilo-load…')}
          </div>
        )}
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
          aria-label={
            gps
              ? t('Center on my GPS', 'Itutok sa GPS ko')
              : gpsPermission === 'denied'
                ? t('GPS off, center on Route 1', 'Walang GPS, itutok sa Route 1')
                : t('Center on Route 1', 'Itutok sa Route 1')
          }
          className="pointer-events-auto inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/85 px-3.5 text-xs font-bold text-slate-800 shadow-sm backdrop-blur-xl transition active:scale-[0.97] hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/85 dark:text-slate-100"
          style={{ touchAction: 'manipulation', userSelect: 'none' }}
        >
          <LocateFixed
            className={`h-4 w-4 shrink-0 ${
              gps
                ? 'text-blue-600 dark:text-blue-400'
                : gpsPermission === 'denied'
                  ? 'text-amber-500 dark:text-amber-400'
                  : 'text-slate-400 dark:text-slate-500'
            }`}
            aria-hidden="true"
          />
          <span>{t('GPS', 'GPS')}</span>
        </button>

        {vehicles.length > 0 && (
          <>
            <button
              type="button"
              onClick={handleFitFleet}
              aria-label={t('Fit all live units', 'Ipakita lahat ng live unit')}
              className="pointer-events-auto inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/85 px-3.5 text-xs font-bold text-slate-800 shadow-sm backdrop-blur-xl transition active:scale-[0.97] hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/85 dark:text-slate-100"
              style={{ touchAction: 'manipulation', userSelect: 'none' }}
            >
              <Maximize2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>{t('All', 'Lahat')}</span>
            </button>
            <button
              type="button"
              aria-pressed={showTrails}
              onClick={() => setShowTrails((prev) => !prev)}
              className={`pointer-events-auto inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold shadow-sm backdrop-blur-xl transition active:scale-[0.97] ${
                showTrails
                  ? 'border-emerald-300/90 bg-emerald-50/90 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/85 dark:text-emerald-300'
                  : 'border-slate-200/80 bg-white/85 text-slate-700 dark:border-slate-700/80 dark:bg-slate-900/85 dark:text-slate-300'
              }`}
              style={{ touchAction: 'manipulation', userSelect: 'none' }}
            >
              <Route className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('Trails', 'Bakas')}</span>
            </button>
          </>
        )}
      </div>

      {/* Offline ?unit= deep link notice */}
      {deepLinkNotice && (
        <div
          role="status"
          className="absolute top-16 left-3 right-3 z-20 mx-auto flex min-h-11 max-w-md items-center justify-between gap-2 rounded-2xl border border-amber-300/90 bg-amber-50/95 pl-3.5 pr-1 text-xs font-bold text-amber-950 shadow-lg backdrop-blur-xl dark:border-amber-700 dark:bg-amber-950/90 dark:text-amber-100"
        >
          <span className="truncate">{deepLinkNotice}</span>
          <button
            type="button"
            aria-label={t('Dismiss notice', 'Isara')}
            onClick={() => setDeepLinkNotice(null)}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-amber-700 transition active:scale-[0.97] hover:bg-amber-200/70 dark:text-amber-300 dark:hover:bg-amber-900"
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
          className="absolute top-16 left-3 right-3 z-20 mx-auto flex min-h-12 max-w-md items-center justify-between gap-2 rounded-2xl border border-emerald-400 bg-emerald-600/95 pl-3.5 pr-1 text-white shadow-xl backdrop-blur-xl"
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
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-emerald-100 transition active:scale-[0.97] hover:bg-emerald-500"
            style={{ touchAction: 'manipulation', userSelect: 'none' }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Armed silent badge when alarm is waiting — clicking always cancels the armed alarm */}
      {arrivalWatch && !triggeredAlert && (
        <button
          type="button"
          onClick={handleCancelArrivalAlert}
          aria-label={t('Cancel arrival alert', 'Kanselahin ang alerto')}
          className={`absolute left-3 z-10 inline-flex min-h-11 max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full border border-blue-300/90 bg-blue-600/92 px-3.5 text-xs font-bold tabular-nums text-white shadow-md backdrop-blur-xl transition active:scale-[0.97] hover:bg-blue-700 ${deepLinkNotice ? 'top-30' : 'top-16'}`}
          style={{ touchAction: 'manipulation', userSelect: 'none' }}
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
        onToggleArrivalAlert={handleToggleArrivalAlert}
        vehicles={vehicles}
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
        onSelectRide={onSelectRide}
        onEndRide={onEndRide}
        onOpenGuidelines={onOpenGuidelines}
        onOpenRidePicker={onOpenRidePicker}
      />
    </div>
  );
}
