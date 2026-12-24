import { useEffect, useRef, useState } from 'react';
import { maplibregl } from '../core/maplibreSetup';
import type { GeoPoint, StopRecord } from '../core/types';
import { useTheme } from '../core/theme';
import { useI18n } from '../core/i18n';

const LIGHT_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const DARK_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';

interface FareMiniMapProps {
  routeCoords: GeoPoint[];
  originStop: StopRecord;
  destStop: StopRecord;
  routeColor?: string;
}

function hasWebGlSupport(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function FareMiniMap({ routeCoords, originStop, destStop, routeColor }: FareMiniMapProps) {
  const { isDark } = useTheme();
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const currentStyleRef = useRef<string>(isDark ? DARK_STYLE_URL : LIGHT_STYLE_URL);
  const [styleSeq, setStyleSeq] = useState(0);
  const [fallbackMode, setFallbackMode] = useState(() => !hasWebGlSupport());

  useEffect(() => {
    if (fallbackMode || !containerRef.current || mapRef.current) return;
    const initialStyle = isDark ? DARK_STYLE_URL : LIGHT_STYLE_URL;
    currentStyleRef.current = initialStyle;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: initialStyle,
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
      setStyleSeq((n) => n + 1);
    });
    map.on('load', collapseAttribution);
    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      map.remove();
      mapRef.current = null;
      setStyleSeq(0);
    };
  }, [fallbackMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const nextStyle = isDark ? DARK_STYLE_URL : LIGHT_STYLE_URL;
    if (currentStyleRef.current === nextStyle) return;
    currentStyleRef.current = nextStyle;
    map.setStyle(nextStyle);
  }, [isDark]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleSeq === 0 || routeCoords.length < 2) return;
    const data: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: routeCoords.map((p) => [p.longitude, p.latitude]),
      },
    };
    const casingColor = isDark ? '#0A2540' : '#FFFFFF';
    const strokeColor = routeColor || (isDark ? '#FACC15' : '#0F2D5C');
    try {
      const existing = map.getSource('fare-route') as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(data);
        if (map.getLayer('fare-route-casing')) {
          map.setPaintProperty('fare-route-casing', 'line-color', casingColor);
        }
        if (map.getLayer('fare-route-line')) {
          map.setPaintProperty('fare-route-line', 'line-color', strokeColor);
        }
      } else {
        map.addSource('fare-route', { type: 'geojson', data });
        map.addLayer({
          id: 'fare-route-casing',
          type: 'line',
          source: 'fare-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': casingColor, 'line-width': 6.5, 'line-opacity': 0.9 },
        });
        map.addLayer({
          id: 'fare-route-line',
          type: 'line',
          source: 'fare-route',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': strokeColor, 'line-width': 3.5 },
        });
      }
    } catch {
      // Safe guard during style switch transitions
    }
  }, [styleSeq, routeCoords, isDark, routeColor]);

  // Strictly pin A (Dark Blue/Yellow) at Start (originStop) and B (Yellow/Dark Blue) at Drop-off (destStop)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const makePin = (letter: 'A' | 'B', cls: string, title: string) => {
      const el = document.createElement('div');
      el.setAttribute('aria-label', `${letter}: ${title}`);
      el.className = `flex h-8 w-8 items-center justify-center rounded-full border-2 border-white text-xs font-black shadow-lg ${cls}`;
      el.textContent = letter;
      return el;
    };

    const startMarker = new maplibregl.Marker({
      element: makePin('A', 'bg-[#0A2540] text-[#FACC15]', originStop.name),
      anchor: 'center',
    })
      .setLngLat([originStop.longitude, originStop.latitude])
      .addTo(map);

    const endMarker = new maplibregl.Marker({
      element: makePin('B', 'bg-[#FACC15] text-[#0A2540]', destStop.name),
      anchor: 'center',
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
      <div className="flex h-56 w-full flex-col items-center justify-center rounded-2xl border border-[#0A2540]/12 bg-[#F4F7FC] p-4 text-center sm:h-64 dark:border-[#1E3A5F] dark:bg-[#081529]">
        <p className="text-sm font-semibold text-[#0A2540] dark:text-slate-100">
          {originStop.name} → {destStop.name}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-blue-100/75">
          {t('Mini-map preview unavailable without WebGL.', 'Hindi available ang mini-map kung walang WebGL.')}
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-56 w-full overflow-hidden rounded-2xl border border-[#0A2540]/12 bg-[#F4F7FC] sm:h-64 dark:border-[#1E3A5F] dark:bg-[#081529]">
      <div ref={containerRef} className="relative z-0 isolate h-full w-full" />
      <div className="pointer-events-none absolute top-2.5 left-2.5 z-10 flex items-center gap-2 rounded-full border border-[#0A2540]/12 bg-white/95 px-3 py-1 text-[11px] font-semibold text-[#0A2540] shadow-xs backdrop-blur-md dark:border-[#1E3A5F] dark:bg-[#0C1D36]/95 dark:text-slate-100">
        <span className="inline-flex items-center gap-1">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#0A2540] text-[10px] font-black text-[#FACC15]">
            A
          </span>
          {t('Start', 'Sakay')}
        </span>
        <span className="text-slate-400">→</span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#FACC15] text-[10px] font-black text-[#0A2540]">
            B
          </span>
          {t('Drop-off', 'Baba')}
        </span>
      </div>
    </div>
  );
}
