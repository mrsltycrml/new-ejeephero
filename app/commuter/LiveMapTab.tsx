import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { LocateFixed } from 'lucide-react';
import type { ActiveRideLink, GeoPoint, GpsFix, LiveVehicle, StopRecord } from '../core/types';
import { useTheme } from '../core/theme';
import { useI18n } from '../core/i18n';
import { computeVehicleEtaMinutes, haversineMeters } from '../core/transitMath';
import { ROUTE1_FALLBACK_STOPS, formatMeters } from './commuterHelpers';
import { createStopMarkerEl, createUserDotEl, createVehicleMarkerEl } from './mapMarkerDom';
import { LiveMapSheet } from './LiveMapSheet';

const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const MAKATI_CENTER: [number, number] = [121.0298, 14.5665];

interface LiveMapTabProps {
  routeCoords: GeoPoint[];
  stops: StopRecord[];
  vehicles: LiveVehicle[];
  gps: GpsFix | null;
  gpsPermission: 'prompt' | 'granted' | 'denied' | 'unsupported';
  loadingCatalog: boolean;
  focusStop: StopRecord | null;
  focusSeq: number;
  activeRide: ActiveRideLink | null;
  onSelectRide: (ride: ActiveRideLink) => void;
  onOpenRidePicker: () => void;
  onOpenGuidelines: () => void;
}

export function LiveMapTab({
  routeCoords,
  stops,
  vehicles,
  gps,
  gpsPermission,
  loadingCatalog,
  focusStop,
  focusSeq,
  activeRide,
  onSelectRide,
  onOpenRidePicker,
  onOpenGuidelines,
}: LiveMapTabProps) {
  const { isDark } = useTheme();
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const stopMarkersRef = useRef<maplibregl.Marker[]>([]);
  const vehicleMarkersRef = useRef<maplibregl.Marker[]>([]);
  const userMarkerRef = useRef<maplibregl.Marker | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(true);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);

  const displayStops = stops.length ? stops : ROUTE1_FALLBACK_STOPS;
  const nearestStop = useMemo(() => {
    if (!gps) return displayStops[0];
    return [...displayStops].sort((a, b) => haversineMeters(gps, a) - haversineMeters(gps, b))[0];
  }, [displayStops, gps]);

  const activeStop = useMemo(() => {
    if (selectedStopId) {
      const found = displayStops.find((s) => s.id === selectedStopId);
      if (found) return found;
    }
    return nearestStop;
  }, [displayStops, nearestStop, selectedStopId]);

  const nextUnitEta = useMemo(() => {
    if (!vehicles.length || !activeStop) return null;
    const ranked = vehicles
      .map((v) => ({ vehicle: v, etaMinutes: computeVehicleEtaMinutes(v, activeStop, routeCoords) }))
      .sort((a, b) => (a.etaMinutes ?? 999) - (b.etaMinutes ?? 999));
    return ranked[0] ?? null;
  }, [vehicles, activeStop, routeCoords]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE_URL,
      center: MAKATI_CENTER,
      zoom: 13.8,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.on('load', () => setMapReady(true));
    mapRef.current = map;

    return () => {
      stopMarkersRef.current.forEach((m) => m.remove());
      vehicleMarkersRef.current.forEach((m) => m.remove());
      userMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.filter = isDark
      ? 'invert(0.92) hue-rotate(180deg) brightness(0.93) contrast(0.95) saturate(0.88)'
      : 'none';
  }, [isDark, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || routeCoords.length < 2) return;
    const geojson: GeoJSON.Feature<GeoJSON.LineString> = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: routeCoords.map((p) => [p.longitude, p.latitude]),
      },
    };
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
        paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.85 },
      });
      map.addLayer({
        id: 'route1-stroke',
        type: 'line',
        source: 'route1-line',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#0066CC', 'line-width': 4.5, 'line-opacity': 0.95 },
      });
    }
  }, [mapReady, routeCoords]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    stopMarkersRef.current.forEach((m) => m.remove());
    stopMarkersRef.current = [];
    const ordered = [...displayStops].sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0));
    ordered.forEach((stop, idx) => {
      const num = stop.sequence_order > 0 ? stop.sequence_order : idx + 1;
      const el = createStopMarkerEl(stop, num, activeStop?.id === stop.id, () => {
        setSelectedStopId(stop.id);
        setSheetExpanded(true);
        map.flyTo({ center: [stop.longitude, stop.latitude], zoom: Math.max(map.getZoom(), 15.5), duration: 600 });
      });
      stopMarkersRef.current.push(
        new maplibregl.Marker({ element: el }).setLngLat([stop.longitude, stop.latitude]).addTo(map),
      );
    });
  }, [displayStops, activeStop?.id]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    vehicleMarkersRef.current.forEach((m) => m.remove());
    vehicleMarkersRef.current = [];
    vehicles.forEach((v) => {
      const el = createVehicleMarkerEl(v, () => {
        onSelectRide({
          vehicleId: v.id,
          bodyNumber: v.body_number,
          plateNumber: v.plate_number,
          autoDetected: false,
          linkedAt: new Date().toISOString(),
        });
      });
      vehicleMarkersRef.current.push(
        new maplibregl.Marker({ element: el }).setLngLat([v.longitude, v.latitude]).addTo(map),
      );
    });
  }, [vehicles, onSelectRide]);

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
    setSheetExpanded(true);
    mapRef.current.flyTo({ center: [focusStop.longitude, focusStop.latitude], zoom: 16.4, duration: 850 });
  }, [focusStop, focusSeq]);

  const walkDistanceLabel = gps && activeStop ? formatMeters(haversineMeters(gps, activeStop)) : null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-100 dark:bg-slate-900">
      <div ref={containerRef} className="h-full w-full" />

      <div className="pointer-events-none absolute top-3 left-3 right-14 z-10 flex flex-wrap items-center gap-2">
        {(!mapReady || loadingCatalog) && (
          <div className="pointer-events-auto rounded-full border border-slate-200/90 bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-200">
            {t('Loading Makati Route 1…', 'Nilo-load ang Makati Route 1…')}
          </div>
        )}
        <button
          type="button"
          onClick={() =>
            mapRef.current?.flyTo({
              center: gps ? [gps.longitude, gps.latitude] : MAKATI_CENTER,
              zoom: gps ? 15.5 : 13.8,
              duration: 650,
            })
          }
          aria-label={t('Center map on my GPS location', 'Itutok ang mapa sa lokasyon ko')}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/92 px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm backdrop-blur-md transition active:scale-[0.97] hover:bg-white dark:border-slate-700 dark:bg-slate-900/92 dark:text-slate-100"
        >
          <LocateFixed className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span>{gps ? t('My GPS', 'GPS Ko') : gpsPermission === 'denied' ? t('GPS Off', 'Walang GPS') : 'Route 1'}</span>
        </button>
      </div>

      <LiveMapSheet
        expanded={sheetExpanded}
        onToggle={() => setSheetExpanded((p) => !p)}
        hasGps={Boolean(gps)}
        activeStop={activeStop}
        walkDistanceLabel={walkDistanceLabel}
        nextUnitEta={nextUnitEta}
        activeRide={activeRide}
        onOpenGuidelines={onOpenGuidelines}
        onOpenRidePicker={onOpenRidePicker}
      />
    </div>
  );
}
