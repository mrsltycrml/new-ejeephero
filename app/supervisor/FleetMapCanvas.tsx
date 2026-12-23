import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { OPERATOR_SPEED_CAP_KPH, SPEED_WARN_KPH } from '../core/transitMath';
import { useTheme } from '../core/theme';
import { useI18n } from '../core/i18n';
import type { LiveVehicle, RouteRecord, StopRecord } from '../core/types';
import { normalizeRouteCoordinates, QA_BODY_NUMBER } from './supervisorConstants';
import { cx } from './ui';

interface FleetMapCanvasProps {
  routes: RouteRecord[];
  stops: StopRecord[];
  vehicles: LiveVehicle[];
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicle: LiveVehicle) => void;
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
  if (s > SPEED_WARN_KPH) return 'warn';
  return 'safe';
}

export function FleetMapCanvas({
  routes,
  stops,
  vehicles,
  selectedVehicleId,
  onSelectVehicle,
}: FleetMapCanvasProps) {
  const { isDark } = useTheme();
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const stopMarkersRef = useRef<maplibregl.Marker[]>([]);
  const vehicleMarkersRef = useRef<maplibregl.Marker[]>([]);
  const selectRef = useRef(onSelectVehicle);
  selectRef.current = onSelectVehicle;

  const [mapReady, setMapReady] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(() => !hasWebGlSupport());

  const routeLine = useMemo(
    () => normalizeRouteCoordinates((routes[0] as { coordinates?: unknown } | undefined)?.coordinates),
    [routes],
  );

  // Initialize or recreate MapLibre when theme switches.
  useEffect(() => {
    if (fallbackMode || !containerRef.current) return;
    let cancelled = false;
    setMapReady(false);

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: isDark ? DARK_STYLE : LIGHT_STYLE,
        center: [121.0295, 14.5665],
        zoom: 13.8,
        attributionControl: { compact: true },
      });
    } catch {
      setFallbackMode(true);
      return;
    }

    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    map.once('load', () => {
      if (cancelled) return;
      setMapReady(true);
    });
    map.on('error', () => {
      // Suppress noisy style tile errors in offline/headless previews without crashing.
    });

    return () => {
      cancelled = true;
      stopMarkersRef.current.forEach(m => m.remove());
      stopMarkersRef.current = [];
      vehicleMarkersRef.current.forEach(m => m.remove());
      vehicleMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [isDark, fallbackMode]);

  // Draw Makati Route 1 polyline once map is ready.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const sourceId = 'supervisor-route1';
    const geojson = {
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'LineString' as const, coordinates: routeLine },
    };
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
  }, [mapReady, routeLine, isDark]);

  // Render designated stop pins.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    stopMarkersRef.current.forEach(m => m.remove());
    stopMarkersRef.current = [];

    stops.forEach((stop, idx) => {
      if (!Number.isFinite(stop.latitude) || !Number.isFinite(stop.longitude)) return;
      const el = document.createElement('div');
      el.className = 'flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-[10px] font-bold text-white shadow-md dark:border-slate-900';
      el.textContent = String(idx + 1);
      el.title = stop.name;

      const popup = new maplibregl.Popup({ offset: 14, closeButton: false }).setText(
        `#${idx + 1} ${stop.name}`,
      );
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([stop.longitude, stop.latitude])
        .setPopup(popup)
        .addTo(map);
      stopMarkersRef.current.push(marker);
    });
  }, [mapReady, stops]);

  // Render color-coded live vehicle markers.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    vehicleMarkersRef.current.forEach(m => m.remove());
    vehicleMarkersRef.current = [];

    vehicles.forEach(v => {
      if (!Number.isFinite(v.latitude) || !Number.isFinite(v.longitude)) return;
      const speed = typeof v.speed === 'number' && Number.isFinite(v.speed) ? v.speed : 0;
      const bucket = speedBucket(speed);
      const selected = v.id === selectedVehicleId;
      const isQa = v.body_number?.toUpperCase() === QA_BODY_NUMBER;

      const el = document.createElement('button');
      el.type = 'button';
      el.setAttribute('aria-label', `${v.body_number} ${Math.round(speed)} km/h`);
      const bg = bucket === 'over' ? 'bg-red-600' : bucket === 'warn' ? 'bg-amber-500 text-slate-950' : 'bg-emerald-600';
      el.className = cx(
        'relative flex items-center gap-1 rounded-full border-2 px-2.5 py-1 text-[11px] font-bold text-white shadow-lg transition-transform hover:scale-105',
        bg,
        selected ? 'border-white ring-2 ring-[#0066CC] scale-105' : 'border-white/90 dark:border-slate-900',
      );

      if (bucket === 'over') {
        const pulse = document.createElement('span');
        pulse.className = 'pointer-events-none absolute -inset-1.5 animate-ping rounded-full bg-red-500/60';
        el.appendChild(pulse);
      }

      const labelSpan = document.createElement('span');
      labelSpan.className = 'relative z-10 whitespace-nowrap tabular-nums';
      labelSpan.textContent = `${isQa ? '[TEST] ' : ''}${v.body_number} · ${Math.round(speed)} km/h`;
      el.appendChild(labelSpan);

      el.addEventListener('click', ev => {
        ev.stopPropagation();
        selectRef.current(v);
      });

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([v.longitude, v.latitude])
        .addTo(map);
      vehicleMarkersRef.current.push(marker);
    });
  }, [mapReady, vehicles, selectedVehicleId]);

  // Smoothly pan to selected vehicle.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !selectedVehicleId) return;
    const found = vehicles.find(v => v.id === selectedVehicleId);
    if (found && Number.isFinite(found.latitude) && Number.isFinite(found.longitude)) {
      map.easeTo({ center: [found.longitude, found.latitude], zoom: Math.max(map.getZoom(), 14.5), duration: 500 });
    }
  }, [selectedVehicleId, mapReady, vehicles]);

  if (fallbackMode) {
    return (
      <div className="flex h-full min-h-[460px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 p-6 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          {t('Makati Route 1 Corridor Preview (WebGL Unavailable)', 'Makati Route 1 Corridor (Walang WebGL)')}
        </p>
        <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
          {stops.length} {t('verified stops loaded', 'opisyal na hintuan')} · {vehicles.length} {t('live units reporting', 'aktibong yunit')}.
        </p>
      </div>
    );
  }

  return <div ref={containerRef} className="h-full min-h-[460px] w-full rounded-2xl overflow-hidden" />;
}
