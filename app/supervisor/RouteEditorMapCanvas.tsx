import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, MapPinPlus, Maximize2, Spline } from 'lucide-react';
import { maplibregl } from '../core/maplibreSetup';
import { normalizeDisplayStopNumber } from '../core/liveTracking';
import {
  ROUTE1_OUTBOUND_ID,
  createGeofenceCircleFeature,
  resolveRouteStrokeColor,
} from '../core/routeVisuals';
import { useTheme } from '../core/theme';
import { useI18n } from '../core/i18n';
import type { GeoPoint, RouteRecord, StopRecord } from '../core/types';
import { cx } from './ui';

export type RouteEditorMode = 'view' | 'add_stop' | 'draw_line';

const LIGHT_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark';
const MAKATI_CENTER: [number, number] = [121.0295, 14.5665];

function hasWebGlSupport(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

interface RouteEditorMapCanvasProps {
  route: RouteRecord | null;
  stops: StopRecord[];
  linePoints: GeoPoint[];
  mode: RouteEditorMode;
  selectedStopId: string | null;
  pendingNewStop: GeoPoint | null;
  pendingRadiusMeters?: number;
  fitSignal: number;
  focusStopSignal?: number;
  onModeChange: (mode: RouteEditorMode) => void;
  onSelectStop: (stopId: string) => void;
  onMapPickNewStop: (pt: GeoPoint) => void;
  onDragStop: (stopId: string, pt: GeoPoint) => void;
  onAddLinePoint: (pt: GeoPoint) => void;
  onMoveLinePoint: (index: number, pt: GeoPoint) => void;
  onRemoveLinePoint: (index: number) => void;
  onFit: () => void;
}

export function RouteEditorMapCanvas({
  route,
  stops,
  linePoints,
  mode,
  selectedStopId,
  pendingNewStop,
  pendingRadiusMeters = 45,
  fitSignal,
  focusStopSignal = 0,
  onModeChange,
  onSelectStop,
  onMapPickNewStop,
  onDragStop,
  onAddLinePoint,
  onMoveLinePoint,
  onRemoveLinePoint,
  onFit,
}: RouteEditorMapCanvasProps) {
  const { isDark } = useTheme();
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const stopMarkersRef = useRef<maplibregl.Marker[]>([]);
  const pendingMarkerRef = useRef<maplibregl.Marker | null>(null);
  const vertexMarkersRef = useRef<maplibregl.Marker[]>([]);
  const currentStyleRef = useRef<string>(isDark ? DARK_STYLE : LIGHT_STYLE);
  const lastFittedRouteIdRef = useRef<string | null>(null);

  const modeRef = useRef(mode);
  modeRef.current = mode;
  const selectStopRef = useRef(onSelectStop);
  selectStopRef.current = onSelectStop;
  const pickNewStopRef = useRef(onMapPickNewStop);
  pickNewStopRef.current = onMapPickNewStop;
  const dragStopRef = useRef(onDragStop);
  dragStopRef.current = onDragStop;
  const addLineRef = useRef(onAddLinePoint);
  addLineRef.current = onAddLinePoint;
  const moveLineRef = useRef(onMoveLinePoint);
  moveLineRef.current = onMoveLinePoint;
  const removeLineRef = useRef(onRemoveLinePoint);
  removeLineRef.current = onRemoveLinePoint;

  const [styleSeq, setStyleSeq] = useState(0);
  const [fallbackMode, setFallbackMode] = useState(() => !hasWebGlSupport());

  const orderedStops = useMemo(
    () => [...stops].sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0)),
    [stops],
  );

  const strokeColor = useMemo(
    () => resolveRouteStrokeColor(route?.color_code, isDark, route?.id === ROUTE1_OUTBOUND_ID),
    [route?.color_code, route?.id, isDark],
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
        center: MAKATI_CENTER,
        zoom: 13.8,
        attributionControl: false,
      });
    } catch {
      setFallbackMode(true);
      return;
    }

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');

    const collapseAttrib = () => {
      requestAnimationFrame(() => {
        containerRef.current?.querySelectorAll('.maplibregl-ctrl-attrib').forEach((el) => {
          el.classList.remove('maplibregl-compact-show');
          el.removeAttribute('open');
        });
      });
    };
    collapseAttrib();

    map.on('style.load', () => {
      collapseAttrib();
      setStyleSeq((n) => n + 1);
    });
    map.on('load', collapseAttrib);

    map.on('click', (e) => {
      const pt: GeoPoint = {
        latitude: Number(e.lngLat.lat.toFixed(6)),
        longitude: Number(e.lngLat.lng.toFixed(6)),
      };
      if (modeRef.current === 'add_stop') {
        pickNewStopRef.current(pt);
      } else if (modeRef.current === 'draw_line') {
        addLineRef.current(pt);
      }
    });

    mapRef.current = map;

    return () => {
      stopMarkersRef.current.forEach((m) => m.remove());
      stopMarkersRef.current = [];
      vertexMarkersRef.current.forEach((m) => m.remove());
      vertexMarkersRef.current = [];
      pendingMarkerRef.current?.remove();
      pendingMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      setStyleSeq(0);
    };
  }, [fallbackMode]);

  // Cursor hint per editing mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = mode === 'view' ? '' : 'crosshair';
  }, [mode, styleSeq]);

  // Swap native light/dark tiles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const nextStyle = isDark ? DARK_STYLE : LIGHT_STYLE;
    if (currentStyleRef.current === nextStyle) return;
    currentStyleRef.current = nextStyle;
    map.setStyle(nextStyle);
  }, [isDark]);

  // Sync geofence circles + route polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleSeq === 0) return;

    const circleFeatures: GeoJSON.Feature<GeoJSON.Polygon>[] = orderedStops
      .filter((s) => Number.isFinite(s.latitude) && Number.isFinite(s.longitude))
      .map((s) =>
        createGeofenceCircleFeature(s, s.geofence_radius_meters || 45, {
          selected: s.id === selectedStopId ? 1 : 0,
        }),
      );
    if (pendingNewStop) {
      circleFeatures.push(
        createGeofenceCircleFeature(pendingNewStop, pendingRadiusMeters, { selected: 2 }),
      );
    }
    const geofenceGeojson: GeoJSON.FeatureCollection<GeoJSON.Polygon> = {
      type: 'FeatureCollection',
      features: circleFeatures,
    };

    const lineGeojson: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates:
          linePoints.length >= 2 ? linePoints.map((p) => [p.longitude, p.latitude]) : [],
      },
    };

    const casingColor = isDark ? '#0A2540' : '#FFFFFF';
    const circleStroke = isDark ? '#FACC15' : '#0A2540';

    try {
      const geoSource = map.getSource('editor-geofences') as maplibregl.GeoJSONSource | undefined;
      if (geoSource) {
        geoSource.setData(geofenceGeojson);
        if (map.getLayer('editor-geofences-line')) {
          map.setPaintProperty('editor-geofences-line', 'line-color', [
            'case',
            ['>=', ['get', 'selected'], 1],
            '#FACC15',
            circleStroke,
          ]);
        }
      } else {
        map.addSource('editor-geofences', { type: 'geojson', data: geofenceGeojson });
        map.addLayer({
          id: 'editor-geofences-fill',
          type: 'fill',
          source: 'editor-geofences',
          paint: {
            'fill-color': ['case', ['>=', ['get', 'selected'], 1], '#FACC15', circleStroke],
            'fill-opacity': ['case', ['>=', ['get', 'selected'], 1], 0.22, 0.1],
          },
        });
        map.addLayer({
          id: 'editor-geofences-line',
          type: 'line',
          source: 'editor-geofences',
          paint: {
            'line-color': ['case', ['>=', ['get', 'selected'], 1], '#FACC15', circleStroke],
            'line-width': ['case', ['>=', ['get', 'selected'], 1], 2.2, 1.4],
            'line-dasharray': [2, 2],
            'line-opacity': 0.85,
          },
        });
      }

      const lineSource = map.getSource('editor-route-line') as maplibregl.GeoJSONSource | undefined;
      if (lineSource) {
        lineSource.setData(lineGeojson);
        if (map.getLayer('editor-route-casing')) {
          map.setPaintProperty('editor-route-casing', 'line-color', casingColor);
        }
        if (map.getLayer('editor-route-stroke')) {
          map.setPaintProperty('editor-route-stroke', 'line-color', strokeColor);
        }
      } else {
        map.addSource('editor-route-line', { type: 'geojson', data: lineGeojson });
        map.addLayer({
          id: 'editor-route-casing',
          type: 'line',
          source: 'editor-route-line',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': casingColor, 'line-width': 8.5, 'line-opacity': 0.94 },
        });
        map.addLayer({
          id: 'editor-route-stroke',
          type: 'line',
          source: 'editor-route-line',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': strokeColor, 'line-width': 4.8, 'line-opacity': 0.98 },
        });
      }
    } catch {
      // Safe guard during style swaps
    }
  }, [styleSeq, orderedStops, linePoints, selectedStopId, pendingNewStop, pendingRadiusMeters, strokeColor, isDark]);

  // Numbered stop pins (1..N) — zero transform/scale on root marker element
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    stopMarkersRef.current.forEach((m) => m.remove());
    stopMarkersRef.current = [];

    orderedStops.forEach((stop, idx) => {
      if (!Number.isFinite(stop.latitude) || !Number.isFinite(stop.longitude)) return;
      const num = normalizeDisplayStopNumber(stop, idx, orderedStops);
      const isSelected = stop.id === selectedStopId;
      const draggable = isSelected && mode === 'view';

      const root = document.createElement('div');
      root.className = 'flex h-9 w-9 cursor-pointer items-center justify-center';
      root.title = `#${num} ${stop.name}`;

      const badge = document.createElement('span');
      badge.className = cx(
        'flex h-7 w-7 items-center justify-center rounded-full border-2 text-[11px] font-black shadow-md transition-colors',
        isSelected
          ? 'border-[#0A2540] bg-[#FACC15] text-[#0A2540] ring-4 ring-[#FACC15]/40'
          : 'border-white bg-[#0A2540] text-white dark:border-[#0C1D36] dark:bg-[#103466] dark:text-[#FACC15]',
      );
      badge.textContent = String(num);
      root.appendChild(badge);

      let dragged = false;
      root.addEventListener('click', (ev) => {
        if (dragged) {
          dragged = false;
          return;
        }
        if (modeRef.current === 'draw_line') return;
        ev.stopPropagation();
        selectStopRef.current(stop.id);
      });

      const marker = new maplibregl.Marker({ element: root, anchor: 'center', draggable })
        .setLngLat([stop.longitude, stop.latitude])
        .addTo(map);

      if (draggable) {
        marker.on('dragstart', () => {
          dragged = true;
        });
        marker.on('dragend', () => {
          const pos = marker.getLngLat();
          dragStopRef.current(stop.id, {
            latitude: Number(pos.lat.toFixed(6)),
            longitude: Number(pos.lng.toFixed(6)),
          });
          window.setTimeout(() => {
            dragged = false;
          }, 0);
        });
      }

      stopMarkersRef.current.push(marker);
    });
  }, [orderedStops, selectedStopId, mode]);

  // Pending new-stop marker
  useEffect(() => {
    const map = mapRef.current;
    pendingMarkerRef.current?.remove();
    pendingMarkerRef.current = null;
    if (!map || !pendingNewStop) return;

    const root = document.createElement('div');
    root.className = 'flex h-9 w-9 cursor-grab items-center justify-center';
    root.title = t('New stop (drag to adjust)', 'Bagong hintuan (i-drag para ayusin)');

    const badge = document.createElement('span');
    badge.className =
      'flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#0A2540] bg-[#FACC15] text-sm font-black text-[#0A2540] shadow-lg ring-4 ring-[#FACC15]/40';
    badge.textContent = '+';
    root.appendChild(badge);

    const marker = new maplibregl.Marker({ element: root, anchor: 'center', draggable: true })
      .setLngLat([pendingNewStop.longitude, pendingNewStop.latitude])
      .addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLngLat();
      pickNewStopRef.current({
        latitude: Number(pos.lat.toFixed(6)),
        longitude: Number(pos.lng.toFixed(6)),
      });
    });

    pendingMarkerRef.current = marker;
  }, [pendingNewStop, t]);

  // Editable vertex pins in draw_line mode — zero transform/scale on root marker element
  useEffect(() => {
    const map = mapRef.current;
    vertexMarkersRef.current.forEach((m) => m.remove());
    vertexMarkersRef.current = [];
    if (!map || mode !== 'draw_line') return;

    linePoints.forEach((pt, idx) => {
      const isStart = idx === 0;
      const isEnd = idx === linePoints.length - 1 && linePoints.length > 1;

      const root = document.createElement('div');
      root.className = 'flex h-6 w-6 cursor-grab items-center justify-center';
      root.title = isStart
        ? t('Start point · drag or tap to remove', 'Simula · i-drag o pindutin')
        : isEnd
          ? t('End point · drag or tap to remove', 'Dulo · i-drag o pindutin')
          : t(`Point ${idx + 1} · drag or tap to remove`, `Punto ${idx + 1} · i-drag o pindutin`);

      const dot = document.createElement('span');
      dot.className = cx(
        'block h-3.5 w-3.5 rounded-full border-2 shadow-sm',
        isStart
          ? 'border-white bg-emerald-600'
          : isEnd
            ? 'border-[#0A2540] bg-[#FACC15]'
            : 'border-[#0A2540] bg-white dark:border-[#FACC15] dark:bg-[#0A2540]',
      );
      root.appendChild(dot);

      let dragged = false;
      const marker = new maplibregl.Marker({ element: root, anchor: 'center', draggable: true })
        .setLngLat([pt.longitude, pt.latitude])
        .addTo(map);

      marker.on('dragstart', () => {
        dragged = true;
      });
      marker.on('dragend', () => {
        const pos = marker.getLngLat();
        moveLineRef.current(idx, {
          latitude: Number(pos.lat.toFixed(6)),
          longitude: Number(pos.lng.toFixed(6)),
        });
        window.setTimeout(() => {
          dragged = false;
        }, 0);
      });

      root.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (dragged) {
          dragged = false;
          return;
        }
        removeLineRef.current(idx);
      });

      vertexMarkersRef.current.push(marker);
    });
  }, [mode, linePoints, t]);

  // Fit bounds when route changes or user clicks Fit
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !route) return;
    if (lastFittedRouteIdRef.current === route.id && fitSignal === 0) return;
    lastFittedRouteIdRef.current = route.id;

    const bounds = new maplibregl.LngLatBounds();
    let count = 0;
    orderedStops.forEach((s) => {
      if (Number.isFinite(s.latitude) && Number.isFinite(s.longitude)) {
        bounds.extend([s.longitude, s.latitude]);
        count += 1;
      }
    });
    linePoints.forEach((p) => {
      if (Number.isFinite(p.latitude) && Number.isFinite(p.longitude)) {
        bounds.extend([p.longitude, p.latitude]);
        count += 1;
      }
    });

    if (count >= 2) {
      map.fitBounds(bounds, {
        padding: { top: 76, bottom: 56, left: 52, right: 56 },
        maxZoom: 15.2,
        duration: fitSignal === 0 ? 0 : 450,
      });
    } else if (count === 1) {
      const only = orderedStops[0] ?? linePoints[0];
      map.flyTo({ center: [only.longitude, only.latitude], zoom: 15.2, duration: 400 });
    } else {
      map.flyTo({ center: MAKATI_CENTER, zoom: 13.6, duration: 350 });
    }
  }, [route?.id, fitSignal]);

  // Focus selected stop when chosen from the inspector list
  useEffect(() => {
    const map = mapRef.current;
    if (focusStopSignal <= 0 || !selectedStopId || !map) return;
    const stop = orderedStops.find((s) => s.id === selectedStopId);
    if (!stop || !Number.isFinite(stop.latitude) || !Number.isFinite(stop.longitude)) return;
    map.flyTo({
      center: [stop.longitude, stop.latitude],
      zoom: Math.max(map.getZoom(), 15.8),
      duration: 450,
    });
  }, [focusStopSignal]);

  const modes: Array<{ id: RouteEditorMode; label: string; icon: typeof Eye }> = [
    { id: 'view', label: t('View', 'Tingnan'), icon: Eye },
    { id: 'add_stop', label: t('Add Stop', 'Bagong Stop'), icon: MapPinPlus },
    { id: 'draw_line', label: t('Draw Line', 'Guhit Ruta'), icon: Spline },
  ];

  const hintText =
    mode === 'add_stop'
      ? t('Tap the map to place a stop.', 'Pindutin ang mapa para maglagay ng stop.')
      : mode === 'draw_line'
        ? t('Tap map to add points · Drag to adjust · Tap dot to remove.', 'Pindutin para magdagdag · I-drag para ayusin · Pindutin ang tuldok para alisin.')
        : selectedStopId
          ? t('Drag the yellow stop pin to move it.', 'I-drag ang dilaw na pin para ilipat.')
          : null;

  return (
    <div className="relative h-[54dvh] min-h-[360px] w-full overflow-hidden rounded-2xl border border-[#0A2540]/12 bg-white shadow-sm lg:h-[620px] dark:border-[#1E3A5F] dark:bg-[#0C1D36]">
      {fallbackMode ? (
        <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
          <p className="text-sm font-bold text-[#0A2540] dark:text-slate-100">
            {t('Map preview unavailable (WebGL off)', 'Walang WebGL map preview')}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-blue-200/70">
            {t('Use the side forms to edit stops, numbers, or paste route coordinates.', 'Gamitin ang form sa gilid para mag-edit ng stops o coordinates.')}
          </p>
        </div>
      ) : (
        <div ref={containerRef} className="relative z-0 isolate h-full w-full" />
      )}

      {/* Top-left floating mode toolbar */}
      <div className="pointer-events-none absolute top-3 left-3 right-14 z-10 flex flex-wrap items-center gap-1.5 sm:gap-2">
        <div
          role="group"
          aria-label={t('Map edit mode', 'Mode ng mapa')}
          className="apple-glass pointer-events-auto inline-flex items-center gap-0.5 rounded-xl border border-[#0A2540]/12 p-1 shadow-sm dark:border-[#1E3A5F]"
        >
          {modes.map(({ id, label, icon: Icon }) => {
            const active = mode === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => onModeChange(id)}
                className={cx(
                  'apple-press inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-bold sm:px-3 sm:text-xs',
                  active
                    ? 'bg-[#0A2540] text-white shadow-xs dark:bg-[#FACC15] dark:text-[#0A2540]'
                    : 'text-[#0A2540]/80 hover:bg-[#EBF2FF] dark:text-blue-100/80 dark:hover:bg-[#102647]',
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onFit}
          aria-label={t('Fit route', 'Ipakita buong ruta')}
          className="apple-glass apple-press pointer-events-auto inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#0A2540]/12 px-3 text-[11px] font-semibold text-[#0A2540] shadow-sm hover:bg-[#EBF2FF] dark:border-[#1E3A5F] dark:text-slate-100 dark:hover:bg-[#102647]"
        >
          <Maximize2 className="h-3.5 w-3.5 text-[#0A2540] dark:text-[#FACC15]" aria-hidden="true" />
          <span>{t('Fit', 'Lahat')}</span>
        </button>
      </div>

      {hintText && (
        <div className="apple-glass pointer-events-none absolute bottom-3 left-3 right-3 z-10 mx-auto max-w-md rounded-xl border border-[#0A2540]/12 px-3 py-2 text-center text-[11px] font-semibold text-[#0A2540] shadow-md sm:left-3 sm:right-auto sm:text-left dark:border-[#1E3A5F] dark:text-[#FACC15]">
          {hintText}
        </div>
      )}
    </div>
  );
}
