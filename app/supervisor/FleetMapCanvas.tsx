import { useEffect, useMemo, useRef, useState } from 'react';
import { maplibregl } from '../core/maplibreSetup';
import { normalizeDisplayStopNumber } from '../core/liveTracking';
import {
  LIFE360_FOLLOW_DURATION_MS,
  computeSupervisorMapPadding,
  life360CubicEaseOut,
} from '../core/mapViewport';
import { OPERATOR_SPEED_CAP_KPH, SPEED_WARN_KPH } from '../core/transitMath';
import { useTheme } from '../core/theme';
import { useI18n } from '../core/i18n';
import {
  createVehicleMarkerEngine,
  syncAccuracyCircleLayer,
  syncVehicleTrailLayers,
} from '../core/vehicleMarkerEngine';
import { ROUTE1_OUTBOUND_ID, resolveRouteStrokeColor } from '../core/routeVisuals';
import type {
  IncidentRecord,
  RouteRecord,
  StopRecord,
  TrackedVehicleTelemetry,
} from '../core/types';
import { normalizeRouteCoordinates, normalizeRouteLineOrEmpty } from './supervisorConstants';

interface FleetMapCanvasProps {
  isActive: boolean;
  routes: RouteRecord[];
  stops: StopRecord[];
  vehicles: TrackedVehicleTelemetry[];
  incidents?: IncidentRecord[];
  selectedVehicleId: string | null;
  followVehicleId: string | null;
  onStopFollow: () => void;
  showTrails: boolean;
  fitFleetSignal: number;
  focusTarget?: { latitude: number; longitude: number; seq: number } | null;
  onSelectVehicle: (vehicle: TrackedVehicleTelemetry) => void;
}

const LIGHT_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark';

function hasWebGlSupport(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function speedBucket(speedKph: number | null | undefined): 'safe' | 'warn' | 'over' {
  const s = typeof speedKph === 'number' && Number.isFinite(speedKph) ? speedKph : 0;
  if (s > OPERATOR_SPEED_CAP_KPH) return 'over';
  if (s >= SPEED_WARN_KPH) return 'warn';
  return 'safe';
}

export function FleetMapCanvas({
  isActive,
  routes,
  stops,
  vehicles,
  incidents = [],
  selectedVehicleId,
  followVehicleId,
  onStopFollow,
  showTrails,
  fitFleetSignal,
  focusTarget,
  onSelectVehicle,
}: FleetMapCanvasProps) {
  const { isDark } = useTheme();
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const stopMarkersRef = useRef<maplibregl.Marker[]>([]);
  const incidentMarkersRef = useRef<maplibregl.Marker[]>([]);
  const markerEngineRef = useRef<ReturnType<typeof createVehicleMarkerEngine> | null>(null);
  const currentStyleRef = useRef<string>(isDark ? DARK_STYLE : LIGHT_STYLE);
  const hasFittedRef = useRef(false);
  const selectRef = useRef(onSelectVehicle);
  selectRef.current = onSelectVehicle;
  const stopFollowRef = useRef(onStopFollow);
  stopFollowRef.current = onStopFollow;

  const [styleSeq, setStyleSeq] = useState(0);
  const [fallbackMode, setFallbackMode] = useState(() => !hasWebGlSupport());

  const routeLine = useMemo(
    () => normalizeRouteCoordinates((routes[0] as { coordinates?: unknown } | undefined)?.coordinates),
    [routes],
  );

  const routeFeatures = useMemo<GeoJSON.Feature<GeoJSON.LineString>[]>(() => {
    if (routes.length === 0) {
      return [
        {
          type: 'Feature',
          properties: {
            color: resolveRouteStrokeColor(null, isDark, true),
          },
          geometry: { type: 'LineString', coordinates: routeLine },
        },
      ];
    }
    const features: GeoJSON.Feature<GeoJSON.LineString>[] = [];
    for (const r of routes) {
      const explicit = normalizeRouteLineOrEmpty(r.coordinates);
      let coords: [number, number][] = explicit;
      if (coords.length < 2) {
        if (r.id === ROUTE1_OUTBOUND_ID) {
          coords = normalizeRouteCoordinates(r.coordinates);
        } else {
          const rStops = stops
            .filter((s) => s.route_id === r.id && Number.isFinite(s.latitude) && Number.isFinite(s.longitude))
            .sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0));
          coords = rStops.map((s) => [s.longitude, s.latitude]);
        }
      }
      if (coords.length >= 2) {
        features.push({
          type: 'Feature',
          properties: {
            routeId: r.id,
            color: resolveRouteStrokeColor(r.color_code, isDark, r.id === ROUTE1_OUTBOUND_ID),
          },
          geometry: { type: 'LineString', coordinates: coords },
        });
      }
    }
    return features;
  }, [routes, stops, routeLine, isDark]);

  const orderedStopsByRoute = useMemo(() => {
    const groups = new Map<string, StopRecord[]>();
    for (const s of stops) {
      const key = s.route_id || ROUTE1_OUTBOUND_ID;
      const list = groups.get(key) ?? [];
      list.push(s);
      groups.set(key, list);
    }
    for (const list of groups.values()) {
      list.sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0));
    }
    return groups;
  }, [stops]);

  const orderedStops = useMemo(
    () => [...stops].sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0)),
    [stops],
  );

  const selectedVehicle = useMemo(
    () => (selectedVehicleId ? vehicles.find((v) => v.id === selectedVehicleId) ?? null : null),
    [vehicles, selectedVehicleId],
  );

  const openIncidents = useMemo(
    () =>
      incidents.filter(
        (inc) =>
          inc.status !== 'resolved' &&
          Number.isFinite(inc.latitude) &&
          Number.isFinite(inc.longitude),
      ),
    [incidents],
  );

  // Initialize MapLibre once
  useEffect(() => {
    if (fallbackMode || !containerRef.current || mapRef.current) return;
    const initialStyle = isDark ? DARK_STYLE : LIGHT_STYLE;
    currentStyleRef.current = initialStyle;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: initialStyle,
        center: [121.0295, 14.5665],
        zoom: 13.6,
        attributionControl: false,
      });
    } catch {
      setFallbackMode(true);
      return;
    }

    mapRef.current = map;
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
      stopFollowRef.current();
    });
    map.on('error', () => {
      // Suppress transient style/tile errors in offline/headless previews without crashing.
    });

    markerEngineRef.current = createVehicleMarkerEngine(map, {
      showDriverName: true,
      onSelect: (v) => selectRef.current(v),
    });

    return () => {
      markerEngineRef.current?.clear();
      markerEngineRef.current = null;
      stopMarkersRef.current.forEach((m) => m.remove());
      stopMarkersRef.current = [];
      incidentMarkersRef.current.forEach((m) => m.remove());
      incidentMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
      setStyleSeq(0);
    };
  }, [fallbackMode]);

  // Resize MapLibre when returning from another sidebar page
  useEffect(() => {
    if (!isActive || !mapRef.current) return;
    requestAnimationFrame(() => {
      mapRef.current?.resize();
    });
  }, [isActive]);

  // Cleanly swap light/dark style without tearing down map instance
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const nextStyle = isDark ? DARK_STYLE : LIGHT_STYLE;
    if (currentStyleRef.current === nextStyle) return;
    currentStyleRef.current = nextStyle;
    map.setStyle(nextStyle);
  }, [isDark]);

  // Draw all visible route polylines once style is ready
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleSeq === 0) return;
    const sourceId = 'supervisor-route1';
    const geojson: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
      type: 'FeatureCollection',
      features: routeFeatures,
    };
    const haloColor = isDark ? '#0A2540' : '#FFFFFF';
    try {
      const existing = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(geojson);
        if (map.getLayer('supervisor-route1-halo')) {
          map.setPaintProperty('supervisor-route1-halo', 'line-color', haloColor);
          map.setPaintProperty('supervisor-route1-halo', 'line-opacity', isDark ? 0.92 : 0.95);
        }
        if (map.getLayer('supervisor-route1-line')) {
          map.setPaintProperty('supervisor-route1-line', 'line-color', ['get', 'color']);
        }
      } else {
        map.addSource(sourceId, { type: 'geojson', data: geojson });
        map.addLayer({
          id: 'supervisor-route1-halo',
          type: 'line',
          source: sourceId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': haloColor, 'line-width': 8.5, 'line-opacity': isDark ? 0.92 : 0.95 },
        });
        map.addLayer({
          id: 'supervisor-route1-line',
          type: 'line',
          source: sourceId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['get', 'color'], 'line-width': isDark ? 4.5 : 5, 'line-opacity': 0.98 },
        });
      }
    } catch {
      // Safe guard during style transitions
    }
  }, [styleSeq, routeFeatures, isDark]);

  // Speed-colored trails & selected-vehicle GPS accuracy halo (keyed on coords/trail length, not 1s clock ticks)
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
    syncAccuracyCircleLayer(map, selectedVehicle, isDark);
  }, [styleSeq, trailLayerSig, selectedVehicleId, showTrails, isDark]);

  // Smooth animated Life360 vehicle pins
  useEffect(() => {
    if (!markerEngineRef.current) return;
    markerEngineRef.current.sync(vehicles, selectedVehicleId);
  }, [vehicles, selectedVehicleId]);

  // Designated stop pins (1-based numbering per route; no transform/scale on root marker)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    stopMarkersRef.current.forEach((m) => m.remove());
    stopMarkersRef.current = [];

    orderedStopsByRoute.forEach((groupStops) => {
      groupStops.forEach((stop, idx) => {
        if (!Number.isFinite(stop.latitude) || !Number.isFinite(stop.longitude)) return;
        const num = normalizeDisplayStopNumber(stop, idx, groupStops);
        const el = document.createElement('div');
        el.className = 'flex h-6 w-6 items-center justify-center';
        el.title = stop.name;

        const badge = document.createElement('span');
        badge.className =
          'flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-[#1E3A8A] text-[10px] font-bold text-white shadow-md dark:border-[#0C1D36]';
        badge.textContent = String(num);
        el.appendChild(badge);

        const popup = new maplibregl.Popup({ offset: 14, closeButton: false }).setText(
          `#${num} ${stop.name}`,
        );
        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([stop.longitude, stop.latitude])
          .setPopup(popup)
          .addTo(map);
        stopMarkersRef.current.push(marker);
      });
    });

    if (orderedStops.length >= 2 && !hasFittedRef.current && !focusTarget) {
      hasFittedRef.current = true;
      const bounds = new maplibregl.LngLatBounds();
      orderedStops.forEach((s) => bounds.extend([s.longitude, s.latitude]));
      routeFeatures.forEach((f) => {
        f.geometry.coordinates.forEach((pt) => bounds.extend([pt[0], pt[1]]));
      });
      map.fitBounds(bounds, {
        padding: { top: 68, bottom: 56, left: 56, right: 64 },
        maxZoom: 14.8,
        duration: 0,
      });
    }
  }, [orderedStopsByRoute, orderedStops, routeFeatures, focusTarget]);

  // Open SOS & fleet incident pins on supervisor map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    incidentMarkersRef.current.forEach((m) => m.remove());
    incidentMarkersRef.current = [];

    openIncidents.forEach((inc) => {
      const isSos = inc.incident_type === 'passenger_sos' || inc.incident_type === 'accident';
      const el = document.createElement('div');
      el.className = 'relative flex h-6 w-6 cursor-pointer items-center justify-center';
      el.title = `${inc.incident_type.toUpperCase()} · ${inc.vehicle_body_number || 'Commuter'}`;

      const ping = document.createElement('span');
      ping.className = `absolute inset-0 animate-ping rounded-full ${isSos ? 'bg-red-500/60' : 'bg-amber-400/60'}`;

      const dot = document.createElement('span');
      dot.className = `relative flex h-5 w-5 items-center justify-center rounded-full border-2 border-white text-[10px] font-black text-white shadow-md ${isSos ? 'bg-red-600' : 'bg-amber-500'}`;
      dot.textContent = '!';

      el.append(ping, dot);

      const popupText = [
        inc.incident_type.replace('_', ' ').toUpperCase(),
        inc.vehicle_body_number ? `Unit: ${inc.vehicle_body_number}` : null,
        inc.notes || null,
      ]
        .filter(Boolean)
        .join(' · ');

      const popup = new maplibregl.Popup({ offset: 14, closeButton: false }).setText(popupText);
      incidentMarkersRef.current.push(
        new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([inc.longitude, inc.latitude])
          .setPopup(popup)
          .addTo(map),
      );
    });
  }, [openIncidents]);

  // Smooth pan to selected vehicle (skipped when an explicit incident focusTarget triggered the selection)
  const lastFocusSeqRef = useRef<number>(0);
  const lastFollowCoordRef = useRef<string | null>(null);

  const getPadding = (hasSelectedCard: boolean) => {
    const rect = containerRef.current?.getBoundingClientRect();
    return computeSupervisorMapPadding({
      viewportWidth: rect?.width || window.innerWidth || 1024,
      viewportHeight: rect?.height || 520,
      hasSelectedCard,
    });
  };

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!selectedVehicleId) {
      map.easeTo({ padding: getPadding(false), duration: 350 });
      return;
    }
    if (focusTarget && focusTarget.seq !== lastFocusSeqRef.current) return;
    const found = vehicles.find((v) => v.id === selectedVehicleId);
    if (found && Number.isFinite(found.latitude) && Number.isFinite(found.longitude)) {
      map.easeTo({
        center: [found.longitude, found.latitude],
        zoom: Math.max(map.getZoom(), 15.2),
        padding: getPadding(true),
        duration: 550,
      });
    }
  }, [selectedVehicleId]);

  // Active camera follow lock — pan only when followed vehicle coordinates move so user zoom stays respected.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !followVehicleId) {
      lastFollowCoordRef.current = null;
      return;
    }
    const target = vehicles.find((v) => v.id === followVehicleId);
    if (target && Number.isFinite(target.latitude) && Number.isFinite(target.longitude)) {
      const coordKey = `${target.id}:${target.latitude.toFixed(6)}:${target.longitude.toFixed(6)}`;
      if (lastFollowCoordRef.current === coordKey) return;
      const isInitialLock = !lastFollowCoordRef.current?.startsWith(`${target.id}:`);
      lastFollowCoordRef.current = coordKey;
      map.easeTo({
        center: [target.longitude, target.latitude],
        zoom: isInitialLock ? Math.max(map.getZoom(), 15.6) : map.getZoom(),
        padding: getPadding(Boolean(selectedVehicleId)),
        duration: LIFE360_FOLLOW_DURATION_MS,
        easing: life360CubicEaseOut,
      });
    }
  }, [vehicles, followVehicleId, selectedVehicleId]);

  // Fit Fleet button signal
  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitFleetSignal === 0) return;
    lastFollowCoordRef.current = null;
    const pad = getPadding(Boolean(selectedVehicleId));
    if (vehicles.length === 0) {
      map.flyTo({ center: [121.0295, 14.5665], zoom: 13.8, padding: pad, duration: 600 });
      return;
    }
    if (vehicles.length === 1) {
      map.flyTo({
        center: [vehicles[0].longitude, vehicles[0].latitude],
        zoom: 15.6,
        padding: pad,
        duration: 650,
      });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    vehicles.forEach((v) => bounds.extend([v.longitude, v.latitude]));
    map.fitBounds(bounds, { padding: 80, maxZoom: 16, duration: 700 });
  }, [fitFleetSignal]);

  // Jump-to-incident camera focus (wait until map tab is visible, resize synchronously, then flyTo).
  useEffect(() => {
    const map = mapRef.current;
    if (!isActive || !map || !focusTarget) return;
    if (focusTarget.seq === lastFocusSeqRef.current) return;
    if (!Number.isFinite(focusTarget.latitude) || !Number.isFinite(focusTarget.longitude)) return;
    lastFocusSeqRef.current = focusTarget.seq;
    const raf = requestAnimationFrame(() => {
      map.resize();
      map.flyTo({
        center: [focusTarget.longitude, focusTarget.latitude],
        zoom: 16,
        padding: getPadding(Boolean(selectedVehicleId)),
        duration: 750,
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [isActive, focusTarget?.seq]);

  if (fallbackMode) {
    return (
      <div className="flex h-full min-h-[340px] flex-col items-center justify-center rounded-2xl border border-[#0A2540]/12 bg-[#F4F7FC] p-6 text-center sm:min-h-[460px] dark:border-[#1E3A5F] dark:bg-[#0C1D36]">
        <p className="text-sm font-semibold text-[#0A2540] dark:text-slate-100">
          {t('Makati Route 1 Corridor Preview (WebGL Unavailable)', 'Makati Route 1 Corridor (Walang WebGL)')}
        </p>
        <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-blue-100/75">
          {stops.length} {t('verified stops loaded', 'opisyal na hintuan')} · {vehicles.length} {t('live units reporting', 'aktibong yunit')}.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative z-0 isolate h-full min-h-[340px] w-full overflow-hidden rounded-2xl sm:min-h-[460px]"
    />
  );
}
