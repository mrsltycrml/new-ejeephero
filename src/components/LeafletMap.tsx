import React, { useRef, useEffect, useImperativeHandle, forwardRef, useMemo, useState } from 'react';
import { StyleSheet, View, Platform, Pressable, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { scriptJson } from '../utils/scriptJson';
import { RouteData, TerminalData, VehicleData } from '../services/offlineTransitService';
import { GeofenceEvaluationResult } from '../services/geofencingService';
import { buildJourneyMap, passengerUseLabel, type WalkingRouteGeometry } from '../services/routeMap';
import { locationQuality, validPoint, type Point } from '../services/locationQuality';
import MapcnPassengerMap from './MapcnPassengerMap';
import type { PassengerMapOverview } from '../services/passengerMapOverview';
import type { Route1FieldPin } from '../services/route1FieldMap';

const mapText = ['eSAKAY street map', 'Loading street map…', 'Offline — map tiles may be unavailable',
  'Field reference points', 'Stops and landmarks', 'Board', 'Alight', 'Stop', 'Landmark', 'Curb', 'Platform',
  'Boarding only', 'Alighting only', 'Boarding and alighting', 'Passenger use unconfirmed', 'Walk', 'Vehicle',
  'Weak GPS', 'Current GPS', 'Your location', 'Destination', 'GPS position', 'Weak GPS · accuracy unknown or poor',
  'SPEEDING', 'Occupancy unavailable', 'Measured', 'accuracy unknown', 'Curb being edited'];

export interface LeafletMapRef {
  fitPoints?: (points: Point[]) => void;
  centerOn: (latitude: number, longitude: number, zoom?: number) => void;
  animateToRegion: (
    region: { latitude: number; longitude: number; latitudeDelta?: number; longitudeDelta?: number },
    duration?: number
  ) => void;
}

export interface LeafletMapProps {
  passengerOverview?: PassengerMapOverview | null;
  onSelectLandmark?: (pin: Route1FieldPin) => void;
  onPickPoint?: (point: Point) => void;
  pickedPins?: (Point & { id: string; name: string; role: 'Board' | 'Alight'; isSelected?: boolean })[];
  fieldReview?: {
    line: { id: string; name: string; color_code: string; coordinates: Point[]; isSelected: boolean };
    pins: (Point & { id: string; name: string; role: string; isSelected: boolean })[];
    fitPoints: Point[];
    cameraKey: string;
    onSelect: (id: string) => void;
    onPickCurb?: (point: Point) => void;
  };
  preferMapcn?: boolean;
  interactiveByDefault?: boolean;
  routes: RouteData[];
  terminals: TerminalData[];
  vehicles: VehicleData[];
  vehicleTrail?: Point[];
  userLocation?: { latitude: number; longitude: number; speed?: number | null; heading?: number | null } | null;
  destinationPlace?: { name: string; latitude: number; longitude: number } | null;
  hideOccupancy?: boolean;
  geofenceResult?: GeofenceEvaluationResult | null;
  selectedTerminal?: TerminalData | null;
  selectedRouteId?: string | null;
  boardingStop?: TerminalData | null;
  alightingStop?: TerminalData | null;
  walkingRoutes?: WalkingRouteGeometry[];
  selectedVehicle?: VehicleData | null;
  vehicleSelectionKey?: string | null;
  vehicleFocusRequestId?: string | number;
  fleetMode?: boolean;
  isOffline?: boolean;
  onSelectTerminal?: (terminal: TerminalData) => void;
  onSelectVehicle?: (vehicle: VehicleData) => void;
}

const LeafletMap = forwardRef<LeafletMapRef, LeafletMapProps>(({
  fieldReview,
  passengerOverview,
  onSelectLandmark,
  onPickPoint,
  pickedPins,
  preferMapcn = false,
  interactiveByDefault = false,
  routes,
  terminals,
  vehicles,
  vehicleTrail,
  userLocation,
  destinationPlace,
  hideOccupancy = false,
  geofenceResult,
  selectedTerminal,
  selectedRouteId,
  boardingStop,
  alightingStop,
  walkingRoutes,
  selectedVehicle,
  vehicleSelectionKey,
  vehicleFocusRequestId,
  fleetMode = false,
  isOffline = false,
  onSelectTerminal,
  onSelectVehicle,
}, ref) => {
  const webViewRef = useRef<any>(null);
  const NativeWebView = WebView as React.ComponentType<any>;
  const isWeb = Platform.OS === 'web';
  const { t } = useTranslation();
  const labels = useMemo(() => Object.fromEntries(mapText.map(key => [key, t('passenger.map.labels.' + key, key)])), [t]);
  const zoomIn = t('passenger.map.zoomIn', 'Zoom in');
  const zoomOut = t('passenger.map.zoomOut', 'Zoom out');
  const [moveMap, setMoveMap] = useState(false);
  const canMove = !!fieldReview || !!interactiveByDefault || moveMap;
  const [listOnly, setListOnly] = useState(false);
  const mapcnControls = useRef<LeafletMapRef>(null);
  const [mapcnFailed, setMapcnFailed] = useState(false);
  const showMapcn = isWeb && preferMapcn && !isOffline && !mapcnFailed;
  const onMapcnFailure = React.useCallback(() => setMapcnFailed(true), []);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [now, setNow] = useState(Date.now());
  const hasVehicles = vehicles.length > 0;
  useEffect(() => {
    if (!hasVehicles) return;
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [hasVehicles]);

  // Expose imperative methods to parent (like recenter)
  useImperativeHandle(ref, () => ({
    fitPoints: points => {
      if (!points.length || !points.every(validPoint)) return;
      if (showMapcn) return mapcnControls.current?.fitPoints?.(points);
      if (isWeb) iframeRef.current?.contentWindow?.postMessage({ type: 'FIT_POINTS', points }, '*');
      else webViewRef.current?.injectJavaScript('window.fitMapPoints?.(' + scriptJson(points) + '); true;');
    },
    centerOn: (latitude: number, longitude: number, zoom = 16) => {
      if (showMapcn) return mapcnControls.current?.centerOn(latitude, longitude, zoom);
      if (!validPoint({ latitude, longitude }) || !Number.isFinite(zoom)) return;
      const clampedZoom = Math.min(Math.max(zoom, 3), 19);
      const js = `if (window.leafletMap) { window.leafletMap.flyTo([${latitude}, ${longitude}], ${clampedZoom}, { duration: 0.8 }); }`;
      if (isWeb && iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ type: 'CENTER', latitude, longitude, zoom: clampedZoom }, '*');
      } else {
        webViewRef.current?.injectJavaScript(js + '; true;');
      }
    },
    animateToRegion: (region) => {
      if (showMapcn) return mapcnControls.current?.animateToRegion(region);
      if (!validPoint(region)) return;
      const rawZoom = region.latitudeDelta && region.latitudeDelta < 0.01 ? 17 : 16;
      const clampedZoom = Math.min(Math.max(rawZoom, 3), 19);
      const js = `if (window.leafletMap) { window.leafletMap.flyTo([${region.latitude}, ${region.longitude}], ${clampedZoom}, { duration: 0.8 }); }`;
      if (isWeb && iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage({ type: 'CENTER', latitude: region.latitude, longitude: region.longitude, zoom: clampedZoom }, '*');
      } else {
        webViewRef.current?.injectJavaScript(js + '; true;');
      }
    },
  }), [isWeb, showMapcn]);

  // Serializable payload for the webview
  const journeyMap = useMemo(() => buildJourneyMap({ routes, terminals, fleetMode, showLocatedStops: passengerOverview !== undefined, selectedRouteId, boardingStop, alightingStop, destinationPlace, walkingRoutes }), [routes, terminals, fleetMode, passengerOverview, selectedRouteId, boardingStop, alightingStop, destinationPlace, walkingRoutes]);
  const mapRoutes = useMemo(() => journeyMap.routes.map(r => ({
      id: r.id,
      name: r.name,
      color_code: r.color_code,
      coordinates: r.coordinates,
      isSelected: r.id === selectedRouteId,
    })), [journeyMap.routes, selectedRouteId]);
  const mapTerminals = useMemo(() => journeyMap.terminals.map(t => ({
      id: t.id,
      name: t.name,
      latitude: t.latitude,
      longitude: t.longitude,
      is_esakay_hub: t.is_esakay_hub,
      isInside: geofenceResult?.currentZone?.id === t.id,
      isSelected: selectedTerminal?.id === t.id,
      role: t.id === journeyMap.boarding?.id ? 'Board' : t.id === journeyMap.alighting?.id ? 'Alight' : fleetMode ? 'Stop' : passengerUseLabel(t),
    })), [journeyMap, fleetMode, geofenceResult?.currentZone?.id, selectedTerminal?.id]);
  const displayRoutes = useMemo(() => fieldReview ? [fieldReview.line] : [...(passengerOverview?.referenceLines ?? []), ...mapRoutes],
    [fieldReview, passengerOverview, mapRoutes]);
  const displayPins = useMemo(() => fieldReview?.pins ?? [
      ...mapTerminals,
      ...(passengerOverview?.landmarks ?? []).map(pin => ({
        ...pin.point, id: pin.id, name: pin.name, role: 'Landmark', isSelected: false,
      })),
      ...(pickedPins ?? []).map(pin => ({ ...pin, isSelected: Boolean(pin.isSelected) })),
    ],
    [fieldReview, mapTerminals, passengerOverview, pickedPins]);
  const mapData = useMemo(() => ({
    canMove, labels, zoomIn, zoomOut,
    routes: displayRoutes,
    terminals: displayPins,
    fieldReview: !!fieldReview,
    canPickCurb: Boolean(fieldReview?.onPickCurb || onPickPoint),
    vehicles: vehicles.filter(v => !v.is_sample && ['live', 'weak'].includes(locationQuality({ ...v, timestamp: Date.parse(v.recorded_at || '') }, now))).map(v => ({
      id: v.id,
      body_number: v.body_number,
      plate_number: v.plate_number,
      latitude: v.latitude,
      longitude: v.longitude,
      status: v.status,
      passenger_count: v.passenger_count,
      max_capacity: v.max_capacity,
      speed: v.speed,
      heading: v.heading ?? null,
      quality: locationQuality({ ...v, timestamp: Date.parse(v.recorded_at || '') }, now),
      measuredAt: v.recorded_at,
      accuracy: v.accuracy ?? null,
      isSpeeding: Boolean(v.isSpeeding) && locationQuality({ ...v, timestamp: Date.parse(v.recorded_at || '') }, now) === 'live',
      isSelected: selectedVehicle?.id === v.id,
    })),
    vehicleTrail: (vehicleTrail ?? []).filter(validPoint),
    userLocation: userLocation && validPoint(userLocation) ? userLocation : null,
    destinationPlace: journeyMap.destinationPlace,
    rideCoordinates: journeyMap.rideCoordinates,
    walkingRoutes: journeyMap.walkingRoutes,
    fitPoints: fieldReview?.fitPoints ?? [...journeyMap.fitPoints, ...(passengerOverview?.referenceLines.flatMap(r => r.coordinates) ?? [])],
    cameraKey: fieldReview?.cameraKey ?? JSON.stringify([journeyMap.cameraKey, passengerOverview?.variant.id, passengerOverview?.referenceLines.map(r => r.id)]),
    selectedRouteId,
    selectedVehicleId: selectedVehicle?.id || null,
    vehicleSelectionKey,
    vehicleFocusRequestId,
    hideOccupancy,
    isOffline: Boolean(isOffline),
  }), [
    fieldReview, passengerOverview, displayRoutes, displayPins, canMove, labels, zoomIn, zoomOut, onPickPoint,
    vehicles,
    vehicleTrail,
    userLocation,
    destinationPlace,
    hideOccupancy,
    selectedVehicle,
    vehicleSelectionKey,
    vehicleFocusRequestId,
    isOffline,
    journeyMap, selectedRouteId, now,
  ]);

  const initialDataRef = useRef(mapData);
  const latestMapDataRef = useRef(mapData);
  latestMapDataRef.current = mapData;

  const lastSentJsonRef = useRef<string | null>(null);

  const pushLatestData = (force = false) => {
    if (showMapcn) return;
    const current = latestMapDataRef.current;
    const dataStr = scriptJson(current);
    if (!force && lastSentJsonRef.current === dataStr) return;
    lastSentJsonRef.current = dataStr;
    const js = `if (window.renderMapData) { window.renderMapData(${dataStr}); }`;
    if (isWeb && iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage({ type: 'UPDATE_DATA', data: current }, '*');
    } else {
      webViewRef.current?.injectJavaScript(js + '; true;');
    }
  };

  // Push data updates dynamically to avoid reloading the page
  useEffect(() => {
    if (showMapcn) return;
    pushLatestData();
  }, [mapData, isWeb, showMapcn]);

  const htmlContent = useMemo(() => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="referrer" content="strict-origin-when-cross-origin" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://unpkg.com; style-src 'unsafe-inline' https://unpkg.com; img-src data: blob: https://tile.openstreetmap.org https://unpkg.com; connect-src 'none'; base-uri 'none'; form-action 'none'" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="anonymous" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin="anonymous"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body, #map { width: 100%; height: 100%; overflow: hidden; background-color: #edf1f3; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
    #map.leaflet-container { touch-action: pan-y; }
    #map.leaflet-touch-drag { touch-action: none; }
    
    /* Terminal Marker */
    .terminal-marker {
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
    }
    .terminal-pin {
      width: 32px;
      height: 32px;
      border-radius: 16px;
      background-color: #203B53;
      border: 2px solid #FFFFFF;
      box-shadow: 0 1px 4px rgba(22, 38, 52, 0.28);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
      transition: transform 0.2s;
    }
    .terminal-pin.selected {
      background-color: #A62B36;
      transform: scale(1.08);
      border-color: #FFFFFF;
    }
    .terminal-pin:after {
      content: ''; position: absolute; top: 28px; left: 10px;
      border: 6px solid transparent; border-top: 9px solid #203B53;
    }
    .terminal-pin.landmark-pin { background-color: #965418; }
    .terminal-pin.landmark-pin:after { border-top-color: #965418; }
    .terminal-pin.safe-recommended {
      border-color: #C89A43;
      box-shadow: 0 0 0 2px rgba(200, 154, 67, 0.25);
    }
    .terminal-badge {
      position: absolute;
      top: -6px;
      right: -6px;
      border-radius: 10px;
      padding: 1px 5px;
      font-size: 10px;
      font-weight: bold;
      color: #fff;
      border: 1.5px solid #fff;
      box-shadow: 0 1px 3px rgba(22, 38, 52, 0.22);
    }

    /* Vehicle Marker */
    .vehicle-marker-wrapper {
      display: flex;
      flex-direction: column;
      align-items: center;
      cursor: pointer;
    }
    .vehicle-pill {
      background: #FFFFFF;
      padding: 2px 7px;
      border-radius: 12px;
      font-size: 10px;
      font-weight: 700;
      white-space: nowrap;
      box-shadow: 0 1px 3px rgba(22, 38, 52, 0.18);
      margin-bottom: 2px;
      display: flex;
      align-items: center;
      gap: 4px;
      border: 1px solid #DCE2E8;
    }
    .vehicle-pill .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }
    .vehicle-icon-circle {
      width: 28px;
      height: 28px;
      border-radius: 14px;
      background: #FFFFFF;
      border: 2px solid #A62B36;
      box-shadow: 0 1px 4px rgba(22, 38, 52, 0.22);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      font-weight: 800;
      color: #203B53;
    }
    .vehicle-icon-circle.selected {
      outline: 3px solid #A62B36;
      outline-offset: 2px;
    }

    /* User Pulse Dot */
    .user-pulse-container {
      position: relative;
      width: 20px;
      height: 20px;
    }
    .user-pulse-dot {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: #2196F3;
      border: 2.5px solid #FFFFFF;
      box-shadow: 0 0 6px rgba(33, 150, 243, 0.8);
      position: absolute;
      top: 3px;
      left: 3px;
    }
    .user-pulse-ring {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: rgba(33, 150, 243, 0.35);
      position: absolute;
      top: -4px;
      left: -4px;
      animation: pulse 1.8s infinite ease-out;
    }
    @keyframes pulse {
      0% { transform: scale(0.6); opacity: 0.9; }
      100% { transform: scale(1.4); opacity: 0; }
    }
    .leaflet-control-attribution { font-size: 9px !important; }

    /* Offline Status Badge */
    .offline-badge {
      position: absolute;
      top: 12px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 1000;
      background: rgba(15, 23, 42, 0.90);
      color: #f8fafc;
      font-size: 11px;
      font-weight: 600;
      padding: 5px 12px;
      border-radius: 20px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.35);
      display: flex;
      align-items: center;
      gap: 6px;
      border: 1px solid rgba(255,255,255,0.2);
      pointer-events: none;
    }
    .offline-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background-color: #f59e0b;
      box-shadow: 0 0 6px #f59e0b;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <div id="offline-badge" class="offline-badge" style="display: none;">
    <span class="offline-dot"></span><span id="offline-label"></span>
  </div>
  <script>
    var initialData = ${scriptJson(initialDataRef.current)};
    function escapedMapText(value) { return String(value).replace(/[&<>"']/g, function(c) { return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
    if (typeof L === 'undefined') {
      sendEvent('LIST_ONLY', {});
      document.getElementById('offline-badge').style.display = 'flex';
      window.renderMapData = function(data) {
        var mapEl = document.getElementById('map');
        if (!mapEl || !data) return;
        var labels = data.labels || initialData.labels;
        var terms = data.terminals || [];
        var listHtml = terms.map(function(t) {
          return '<button type="button" data-id="' + escapedMapText(t.id) + '" style="display:block;padding:8px 12px;margin:4px 0;background:#fff;border-radius:8px;border:1px solid #dce2e8;font-size:12px;color:#1f2d3a;font-weight:600;">' +
            escapedMapText(t.id === 'draft-curb' ? labels[t.name] || t.name : t.name) + ' <span style="color:#52606d;font-weight:400;">' + escapedMapText(labels[t.role] || t.role) + ' (' + Number(t.latitude).toFixed(4) + ', ' + Number(t.longitude).toFixed(4) + ')</span></button>';
        }).join('');
        mapEl.innerHTML = '<div style="padding:16px;padding-top:48px;height:100%;overflow-y:auto;background:#f4f1ea;">' +
          '<div style="font-size:14px;font-weight:800;color:#A62B36;margin-bottom:8px;">' + escapedMapText(labels[data.fieldReview ? 'Field reference points' : 'Stops and landmarks']) + '</div>' +
          listHtml + '</div>';
        document.getElementById('offline-label').textContent = labels['Offline — map tiles may be unavailable'];
        mapEl.onclick = function(event) {
          var button = event.target.closest('button[data-id]');
          if (button) sendEvent('SELECT_TERMINAL', { id: button.dataset.id });
        };
      };
    } else {
    // Regional overview only; this center is never a user or vehicle fix.
    var map = L.map('map', {
      zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false,
      attributionControl: true,
      minZoom: 3,
      maxZoom: 19,
      bounceAtZoomLimits: true
    }).setView([14.567, 121.033], 13);
    window.leafletMap = map;
    sendEvent('MAP_READY', {});
    L.control.zoom({ position: 'bottomleft' }).addTo(map);

    // 2. IDEA 3: OFFLINE TILE CACHING & FALLBACK
    // Cache tiles in CacheStorage when online; serve offline instantly; fallback gracefully to SVG pattern.
    function createFallbackTileSvg() {
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">' +
        '<rect width="256" height="256" fill="#f4f1ea" stroke="#e4ded3" stroke-width="1"/>' +
        '<path d="M0,64 L256,64 M0,128 L256,128 M0,192 L256,192 M64,0 L64,256 M128,0 L128,256 M192,0 L192,256" stroke="#eae4d8" stroke-width="0.8"/>' +
        '</svg>';
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    var OfflineTileLayer = L.TileLayer.extend({
      createTile: function(coords, done) {
        var tile = document.createElement('img');
        tile.setAttribute('role', 'presentation');
        var url = this.getTileUrl(coords);

        // Opaque-origin frames and private browsers can throw even when reading
        // CacheStorage. Keep isolation and fall back to ordinary image requests.
        var tileCaches = null;
        try { tileCaches = window.caches; } catch (_) {}
        if (tileCaches) {
          tileCaches.open('ejeep-makati-tiles-v1').then(function(cache) {
            cache.match(url).then(function(cachedResponse) {
              if (cachedResponse) {
                cachedResponse.blob().then(function(blob) {
                  tile.src = URL.createObjectURL(blob);
                  done(null, tile);
                }).catch(function() {
                  tile.src = url;
                  done(null, tile);
                });
              } else {
                fetch(url, { mode: 'cors' })
                  .then(function(netResponse) {
                    if (netResponse.ok) {
                      cache.put(url, netResponse.clone()).catch(function() {});
                      return netResponse.blob();
                    }
                    throw new Error('Tile network error');
                  })
                  .then(function(blob) {
                    tile.src = URL.createObjectURL(blob);
                    done(null, tile);
                  })
                  .catch(function() {
                    tile.src = createFallbackTileSvg();
                    done(null, tile);
                  });
              }
            }).catch(function() {
              tile.src = url;
              done(null, tile);
            });
          }).catch(function() {
            tile.src = url;
            done(null, tile);
          });
        } else {
          tile.src = url;
          L.DomEvent.on(tile, 'load', L.Util.bind(this._tileOnLoad, this, done, tile));
          L.DomEvent.on(tile, 'error', function() {
            tile.src = createFallbackTileSvg();
            done(null, tile);
          });
        }

        return tile;
      }
    });

    // Standard OSM tiles use normal browser caching; do not bulk-cache them
    // for offline use. The route and live markers remain available separately.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      minZoom: 3,
      maxZoom: 19
    }).addTo(map);

    // Layer Groups
    var routesLayer = L.layerGroup().addTo(map);
    var terminalsLayer = L.layerGroup().addTo(map);
    var vehiclesLayer = L.layerGroup().addTo(map);
    var userLayer = L.layerGroup().addTo(map);
    window.fitMapPoints = function(points) {
      if (Array.isArray(points) && points.length) map.fitBounds(points.map(function(p) { return [p.latitude,p.longitude]; }), {padding:[30,30],maxZoom:16});
    };

    map.on('click', function(e) {
      if (window.canPickCurb) sendEvent('PICK_CURB', { latitude: e.latlng.lat, longitude: e.latlng.lng });
    });

    function escapeHtml(value) {
      return String(value).replace(/[&<>"']/g, function(character) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
      });
    }

    window.renderMapData = function(data) {
      if (!data) return;
      window.canPickCurb = data.canPickCurb;
      var labels = data.labels || initialData.labels;
      if (window.canMoveMap !== data.canMove) {
        if (window.canMoveMap && !data.canMove) map.stop();
        window.canMoveMap = data.canMove;
        [map.dragging, map.touchZoom, map.scrollWheelZoom, map.doubleClickZoom, map.boxZoom].forEach(function(handler) {
          if (data.canMove) handler.enable(); else handler.disable();
        });
      }
      ['in', 'out'].forEach(function(direction) {
        var button = document.querySelector('.leaflet-control-zoom-' + direction);
        var label = direction === 'in' ? data.zoomIn || initialData.zoomIn : data.zoomOut || initialData.zoomOut;
        button.title = label;
        button.setAttribute('aria-label', label);
      });
      document.getElementById('offline-label').textContent = labels['Offline — map tiles may be unavailable'];

      // Update offline badge
      var offlineBadge = document.getElementById('offline-badge');
      if (offlineBadge) {
        offlineBadge.style.display = data.isOffline ? 'flex' : 'none';
      }

      // 1. Draw Routes
      routesLayer.clearLayers();
      var polylines = [];
      if (data.routes) {
        data.routes.forEach(function(route) {
          if (route.coordinates && route.coordinates.length > 0) {
            var latlngs = route.coordinates.map(function(c) { return [c.latitude, c.longitude]; });
            var p = L.polyline(latlngs, {
              color: route.color_code || '#C41E3A',
              weight: route.referenceDirection === 'outbound' ? 8 : route.referenceDirection === 'inbound' ? 4 : route.isSelected ? 7 : 5,
              opacity: route.referenceDirection || route.isSelected ? 0.95 : (data.selectedRouteId ? 0.25 : 0.85)
            }).addTo(routesLayer);
            var routeLabel = document.createElement('span');
            routeLabel.textContent = route.name;
            p.bindTooltip(routeLabel);
            polylines.push(p);
          }
        });
      }
      if (data.rideCoordinates && data.rideCoordinates.length > 1) {
        L.polyline(data.rideCoordinates.map(function(p) { return [p.latitude, p.longitude]; }), {color:'#12734A',weight:10,opacity:1}).addTo(routesLayer);
      }
      if (data.vehicleTrail && data.vehicleTrail.length > 1) {
        var trailPts = data.vehicleTrail.map(function(p) { return [p.latitude, p.longitude]; });
        L.polyline(trailPts, {color:'#5A92FF',weight:11,opacity:0.28}).addTo(routesLayer);
        L.polyline(trailPts, {color:'#164BB6',weight:4.5,opacity:0.95}).addTo(routesLayer);
      }
      (data.walkingRoutes || []).forEach(function(walk) {
        var line = L.polyline(walk.coordinates.map(function(p) { return [p.latitude,p.longitude]; }), {color:'#203B53',weight:4,dashArray:'7 7'}).addTo(routesLayer);
        var label = document.createElement('span'); label.textContent = labels.Walk + ' · ' + walk.source; line.bindTooltip(label);
      });
      var selectedRoute = data.routes.find(function(r) { return r.isSelected; });
      var directed = data.rideCoordinates.length > 1 ? data.rideCoordinates : (selectedRoute ? selectedRoute.coordinates : []);
      for (var i = 1; i < directed.length; i += Math.max(1, Math.ceil(directed.length / 12))) {
        var a = directed[i-1], b = directed[i];
        var angle = Math.atan2((b.longitude-a.longitude)*Math.cos(a.latitude*Math.PI/180), b.latitude-a.latitude)*180/Math.PI;
        L.marker([(a.latitude+b.latitude)/2,(a.longitude+b.longitude)/2], {interactive:false, icon:L.divIcon({className:'route-direction',html:'<span style="display:block;color:#12734A;font-size:24px;text-shadow:0 0 3px white;transform:rotate('+angle+'deg)">↑</span>',iconSize:[24,24],iconAnchor:[12,12]})}).addTo(routesLayer);
      }
      if (window.journeyCameraKey !== data.cameraKey) {
        window.fitMapPoints(data.fitPoints);
        window.journeyCameraKey = data.cameraKey;
      }
      // Selection/request identity moves the camera once; telemetry never changes this key.
      var vehicleSelectionKey = data.vehicleSelectionKey === undefined ? data.selectedVehicleId : data.vehicleSelectionKey;
      var vehicleFocusKey = vehicleSelectionKey ? JSON.stringify([vehicleSelectionKey, data.vehicleFocusRequestId == null ? null : data.vehicleFocusRequestId]) : null;
      if (window.vehicleFocusKey !== vehicleFocusKey) {
        window.vehicleFocusKey = vehicleFocusKey;
        window.pendingVehicleFocus = vehicleFocusKey !== null;
      }
      var focusVehicle = (data.vehicles || []).find(function(v) { return v.id === data.selectedVehicleId; });
      if (window.pendingVehicleFocus && focusVehicle) {
        map.flyTo([focusVehicle.latitude, focusVehicle.longitude], Math.max(map.getZoom(), 16), {duration:0.6});
        window.pendingVehicleFocus = false;
      }

      // 2. Draw Terminals & Geofence Circles
      terminalsLayer.clearLayers();
      if (data.terminals) {
        data.terminals.forEach(function(term) {
          // Marker
          var iconSymbol = data.fieldReview || term.role === 'Landmark' ? term.role.charAt(0) : (term.is_esakay_hub ? 'H' : 'S');
          var pinClasses = 'terminal-pin' + (term.isSelected ? ' selected' : '');
          
          var html = '<div class="terminal-marker">' +
            '<div class="' + pinClasses + (term.role === 'Landmark' ? ' landmark-pin' : '') + '">' + iconSymbol + '</div>' +
            '</div>';

          var markerIcon = L.divIcon({
            className: 'custom-terminal-icon',
            html: html,
            iconSize: [34, 34],
            iconAnchor: [17, 36]
          });

          var name = term.id === 'draft-curb' ? labels[term.name] : term.name;
          var marker = L.marker([term.latitude, term.longitude], { icon: markerIcon, title: name, zIndexOffset: term.role === 'Landmark' ? 0 : 100 }).addTo(terminalsLayer);
          var stopLabel = document.createElement('span'); stopLabel.textContent = (labels[term.role] || term.role) + ': ' + name; marker.bindTooltip(stopLabel);
          marker.on('click', function() {
            sendEvent('SELECT_TERMINAL', { id: term.id });
          });
        });
      }

      // 3. Draw Vehicles
      vehiclesLayer.clearLayers();
      if (data.vehicles) {
        data.vehicles.forEach(function(veh) {
          var isLiveVeh = veh.quality === 'live';
          var hasSpeed = isLiveVeh && typeof veh.speed === 'number' && isFinite(veh.speed) && veh.speed >= 0;
          var isNearCap = hasSpeed && veh.speed >= 17 && veh.speed <= 20;
          var isStopped = hasSpeed && veh.speed < 1.5;
          var statusColor = !isLiveVeh ? '#636366' : (veh.isSpeeding || (hasSpeed && veh.speed > 20)) ? '#D92D20' : isNearCap ? '#D97706' : isStopped ? '#48484A' : '#067652';
          var speedChipText = !isLiveVeh ? labels['Weak GPS'] : (hasSpeed ? (Math.round(veh.speed) + ' km/h') : (data.hideOccupancy ? labels['GPS position'] : (veh.status || labels['Occupancy unavailable'])));
          var shortCode = String(veh.body_number || veh.plate_number || 'EJ').replace(/^(e-?jeep|unit|ej)\\s*/i, '').slice(0, 5) || 'EJ';
          var headingHtml = (isLiveVeh && !isStopped && typeof veh.heading === 'number' && isFinite(veh.heading))
            ? '<span style="position:absolute;inset:-8px;transform:rotate(' + Math.round(veh.heading) + 'deg);pointer-events:none;"><span style="position:absolute;top:0;left:50%;transform:translateX(-50%);border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:8px solid ' + statusColor + ';"></span></span>'
            : '';

          var vHtml = '<div class="vehicle-marker-wrapper" title="' + escapeHtml(veh.body_number || veh.plate_number || labels.Vehicle) + '">' +
            '<div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">' +
            headingHtml +
            '<div class="vehicle-icon-circle' + (veh.isSelected ? ' selected' : '') + '" style="width:34px;height:34px;border-radius:17px;background:' + statusColor + ';color:#FFFFFF;border:2.5px solid #FFFFFF;font-size:10px;font-weight:800;outline-color:' + statusColor + ';">' +
            escapeHtml(shortCode) +
            '</div></div>' +
            '<div class="vehicle-pill" style="margin-top:-5px;background:' + (veh.isSpeeding || isNearCap ? statusColor : '#1C1C1E') + ';color:#FFFFFF;border:1.5px solid #FFFFFF;font-variant-numeric:tabular-nums;">' +
            escapeHtml(speedChipText) +
            '</div>' +
            '</div>';

          var vIcon = L.divIcon({
            className: 'custom-veh-icon',
            html: vHtml,
            iconSize: [86, 56],
            iconAnchor: [43, 28]
          });

          var vMarker = L.marker([veh.latitude, veh.longitude], { icon: vIcon }).addTo(vehiclesLayer);
          var gpsLabel = document.createElement('span'); gpsLabel.textContent = labels.Measured + ' ' + veh.measuredAt + ' · ' + (veh.accuracy == null ? labels['accuracy unknown'] : '±' + veh.accuracy + ' m'); vMarker.bindTooltip(gpsLabel);
          vMarker.on('click', function() {
            sendEvent('SELECT_VEHICLE', { id: veh.id });
          });
        });
      }

      // 4. Draw User Location
      userLayer.clearLayers();
      if (data.destinationPlace) {
        var placeLabel = document.createElement('span');
        placeLabel.textContent = labels.Destination + ': ' + data.destinationPlace.name;
        L.marker([data.destinationPlace.latitude, data.destinationPlace.longitude], { title: placeLabel.textContent, zIndexOffset: -200 }).bindPopup(placeLabel).addTo(userLayer);
      }
      if (data.userLocation) {
        var uHtml = '<div class="user-pulse-container">' +
          '<div class="user-pulse-ring"></div>' +
          '<div class="user-pulse-dot"></div>' +
          '</div>';
        var uIcon = L.divIcon({
          className: 'custom-user-icon',
          html: uHtml,
          iconSize: [28, 28],
          iconAnchor: [14, 14]
        });
        L.marker([data.userLocation.latitude, data.userLocation.longitude], { icon: uIcon }).addTo(userLayer);
      }
    };

    }
    window.renderMapData(initialData);

    function sendEvent(type, data) {
      var msg = JSON.stringify({ type: type, ...data });
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(msg);
      else window.parent.postMessage(msg, '*');
    }

    // Handle iframe messages on web
    window.addEventListener('message', function(e) {
      if (e.source !== window.parent) return;
      if (e.data && e.data.type === 'UPDATE_DATA') {
        window.renderMapData(e.data.data);
      } else if (e.data && e.data.type === 'FIT_POINTS' && window.fitMapPoints) {
        window.fitMapPoints(e.data.points);
      } else if (e.data && e.data.type === 'CENTER' && window.leafletMap) {
        var lat=Number(e.data.latitude), lon=Number(e.data.longitude), zoom=Number(e.data.zoom);
        if (Number.isFinite(lat) && Number.isFinite(lon) && Number.isFinite(zoom)) window.leafletMap.flyTo([lat,lon],Math.min(19,Math.max(10,zoom)),{duration:0.2});
      }
    });
  </script>
</body>
</html>
  `, [fleetMode]);

  const handleRawMessage = React.useCallback(
    (raw: unknown) => {
      try {
        const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!data || typeof data !== 'object') return;
        const payload = data as { type?: string; id?: string; latitude?: number; longitude?: number };
        if (payload.type === 'MAP_READY' || payload.type === 'LIST_ONLY') { setListOnly(payload.type === 'LIST_ONLY'); return; }
        if ((fieldReview?.onPickCurb || onPickPoint) && payload.type === 'PICK_CURB' && typeof payload.latitude === 'number' && typeof payload.longitude === 'number') {
          const point = { latitude: payload.latitude, longitude: payload.longitude };
          if (validPoint(point)) (fieldReview?.onPickCurb ?? onPickPoint)?.(point);
          return;
        }
        if (fieldReview && payload.type === 'SELECT_TERMINAL') {
          const pin = fieldReview.pins.find(p => p.id === payload.id);
          if (pin && fieldReview.onPickCurb) fieldReview.onPickCurb({ latitude: pin.latitude, longitude: pin.longitude });
          else if (pin && pin.id !== 'draft-curb') fieldReview.onSelect(pin.id);
          return;
        }
        if (payload.type === 'SELECT_TERMINAL') {
          const referencePin = passengerOverview?.landmarks.find(p => p.id === payload.id);
          if (referencePin) { onSelectLandmark?.(referencePin); return; }
          const found = journeyMap.terminals.find((t) => t.id === payload.id);
          if (found) onSelectTerminal?.(found);
        } else if (payload.type === 'SELECT_VEHICLE' && onSelectVehicle) {
          const found = vehicles.find((v) => v.id === payload.id);
          if (found) onSelectVehicle(found);
        }
      } catch {
        // ignore non-map messages
      }
    },
    [onSelectTerminal, onSelectVehicle, onSelectLandmark, onPickPoint, passengerOverview, journeyMap.terminals, vehicles, fieldReview]
  );

  useEffect(() => {
    if (!isWeb || typeof window === 'undefined') return;
    const listener = (event: MessageEvent) => {
      if (event.source === iframeRef.current?.contentWindow) handleRawMessage(event.data);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [isWeb, handleRawMessage]);

  const handleMessage = (event: WebViewMessageEvent) => {
    handleRawMessage(event.nativeEvent.data);
  };

  return (
    <View style={styles.container}>
      {showMapcn ? (
        <MapcnPassengerMap data={mapData} controls={mapcnControls} onFailure={onMapcnFailure} onSelect={handleRawMessage} onPickCurb={fieldReview?.onPickCurb ?? onPickPoint} />
      ) : isWeb ? (
        <iframe
          ref={iframeRef as any}
          srcDoc={htmlContent}
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => pushLatestData(true)}
          style={{ width: '100%', height: '100%', border: 'none' }}
          title={labels['eSAKAY street map']}
        />
      ) : (
        <NativeWebView
          ref={webViewRef}
          originWhitelist={['*']}
          source={{ html: htmlContent }}
          style={styles.map}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          onLoadEnd={() => pushLatestData(true)}
          onMessage={handleMessage}
          scrollEnabled={canMove || listOnly}
          nestedScrollEnabled={canMove || listOnly}
          bounces={false}
          overScrollMode="never"
        />
      )}
      {!fieldReview && !interactiveByDefault && (showMapcn || !listOnly) && (
        <Pressable accessibilityRole="button" style={styles.moveButton} onPress={() => setMoveMap(value => !value)}>
          <Text style={styles.moveLabel}>{moveMap ? t('passenger.map.lock', 'Lock map') : t('passenger.map.move', 'Move map')}</Text>
        </Pressable>
      )}
    </View>
  );
});

export default LeafletMap;

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#f4f1ea',
  },
  map: {
    flex: 1,
    backgroundColor: '#f4f1ea',
  },
  moveButton: {
    position: 'absolute',
    top: 10,
    left: 10,
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#D5DCE4',
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    shadowColor: '#0E1F36',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  moveLabel: { color: '#0E1F36', fontSize: 13, fontWeight: '700' },
});
