import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type * as MapLibre from 'maplibre-gl';
import type { Feature, LineString } from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import { validPoint, type Point } from '../services/locationQuality';
import { ESAKAY_OPERATIONS, speedPinColor, speedSeverity } from '../services/life360Telemetry';
import type { MapcnPassengerMapProps } from './MapcnPassengerMap.tsx';

// Map initialization adapted from https://www.mapcn.dev/r/map.json.
// Copyright (c) 2025 Anmoldeep Singh. MIT; see mapcn.LICENSE.
type MapLibrary = typeof MapLibre;
let maplibrePromise: Promise<MapLibrary> | null = null;

function loadMapLibre() {
  maplibrePromise ??= import('maplibre-gl').then(lib => {
    if (!lib.getWorkerUrl()) {
      lib.setWorkerUrl(`https://unpkg.com/maplibre-gl@${lib.getVersion()}/dist/maplibre-gl-worker.mjs`);
    }
    return lib;
  }).catch(error => {
    maplibrePromise = null;
    throw error;
  });
  return maplibrePromise;
}

const coordinates = (p: Point): [number, number] => [p.longitude, p.latitude];
const streetStyle = 'https://tiles.openfreemap.org/styles/liberty';
const sourceId = 'esakay-journey';

function hashLine(line: readonly Point[]): string {
  let h = line.length | 0;
  for (let i = 0; i < line.length; i++) {
    const p = line[i];
    h = (Math.imul(h, 31) + Math.round(p.latitude * 1e5)) | 0;
    h = (Math.imul(h, 31) + Math.round(p.longitude * 1e5)) | 0;
  }
  return `${line.length}:${h}`;
}

export default function MapcnPassengerMap({ data, controls, onFailure, onSelect, onPickCurb }: MapcnPassengerMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<{ map: MapLibre.Map; lib: MapLibrary } | null>(null);
  const select = useRef(onSelect);
  select.current = onSelect;
  const pickCurbRef = useRef(onPickCurb);
  pickCurbRef.current = onPickCurb;
  const geoKeyRef = useRef<string | null>(null);
  const terminalKeyRef = useRef<string | null>(null);
  const terminalMarkersRef = useRef<MapLibre.Marker[]>([]);
  const vehicleKeyRef = useRef<string | null>(null);
  const vehicleMarkersRef = useRef<MapLibre.Marker[]>([]);
  const vehicleFocus = useRef<{ key: string | null; pending: boolean }>({ key: null, pending: false });
  const { canMove = false, labels, zoomIn = 'Zoom in', zoomOut = 'Zoom out' } = data;
  const label = useCallback((english: string) => labels?.[english] || english, [labels]);

  useEffect(() => {
    let cancelled = false;
    let map: MapLibre.Map | undefined;
    const fail = () => { if (!cancelled) onFailure(); };
    const timeout = setTimeout(fail, 15000);
    void loadMapLibre().then(lib => {
      if (cancelled || !containerRef.current) return;
      const instance = new lib.Map({
        container: containerRef.current,
        style: streetStyle,
        center: [121.035, 14.575],
        zoom: 13, maxZoom: 19,
        attributionControl: { compact: true },
        dragPan: false, scrollZoom: false, touchZoomRotate: false,
        doubleClickZoom: false, boxZoom: false, touchPitch: false,
        dragRotate: false, pitchWithRotate: false,
      });
      map = instance;
      instance.touchZoomRotate.disableRotation();
      instance.addControl(new lib.NavigationControl({ showCompass: false }), 'bottom-left');
      instance.once('load', () => {
        if (cancelled) return;
        clearTimeout(timeout);
        setView({ map: instance, lib });
      });
      instance.getCanvas().addEventListener('webglcontextlost', fail, { once: true });
    }).catch(fail);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      map?.remove();
    };
  }, [onFailure]);

  useEffect(() => {
    if (!view) return;
    const { map } = view;
    if (!canMove && map.dragPan.isEnabled()) map.stop();
    for (const handler of [map.dragPan, map.scrollZoom, map.touchZoomRotate, map.doubleClickZoom, map.boxZoom]) {
      if (canMove) handler.enable();
      else handler.disable();
    }
  }, [view, canMove]);

  useEffect(() => {
    if (!view) return;
    for (const [selector, label] of [['.maplibregl-ctrl-zoom-in', zoomIn], ['.maplibregl-ctrl-zoom-out', zoomOut]]) {
      const button = view.map.getContainer().querySelector<HTMLButtonElement>(selector);
      if (button) {
        button.title = label;
        button.setAttribute('aria-label', label);
      }
    }
  }, [view, zoomIn, zoomOut]);

  const hasPickCurb = Boolean(onPickCurb);
  useEffect(() => {
    if (!view || !hasPickCurb) return;
    const pick = (event: MapLibre.MapMouseEvent) => {
      const point = { latitude: event.lngLat.lat, longitude: event.lngLat.lng };
      if (validPoint(point)) pickCurbRef.current?.(point);
    };
    view.map.on('click', pick);
    return () => { view.map.off('click', pick); };
  }, [view, hasPickCurb]);

  useEffect(() => {
    geoKeyRef.current = null;
    terminalKeyRef.current = null;
    vehicleKeyRef.current = null;
    return () => {
      terminalMarkersRef.current.forEach(m => m.remove());
      terminalMarkersRef.current = [];
      vehicleMarkersRef.current.forEach(m => m.remove());
      vehicleMarkersRef.current = [];
    };
  }, [view]);

  useImperativeHandle(controls, () => {
    const centerOn = (latitude: number, longitude: number, zoom = 16) => {
      if (!view || !validPoint({ latitude, longitude }) || !Number.isFinite(zoom)) return;
      view.map.easeTo({ center: [longitude, latitude], zoom: Math.min(19, Math.max(3, zoom)) });
    };
    return { centerOn, fitPoints: points => {
      if (!view || !points.length || !points.every(validPoint)) return;
      const bounds = new view.lib.LngLatBounds();
      points.forEach(p => bounds.extend(coordinates(p)));
      view.map.fitBounds(bounds, { padding: 35, maxZoom: 16, duration: 450 });
    }, animateToRegion: region => centerOn(region.latitude, region.longitude, region.latitudeDelta && region.latitudeDelta < 0.01 ? 17 : 16) };
  }, [view]);

  const { routes, terminals, destinationPlace, walkingRoutes, rideCoordinates, vehicleTrail = [], fitPoints, cameraKey, vehicles, userLocation, selectedVehicleId, vehicleSelectionKey, vehicleFocusRequestId } = data;
  useEffect(() => {
    if (!view) return;
    const nextGeoKey = [
      routes.map(r => `${r.color_code}|${r.isSelected ? 1 : 0}|${r.referenceDirection ?? ''}|${hashLine(r.coordinates)}`).join(';'),
      hashLine(rideCoordinates),
      hashLine(vehicleTrail),
      walkingRoutes.map(w => hashLine(w.coordinates)).join(';'),
    ].join('#');
    if (geoKeyRef.current === nextGeoKey) return;
    geoKeyRef.current = nextGeoKey;
    const { map } = view;
    const lines: Feature<LineString>[] = [];
    const addLine = (line: Point[], kind: 'route' | 'ride' | 'walk' | 'trail', color: string, selected = false, width = selected ? 7 : 5) => {
      if (line.length > 1) lines.push({
        type: 'Feature', geometry: { type: 'LineString', coordinates: line.map(coordinates) },
        properties: { kind, color, width, directed: kind === 'ride' || (selected && rideCoordinates.length < 2) },
      });
    };
    for (const route of routes) {
      addLine(route.coordinates, 'route', /^#[0-9a-f]{6}$/i.test(route.color_code) ? route.color_code : '#164BB6', route.isSelected,
        route.referenceDirection === 'outbound' ? 6 : route.referenceDirection === 'inbound' ? 4 : undefined);
    }
    addLine(rideCoordinates, 'ride', '#067652');
    if (vehicleTrail.length > 1) addLine(vehicleTrail, 'trail', '#164BB6', false, 6);
    for (const path of walkingRoutes) addLine(path.coordinates, 'walk', '#164BB6');
    const payload = { type: 'FeatureCollection' as const, features: lines };
    const source = map.getSource<MapLibre.GeoJSONSource>(sourceId);
    if (source) {
      void source.setData(payload);
      return;
    }
    map.addSource(sourceId, { type: 'geojson', data: payload });
    map.addLayer({
      id: 'esakay-routes-casing', type: 'line', source: sourceId, filter: ['==', ['get', 'kind'], 'route'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#FFFFFF', 'line-width': ['+', ['get', 'width'], 4], 'line-opacity': 0.92 },
    });
    map.addLayer({
      id: 'esakay-routes', type: 'line', source: sourceId, filter: ['==', ['get', 'kind'], 'route'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-opacity': 0.95 },
    });
    map.addLayer({
      id: 'esakay-ride', type: 'line', source: sourceId, filter: ['==', ['get', 'kind'], 'ride'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#12734a', 'line-width': 8 },
    });
    map.addLayer({
      id: 'esakay-trail-halo', type: 'line', source: sourceId, filter: ['==', ['get', 'kind'], 'trail'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#5A92FF', 'line-width': 12, 'line-opacity': 0.28 },
    });
    map.addLayer({
      id: 'esakay-trail', type: 'line', source: sourceId, filter: ['==', ['get', 'kind'], 'trail'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#164BB6', 'line-width': 5, 'line-opacity': 0.95 },
    });
    map.addLayer({
      id: 'esakay-walk', type: 'line', source: sourceId, filter: ['==', ['get', 'kind'], 'walk'],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': '#203b53', 'line-width': 4, 'line-dasharray': [1.5, 1.5] },
    });
    const arrow = document.createElement('canvas');
    arrow.width = arrow.height = 16;
    const context = arrow.getContext('2d');
    if (context) {
      context.strokeStyle = '#fff';
      context.lineWidth = 2;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      context.moveTo(5, 4);
      context.lineTo(10, 8);
      context.lineTo(5, 12);
      context.stroke();
      map.addImage('esakay-direction', context.getImageData(0, 0, 16, 16));
      map.addLayer({
        id: 'esakay-directions', type: 'symbol', source: sourceId, filter: ['==', ['get', 'directed'], true],
        layout: { 'symbol-placement': 'line', 'symbol-spacing': 100, 'icon-image': 'esakay-direction', 'icon-allow-overlap': true, 'icon-keep-upright': false },
      });
    }
  }, [view, routes, walkingRoutes, rideCoordinates, vehicleTrail]);

  useEffect(() => {
    if (!view) return;
    const nextKey = [
      terminals.map(s => `${s.id}|${label(s.role)}|${s.id === 'draft-curb' ? label(s.name) : s.name}|${s.latitude}|${s.longitude}|${s.isSelected ? 1 : 0}`).join(';'),
      destinationPlace ? `${destinationPlace.name}|${destinationPlace.latitude}|${destinationPlace.longitude}` : '',
    ].join('#');
    if (terminalKeyRef.current === nextKey) return;
    terminalKeyRef.current = nextKey;
    terminalMarkersRef.current.forEach(marker => marker.remove());
    const markers = terminals.map(stop => {
      const isLandmark = stop.role === 'Landmark';
      const isBoard = stop.role === 'Curb' || stop.role === 'Board';
      const isAlight = stop.role === 'Alight';
      const color = isBoard ? '#067652' : isAlight ? '#164BB6' : isLandmark ? '#164BB6' : '#164BB6';
      const name = stop.id === 'draft-curb' ? label(stop.name) : stop.name;
      const dotMode = isLandmark && !stop.isSelected;
      const glyph = dotMode ? '' : isLandmark ? 'L' : stop.role === 'Passenger use unconfirmed' ? 'S' : stop.role[0];
      return addPin(
        view,
        stop,
        `${label(stop.role)}: ${name}`,
        color,
        glyph,
        () => select.current({ type: 'SELECT_TERMINAL', id: stop.id }),
        stop.isSelected ? 15 : isLandmark ? 2 : 5,
        !dotMode,
        false,
        stop.isSelected,
        dotMode,
      );
    });
    if (destinationPlace) markers.push(addPin(view, destinationPlace, destinationPlace.name, '#B42318', 'D', undefined, 20, true, false, true));
    terminalMarkersRef.current = markers;
  }, [view, terminals, destinationPlace, label]);

  useEffect(() => {
    if (!view) return;
    const nextKey = [
      vehicles.map(v => `${v.id}|${v.body_number ?? ''}|${v.quality}|${v.latitude}|${v.longitude}|${v.speed != null ? Math.round(v.speed) : ''}|${v.heading != null ? Math.round(v.heading) : ''}|${v.isSpeeding ? 1 : 0}|${v.isSelected ? 1 : 0}`).join(';'),
      userLocation ? `${userLocation.latitude}|${userLocation.longitude}|${userLocation.speed != null ? Math.round(userLocation.speed) : ''}|${label('Your location')}` : '',
      label('Weak GPS'),
      label('Current GPS'),
      label('Vehicle'),
    ].join('#');
    if (vehicleKeyRef.current === nextKey) return;
    vehicleKeyRef.current = nextKey;
    vehicleMarkersRef.current.forEach(marker => marker.remove());
    const markers = vehicles.map(vehicle =>
      addLife360VehiclePin(
        view,
        vehicle,
        label,
        () => select.current({ type: 'SELECT_VEHICLE', id: vehicle.id }),
      ),
    );
    if (userLocation) markers.push(addLife360UserPin(view, userLocation, label('Your location')));
    vehicleMarkersRef.current = markers;
  }, [view, vehicles, userLocation, label]);

  useEffect(() => {
    if (!view || !fitPoints.length) return;
    const bounds = new view.lib.LngLatBounds();
    fitPoints.forEach(point => bounds.extend(coordinates(point)));
    const rect = containerRef.current?.getBoundingClientRect();
    const isTallMobile = rect ? rect.width < 600 && rect.height > 520 : false;
    const padding = isTallMobile
      ? { top: 82, right: 34, bottom: Math.round(rect!.height * 0.48), left: 34 }
      : { top: 44, right: 44, bottom: 44, left: 44 };
    view.map.fitBounds(bounds, { padding, maxZoom: 16, duration: 450 });
  }, [view, cameraKey]);

  useEffect(() => {
    if (!view) return;
    const identity = vehicleSelectionKey === undefined ? selectedVehicleId : vehicleSelectionKey;
    const key = identity ? JSON.stringify([identity, vehicleFocusRequestId]) : null;
    if (key !== vehicleFocus.current.key) vehicleFocus.current = { key, pending: key != null };
    const vehicle = vehicles.find(item => item.id === selectedVehicleId);
    if (!vehicleFocus.current.pending || !vehicle) return;
    view.map.easeTo({ center: coordinates(vehicle), zoom: Math.max(view.map.getZoom(), 16) });
    vehicleFocus.current.pending = false;
  }, [view, vehicles, selectedVehicleId, vehicleSelectionKey, vehicleFocusRequestId]);

  return <div style={{ position: 'absolute', inset: 0, background: '#edf1f3' }}>
    <div ref={containerRef} role="region" aria-label={label('eSAKAY street map')} style={{ width: '100%', height: '100%' }} />
    {!view && <span role="status" style={{ position: 'absolute', bottom: 12, left: 12 }}>{label('Loading street map…')}</span>}
  </div>;
}

function addPin(
  view: { map: MapLibre.Map; lib: MapLibrary },
  point: Point,
  title: string,
  color: string,
  glyph: string,
  click?: () => void,
  zIndex = 1,
  pin = false,
  pill = false,
  selected = false,
  dot = false,
) {
  const element = document.createElement(click ? 'button' : 'span');
  element.textContent = glyph;
  element.title = title;
  if (dot) {
    Object.assign(element.style, {
      width: '16px',
      height: '16px',
      padding: '0',
      borderRadius: '999px',
      border: '3px solid #FFFFFF',
      background: color,
      cursor: click ? 'pointer' : 'default',
      zIndex: String(zIndex),
      boxShadow: '0 2px 6px rgba(0,0,0,0.26)',
      pointerEvents: click ? 'auto' : 'none',
      touchAction: 'manipulation',
      boxSizing: 'border-box',
    });
  } else {
    Object.assign(element.style, {
      minWidth: pill ? '46px' : '28px',
      height: '28px',
      borderRadius: pill ? '999px' : '14px',
      border: selected ? '3px solid #FFFFFF' : '2.5px solid #FFFFFF',
      background: color,
      color: 'white',
      display: 'grid',
      placeItems: 'center',
      font: '600 12px -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif',
      letterSpacing: pill ? '0.01em' : '0',
      cursor: click ? 'pointer' : 'default',
      padding: pill ? '0 9px' : '0 6px',
      zIndex: String(zIndex),
      boxShadow: selected ? '0 0 0 3px rgba(22,75,182,0.32), 0 4px 12px rgba(0,0,0,0.28)' : '0 2px 8px rgba(0,0,0,0.22)',
      pointerEvents: click ? 'auto' : 'none',
      touchAction: 'manipulation',
    });
  }
  if (pin) {
    const tip = document.createElement('span');
    Object.assign(tip.style, { position: 'absolute', bottom: '-7px', borderLeft: '4.5px solid transparent', borderRight: '4.5px solid transparent', borderTop: '7px solid ' + color });
    element.appendChild(tip);
  }
  const marker = new view.lib.Marker({ element, anchor: pin ? 'bottom' : 'center', offset: [0, pin ? -5 : 0] }).setLngLat(coordinates(point)).addTo(view.map);
  element.setAttribute('aria-label', title);
  if (click) {
    element.setAttribute('type', 'button');
    element.addEventListener('click', event => { event.stopPropagation(); click(); });
  }
  return marker;
}

/** Life360-inspired circular vehicle avatar pin with pulsing live halo, heading wedge, and attached speed pill. */
function addLife360VehiclePin(
  view: { map: MapLibre.Map; lib: MapLibrary },
  vehicle: MapcnPassengerMapProps['data']['vehicles'][number],
  label: (english: string) => string,
  click: () => void,
) {
  const isLive = vehicle.quality === 'live';
  const measuredSpeed = isLive && typeof vehicle.speed === 'number' && Number.isFinite(vehicle.speed) && vehicle.speed >= 0
    ? vehicle.speed
    : null;
  const severity = vehicle.isSpeeding ? 'over' : speedSeverity(measuredSpeed, ESAKAY_OPERATIONS.operatorSpeedCapKph);
  const ringColor = isLive ? speedPinColor(severity) : '#636366';
  const shortCode = (vehicle.body_number || 'EJ').replace(/^(e-?jeep|unit|ej)\s*/i, '').slice(0, 5) || 'EJ';
  const pillText = !isLive
    ? label('Weak GPS')
    : measuredSpeed == null
      ? vehicle.body_number || 'Live'
      : severity === 'stopped'
        ? '0 km/h'
        : `${Math.round(measuredSpeed)} km/h`;

  const wrap = document.createElement('button');
  wrap.type = 'button';
  const title = `${vehicle.body_number || label('Vehicle')} · ${pillText} · ${label(isLive ? 'Current GPS' : 'Weak GPS')}`;
  wrap.title = title;
  wrap.setAttribute('aria-label', title);
  Object.assign(wrap.style, {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    background: 'transparent',
    border: '0',
    padding: '0',
    cursor: 'pointer',
    touchAction: 'manipulation',
    zIndex: String(vehicle.isSelected ? 26 : severity === 'over' ? 20 : 12),
    transform: vehicle.isSelected ? 'scale(1.08)' : 'scale(1)',
    transition: 'transform 160ms cubic-bezier(0.23, 1, 0.32, 1)',
  });

  const avatarWrap = document.createElement('div');
  Object.assign(avatarWrap.style, {
    position: 'relative',
    width: '40px',
    height: '40px',
    display: 'grid',
    placeItems: 'center',
  });

  if (isLive) {
    const pulse = document.createElement('span');
    pulse.className = 'l360-pulse-ring';
    Object.assign(pulse.style, {
      position: 'absolute',
      inset: '-4px',
      borderRadius: '999px',
      background: ringColor,
      opacity: '0.35',
      pointerEvents: 'none',
    });
    avatarWrap.appendChild(pulse);
  }

  if (isLive && typeof vehicle.heading === 'number' && Number.isFinite(vehicle.heading) && severity !== 'stopped') {
    const compass = document.createElement('span');
    Object.assign(compass.style, {
      position: 'absolute',
      inset: '-9px',
      transform: `rotate(${Math.round(vehicle.heading)}deg)`,
      pointerEvents: 'none',
    });
    const arrow = document.createElement('span');
    Object.assign(arrow.style, {
      position: 'absolute',
      top: '0',
      left: '50%',
      transform: 'translateX(-50%)',
      width: '0',
      height: '0',
      borderLeft: '6px solid transparent',
      borderRight: '6px solid transparent',
      borderBottom: `9px solid ${ringColor}`,
      filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.3))',
    });
    compass.appendChild(arrow);
    avatarWrap.appendChild(compass);
  }

  const circle = document.createElement('div');
  Object.assign(circle.style, {
    position: 'relative',
    width: '38px',
    height: '38px',
    borderRadius: '999px',
    background: ringColor,
    border: '3px solid #FFFFFF',
    color: '#FFFFFF',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    font: '700 10.5px/1 -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif',
    letterSpacing: '-0.02em',
    fontVariantNumeric: 'tabular-nums',
    boxShadow: vehicle.isSelected
      ? `0 0 0 3px ${ringColor}55, 0 6px 16px rgba(0,0,0,0.34)`
      : '0 3px 10px rgba(0,0,0,0.28)',
    boxSizing: 'border-box',
  });
  circle.textContent = shortCode;
  avatarWrap.appendChild(circle);

  const pill = document.createElement('span');
  const pillIsAlert = severity === 'over' || severity === 'caution';
  Object.assign(pill.style, {
    marginTop: '-5px',
    position: 'relative',
    zIndex: '2',
    padding: '2.5px 7.5px',
    borderRadius: '999px',
    background: pillIsAlert ? ringColor : '#1C1C1E',
    color: '#FFFFFF',
    border: '1.5px solid #FFFFFF',
    font: '700 10.5px/1.1 -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
    boxShadow: '0 2px 6px rgba(0,0,0,0.26)',
  });
  pill.textContent = pillText;

  wrap.appendChild(avatarWrap);
  wrap.appendChild(pill);
  wrap.addEventListener('click', event => { event.stopPropagation(); click(); });
  return new view.lib.Marker({ element: wrap, anchor: 'center' }).setLngLat(coordinates(vehicle)).addTo(view.map);
}

/** Life360-inspired passenger location avatar pin with optional live speed badge. */
function addLife360UserPin(
  view: { map: MapLibre.Map; lib: MapLibrary },
  point: Point & { speed?: number | null; heading?: number | null },
  title: string,
) {
  const speed = typeof point.speed === 'number' && Number.isFinite(point.speed) && point.speed >= 1.5 ? Math.round(point.speed) : null;
  const wrap = document.createElement('div');
  wrap.title = speed != null ? `${title} · ${speed} km/h` : title;
  wrap.setAttribute('aria-label', wrap.title);
  Object.assign(wrap.style, {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    pointerEvents: 'none',
    zIndex: '30',
  });

  const ringWrap = document.createElement('div');
  Object.assign(ringWrap.style, { position: 'relative', width: '24px', height: '24px', display: 'grid', placeItems: 'center' });

  const pulse = document.createElement('span');
  pulse.className = 'l360-pulse-ring';
  Object.assign(pulse.style, {
    position: 'absolute',
    inset: '-4px',
    borderRadius: '999px',
    background: '#164BB6',
    opacity: '0.38',
  });
  const dot = document.createElement('span');
  Object.assign(dot.style, {
    position: 'relative',
    width: '18px',
    height: '18px',
    borderRadius: '999px',
    background: '#164BB6',
    border: '3px solid #FFFFFF',
    boxShadow: '0 2px 8px rgba(22,75,182,0.48)',
    boxSizing: 'border-box',
  });
  ringWrap.appendChild(pulse);
  ringWrap.appendChild(dot);
  wrap.appendChild(ringWrap);

  if (speed != null) {
    const pill = document.createElement('span');
    Object.assign(pill.style, {
      marginTop: '2px',
      padding: '1.5px 6px',
      borderRadius: '999px',
      background: '#164BB6',
      color: '#FFFFFF',
      border: '1.5px solid #FFFFFF',
      font: '700 9.5px/1.15 -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif',
      fontVariantNumeric: 'tabular-nums',
      whiteSpace: 'nowrap',
      boxShadow: '0 2px 5px rgba(0,0,0,0.22)',
    });
    pill.textContent = `${speed} km/h`;
    wrap.appendChild(pill);
  }

  return new view.lib.Marker({ element: wrap, anchor: 'center' }).setLngLat(coordinates(point)).addTo(view.map);
}
