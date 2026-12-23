import { useEffect, useMemo, useRef, useState } from 'react';
import { maplibregl } from '../core/maplibreSetup';
import { normalizeDisplayStopNumber } from '../core/liveTracking';
import { OPERATOR_SPEED_CAP_KPH, SPEED_WARN_KPH } from '../core/transitMath';
import { useTheme } from '../core/theme';
import { useI18n } from '../core/i18n';
import {
  createVehicleMarkerEngine,
  syncAccuracyCircleLayer,
  syncVehicleTrailLayers,
} from '../core/vehicleMarkerEngine';
import type {
  IncidentRecord,
  RouteRecord,
  StopRecord,
  TrackedVehicleTelemetry,
} from '../core/types';
import { normalizeRouteCoordinates } from './supervisorConstants';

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

  // Draw Makati Route 1 polyline once style is ready
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleSeq === 0) return;
    const sourceId = 'supervisor-route1';
    const geojson = {
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'LineString' as const, coordinates: routeLine },
    };
    try {
      const existing = map.getSource(sourceId) as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(geojson);
      } else {
        map.addSource(sourceId, { type: 'geojson', data: geojson });
        map.addLayer({
          id: 'supervisor-route1-halo',
          type: 'line',
          source: sourceId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': isDark ? '#0f172a' : '#ffffff', 'line-width': 7, 'line-opacity': 0.85 },
        });
        map.addLayer({
          id: 'supervisor-route1-line',
          type: 'line',
          source: sourceId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#0066CC', 'line-width': 4, 'line-opacity': 0.92 },
        });
      }
    } catch {
      // Safe guard during style transitions
    }
  }, [styleSeq, routeLine, isDark]);

  // Speed-colored trails & selected-vehicle GPS accuracy halo
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleSeq === 0) return;
    syncVehicleTrailLayers(map, vehicles, selectedVehicleId, showTrails);
    syncAccuracyCircleLayer(map, selectedVehicle);
  }, [styleSeq, vehicles, selectedVehicleId, selectedVehicle, showTrails]);

  // Smooth animated Life360 vehicle pins
  useEffect(() => {
    if (!markerEngineRef.current) return;
    markerEngineRef.current.sync(vehicles, selectedVehicleId);
  }, [vehicles, selectedVehicleId]);

  // Designated stop pins (1-based numbering)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    stopMarkersRef.current.forEach((m) => m.remove());
    stopMarkersRef.current = [];

    orderedStops.forEach((stop, idx) => {
      if (!Number.isFinite(stop.latitude) || !Number.isFinite(stop.longitude)) return;
      const num = normalizeDisplayStopNumber(stop, idx, orderedStops);
      const el = document.createElement('div');
      el.className =
        'flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-[10px] font-bold text-white shadow-md dark:border-slate-900';
      el.textContent = String(num);
      el.title = stop.name;

      const popup = new maplibregl.Popup({ offset: 14, closeButton: false }).setText(
        `#${num} ${stop.name}`,
      );
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([stop.longitude, stop.latitude])
        .setPopup(popup)
        .addTo(map);
      stopMarkersRef.current.push(marker);
    });

    if (orderedStops.length >= 2 && !hasFittedRef.current) {
      hasFittedRef.current = true;
      const bounds = new maplibregl.LngLatBounds();
      orderedStops.forEach((s) => bounds.extend([s.longitude, s.latitude]));
      routeLine.forEach((pt) => bounds.extend(pt));
      map.fitBounds(bounds, {
        padding: { top: 68, bottom: 56, left: 56, right: 64 },
        maxZoom: 14.8,
        duration: 0,
      });
    }
  }, [orderedStops, routeLine]);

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
        new maplibregl.Marker({ element: el })
          .setLngLat([inc.longitude, inc.latitude])
          .setPopup(popup)
          .addTo(map),
      );
    });
  }, [openIncidents]);

  // Smooth pan to selected vehicle
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedVehicleId) return;
    const found = vehicles.find((v) => v.id === selectedVehicleId);
    if (found && Number.isFinite(found.latitude) && Number.isFinite(found.longitude)) {
      map.easeTo({
        center: [found.longitude, found.latitude],
        zoom: Math.max(map.getZoom(), 15.2),
        duration: 550,
      });
    }
  }, [selectedVehicleId]);

  // Active camera follow lock
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !followVehicleId) return;
    const target = vehicles.find((v) => v.id === followVehicleId);
    if (target && Number.isFinite(target.latitude) && Number.isFinite(target.longitude)) {
      map.easeTo({
        center: [target.longitude, target.latitude],
        zoom: Math.max(map.getZoom(), 15.6),
        duration: 650,
      });
    }
  }, [vehicles, followVehicleId]);

  // Fit Fleet button signal
  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitFleetSignal === 0) return;
    if (vehicles.length === 0) {
      map.flyTo({ center: [121.0295, 14.5665], zoom: 13.8, duration: 600 });
      return;
    }
    if (vehicles.length === 1) {
      map.flyTo({ center: [vehicles[0].longitude, vehicles[0].latitude], zoom: 15.6, duration: 650 });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    vehicles.forEach((v) => bounds.extend([v.longitude, v.latitude]));
    map.fitBounds(bounds, { padding: 80, maxZoom: 16, duration: 700 });
  }, [fitFleetSignal]);

  // Jump-to-incident camera focus
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    if (!Number.isFinite(focusTarget.latitude) || !Number.isFinite(focusTarget.longitude)) return;
    map.flyTo({
      center: [focusTarget.longitude, focusTarget.latitude],
      zoom: 16,
      duration: 750,
    });
  }, [focusTarget?.seq]);

  if (fallbackMode) {
    return (
      <div className="flex h-full min-h-[340px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 p-6 text-center sm:min-h-[460px] dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          {t('Makati Route 1 Corridor Preview (WebGL Unavailable)', 'Makati Route 1 Corridor (Walang WebGL)')}
        </p>
        <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
          {stops.length} {t('verified stops loaded', 'opisyal na hintuan')} · {vehicles.length} {t('live units reporting', 'aktibong yunit')}.
        </p>
      </div>
    );
  }

  return <div ref={containerRef} className="h-full min-h-[340px] w-full overflow-hidden rounded-2xl sm:min-h-[460px]" />;
}
