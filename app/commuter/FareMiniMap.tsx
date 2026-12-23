import { useEffect, useRef, useState } from 'react';
import { maplibregl } from '../core/maplibreSetup';
import type { GeoPoint, StopRecord } from '../core/types';
import { useTheme } from '../core/theme';
import { useI18n } from '../core/i18n';

const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

interface FareMiniMapProps {
  routeCoords: GeoPoint[];
  originStop: StopRecord;
  destStop: StopRecord;
}

function hasWebGlSupport(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function FareMiniMap({ routeCoords, originStop, destStop }: FareMiniMapProps) {
  const { isDark } = useTheme();
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [fallbackMode, setFallbackMode] = useState(() => !hasWebGlSupport());

  useEffect(() => {
    if (fallbackMode || !containerRef.current || mapRef.current) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: MAP_STYLE_URL,
        center: [originStop.longitude, originStop.latitude],
        zoom: 13.5,
        attributionControl: false,
      });
    } catch {
      setFallbackMode(true);
      return;
    }
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');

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
      setLoaded(true);
    });
    map.on('load', () => {
      collapseAttribution();
      setLoaded(true);
    });
    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      map.remove();
      mapRef.current = null;
      setLoaded(false);
    };
  }, [fallbackMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.filter = isDark
      ? 'invert(0.92) hue-rotate(180deg) brightness(0.93) contrast(0.95) saturate(0.88)'
      : 'none';
  }, [isDark, loaded]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || routeCoords.length < 2) return;
    const data: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: routeCoords.map((p) => [p.longitude, p.latitude]),
      },
    };
    const existing = map.getSource('fare-route') as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(data);
    } else {
      map.addSource('fare-route', { type: 'geojson', data });
      map.addLayer({
        id: 'fare-route-casing',
        type: 'line',
        source: 'fare-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': 0.85 },
      });
      map.addLayer({
        id: 'fare-route-line',
        type: 'line',
        source: 'fare-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#0066CC', 'line-width': 3.5 },
      });
    }
  }, [loaded, routeCoords]);

  // Strictly pin A (green) at Start (originStop) and B (blue) at Drop-off (destStop) — NEVER inverted!
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const makePin = (letter: 'A' | 'B', bgClass: string, title: string) => {
      const el = document.createElement('div');
      el.setAttribute('aria-label', `${letter}: ${title}`);
      el.className = `flex h-8 w-8 items-center justify-center rounded-full border-2 border-white text-xs font-extrabold text-white shadow-lg ${bgClass}`;
      el.textContent = letter;
      return el;
    };

    const startMarker = new maplibregl.Marker({
      element: makePin('A', 'bg-emerald-600', originStop.name),
    })
      .setLngLat([originStop.longitude, originStop.latitude])
      .addTo(map);

    const endMarker = new maplibregl.Marker({
      element: makePin('B', 'bg-blue-600', destStop.name),
    })
      .setLngLat([destStop.longitude, destStop.latitude])
      .addTo(map);

    markersRef.current = [startMarker, endMarker];

    const bounds = new maplibregl.LngLatBounds();
    bounds.extend([originStop.longitude, originStop.latitude]);
    bounds.extend([destStop.longitude, destStop.latitude]);
    map.fitBounds(bounds, { padding: 48, maxZoom: 15.5, duration: 500 });
  }, [originStop, destStop]);

  if (fallbackMode) {
    return (
      <div className="flex h-56 w-full flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 p-4 text-center sm:h-64 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          {originStop.name} → {destStop.name}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {t('Mini-map preview unavailable without WebGL.', 'Hindi available ang mini-map kung walang WebGL.')}
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-56 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 sm:h-64 dark:border-slate-800 dark:bg-slate-900">
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex items-center gap-2 rounded-full border border-slate-200/90 bg-white/90 px-3 py-1 text-[11px] font-semibold text-slate-800 shadow-xs backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-100">
        <span className="inline-flex items-center gap-1">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
            A
          </span>
          {t('Start', 'Sakay')}
        </span>
        <span className="text-slate-400">→</span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
            B
          </span>
          {t('Drop-off', 'Baba')}
        </span>
      </div>
    </div>
  );
}
