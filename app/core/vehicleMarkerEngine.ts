import * as maplibregl from 'maplibre-gl';
import {
  buildAccuracyCircleGeoJson,
  buildSpeedColoredTrailGeoJson,
  speedStateColor,
} from './liveTracking';
import type { SpeedState, TrackedVehicleTelemetry } from './types';

const ANIMATION_DURATION_MS = 900;
const TRAIL_SOURCE_ID = 'life360-trails';
const TRAIL_CASING_LAYER_ID = 'life360-trails-casing';
const TRAIL_LINE_LAYER_ID = 'life360-trails-line';
const ACCURACY_SOURCE_ID = 'life360-accuracy';
const ACCURACY_FILL_LAYER_ID = 'life360-accuracy-fill';
const ACCURACY_LINE_LAYER_ID = 'life360-accuracy-line';

interface ManagedVehicleMarker {
  marker: maplibregl.Marker;
  button: HTMLButtonElement;
  pinWrap: HTMLDivElement;
  avatar: HTMLDivElement;
  avatarLabel: HTMLSpanElement;
  pinTip: HTMLSpanElement;
  headingCone: HTMLDivElement;
  pulseRing: HTMLSpanElement;
  speedBubble: HTMLDivElement;
  speedBubbleInner: HTMLDivElement;
  speedBubbleIcon: HTMLSpanElement;
  speedBubbleText: HTMLSpanElement;
  speedBubbleArrow: HTMLSpanElement;
  tag: HTMLDivElement;
  currentLng: number;
  currentLat: number;
  targetLng: number;
  targetLat: number;
  rafId: number | null;
}

export interface VehicleMarkerEngineOptions {
  showDriverName?: boolean;
  onSelect: (vehicle: TrackedVehicleTelemetry) => void;
}

function shortenDriverName(fullName: string | null | undefined): string | null {
  if (!fullName || !fullName.trim()) return null;
  const first = fullName.trim().split(/\s+/)[0];
  return first.length > 12 ? `${first.slice(0, 11)}…` : first;
}

function driverInitials(vehicle: TrackedVehicleTelemetry, showDriverName: boolean): string {
  if (showDriverName && vehicle.driver_name?.trim()) {
    const parts = vehicle.driver_name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
  }
  const body = vehicle.body_number?.trim() || 'EJ';
  if (/^TEST/i.test(body)) return 'QA';
  const digits = body.replace(/\D+/g, '');
  if (digits.length >= 1) return digits.slice(-2).padStart(2, '0');
  return body.slice(0, 2).toUpperCase();
}

function stateBadgeBg(state: SpeedState): string {
  switch (state) {
    case 'overspeed':
      return '#DC2626';
    case 'caution':
      return '#FACC15';
    case 'cruising':
      return '#0A2540';
    default:
      return '#334155';
  }
}

function miniBusSvg(color: string): string {
  return `<svg viewBox="0 0 16 16" class="h-3.5 w-3.5 shrink-0" aria-hidden="true"><rect x="2" y="2.5" width="12" height="9" rx="2.5" fill="${color}"/><rect x="3.8" y="4.2" width="8.4" height="3.4" rx="0.8" fill="rgba(255,255,255,0.9)"/><circle cx="5.1" cy="9.6" r="1" fill="rgba(255,255,255,0.9)"/><circle cx="10.9" cy="9.6" r="1" fill="rgba(255,255,255,0.9)"/><rect x="3.5" y="11.5" width="2.2" height="2" rx="0.7" fill="${color}"/><rect x="10.3" y="11.5" width="2.2" height="2" rx="0.7" fill="${color}"/></svg>`;
}

function speedBubbleIconSvg(state: SpeedState): string {
  switch (state) {
    case 'overspeed':
      return miniBusSvg('#ffffff');
    case 'caution':
      return miniBusSvg('#0A2540');
    case 'cruising':
      return `<span class="inline-flex items-center gap-1"><span class="h-2 w-2 shrink-0 rounded-full bg-emerald-500"></span>${miniBusSvg('#0A2540')}</span>`;
    default:
      return miniBusSvg('#cbd5e1');
  }
}

const BUBBLE_STATE_STYLES: Record<
  SpeedState,
  {
    wrapper: string;
    pill: string;
    arrow: string;
    arrowBg: string;
    arrowBorder: string;
  }
> = {
  cruising: {
    wrapper: 'life360-bubble-shadow',
    pill: 'border-2 border-[#0A2540] bg-white text-[#0A2540]',
    arrow: '-bottom-[6px] border-r-2 border-b-2',
    arrowBg: '#ffffff',
    arrowBorder: '#0a2540',
  },
  caution: {
    wrapper: 'life360-bubble-shadow',
    pill: 'border-2 border-white bg-[#FACC15] text-[#0A2540]',
    arrow: '-bottom-[6px] border-r-2 border-b-2',
    arrowBg: '#facc15',
    arrowBorder: '#ffffff',
  },
  overspeed: {
    wrapper: 'life360-bubble-shadow-alert',
    pill: 'border-2 border-white bg-red-600 text-white shadow-lg shadow-red-600/50',
    arrow: '-bottom-[6px] border-r-2 border-b-2',
    arrowBg: '#dc2626',
    arrowBorder: '#ffffff',
  },
  stopped: {
    wrapper: 'life360-bubble-shadow',
    pill: 'border border-white/80 bg-[#0F172A] text-white',
    arrow: '-bottom-[5px] border-r border-b',
    arrowBg: '#0f172a',
    arrowBorder: 'rgba(255, 255, 255, 0.8)',
  },
};

function createManagedMarkerDom(
  vehicle: TrackedVehicleTelemetry,
  showDriverName: boolean,
  onClick: () => void,
): Omit<
  ManagedVehicleMarker,
  'marker' | 'currentLng' | 'currentLat' | 'targetLng' | 'targetLat' | 'rafId'
> {
  // Keep outer button free of CSS transform transitions because MapLibre positions it via inline transform.
  const button = document.createElement('button');
  button.type = 'button';
  button.className =
    'group relative flex h-12 w-12 cursor-pointer items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]';
  button.style.zIndex = '5';
  button.style.touchAction = 'manipulation';
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });

  // Directional heading cone orbiting behind the avatar and strictly under the z-30 speed bubble
  const headingCone = document.createElement('div');
  headingCone.setAttribute('aria-hidden', 'true');
  headingCone.className =
    'pointer-events-none absolute -top-3 left-1/2 z-0 h-5 w-5 -translate-x-1/2 origin-[50%_36px]';
  headingCone.style.display = 'none';
  headingCone.innerHTML =
    '<svg viewBox="0 0 20 20" class="h-5 w-5 drop-shadow"><path d="M10 1 L17 15 L10 11 L3 15 Z" fill="currentColor" stroke="#ffffff" stroke-width="1.5" stroke-linejoin="round"/></svg>';

  // Outer pulse ring for overspeeding alerts
  const pulseRing = document.createElement('span');
  pulseRing.setAttribute('aria-hidden', 'true');
  pulseRing.className =
    'pointer-events-none absolute -inset-1 z-0 animate-ping rounded-full bg-red-500/55';
  pulseRing.style.display = 'none';

  // Floating Life360 Speed Speech Bubble ABOVE the avatar
  const speedBubble = document.createElement('div');
  speedBubble.setAttribute('aria-hidden', 'true');
  speedBubble.className =
    'pointer-events-none absolute bottom-full left-1/2 z-30 mb-2.5 -translate-x-1/2';

  const speedBubbleInner = document.createElement('div');
  speedBubbleInner.className =
    'relative flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-black leading-none tracking-tight';

  const speedBubbleIcon = document.createElement('span');
  speedBubbleIcon.className = 'relative z-10 inline-flex items-center justify-center';

  const speedBubbleText = document.createElement('span');
  speedBubbleText.className = 'relative z-10 tabular-nums';

  const speedBubbleArrow = document.createElement('span');
  speedBubbleArrow.className =
    'pointer-events-none absolute -bottom-[6px] left-1/2 z-0 h-2.5 w-2.5 -translate-x-1/2 rotate-45';

  speedBubbleInner.append(speedBubbleIcon, speedBubbleText, speedBubbleArrow);
  speedBubble.appendChild(speedBubbleInner);

  // Pin wrapper handles hover/selected scale independently of MapLibre's marker positioning transform
  const pinWrap = document.createElement('div');
  pinWrap.className =
    'relative z-10 flex h-11 w-11 items-center justify-center transition-transform duration-150 group-hover:scale-105';

  // Prominent teardrop pin tip underneath the circular avatar matching avatar fill
  const pinTip = document.createElement('span');
  pinTip.setAttribute('aria-hidden', 'true');
  pinTip.className =
    'pointer-events-none absolute -bottom-[4px] left-1/2 -z-10 h-3.5 w-3.5 -translate-x-1/2 rotate-45 rounded-[2px] border-r-[3.5px] border-b-[3.5px] border-white shadow-md';

  // Circular Life360 avatar pin centered on [lng, lat]
  const avatar = document.createElement('div');
  avatar.className =
    'life360-pin-shadow relative z-10 flex h-11 w-11 items-center justify-center rounded-full border-[3.5px] border-white text-xs font-black tracking-tight text-white shadow-2xl transition-transform duration-150 group-active:scale-95';

  const avatarLabel = document.createElement('span');
  avatarLabel.textContent = driverInitials(vehicle, showDriverName);
  avatar.appendChild(avatarLabel);
  pinWrap.append(pinTip, avatar);

  // Compact frosted dark navy identity tag BELOW (label + seats only, never repeats speed)
  const tag = document.createElement('div');
  tag.setAttribute('aria-hidden', 'true');
  tag.className =
    'pointer-events-none absolute top-full left-1/2 z-20 mt-2.5 max-w-[144px] truncate whitespace-nowrap rounded-full border border-white/28 bg-[#0A2540]/92 px-2.5 py-0.5 text-[10px] font-bold leading-tight text-white shadow-md backdrop-blur-md tabular-nums';

  button.append(headingCone, pulseRing, speedBubble, pinWrap, tag);

  return {
    button,
    pinWrap,
    avatar,
    avatarLabel,
    pinTip,
    headingCone,
    pulseRing,
    speedBubble,
    speedBubbleInner,
    speedBubbleIcon,
    speedBubbleText,
    speedBubbleArrow,
    tag,
  };
}

function updateMarkerVisuals(
  managed: ManagedVehicleMarker,
  vehicle: TrackedVehicleTelemetry,
  selected: boolean,
  showDriverName: boolean,
): void {
  const color = stateBadgeBg(vehicle.speedState);
  const bubbleStyle = BUBBLE_STATE_STYLES[vehicle.speedState];
  const isQa = /^TEST-/i.test(vehicle.body_number);
  const speedRounded = vehicle.speedState === 'stopped' ? 0 : Math.round(vehicle.speed ?? 0);
  const shortName = showDriverName ? shortenDriverName(vehicle.driver_name) : null;
  const label = isQa ? `TEST ${vehicle.body_number.replace(/^TEST-/i, '')}` : shortName || vehicle.body_number;
  const ariaLabelSpeed =
    vehicle.speedState === 'stopped' ? 'Stopped (0 km/h)' : `${speedRounded} km/h`;
  const seatsText = `${vehicle.passenger_count ?? 0}/${vehicle.max_capacity ?? 22}`;

  managed.button.setAttribute(
    'aria-label',
    `${label} (${vehicle.plate_number || 'N/A'}) · ${ariaLabelSpeed} · ${seatsText} seats · ${vehicle.corridorPlaceLabel}`,
  );
  managed.button.style.zIndex = selected ? '30' : vehicle.speedState === 'overspeed' ? '20' : '10';

  // Floating speed speech bubble above avatar
  managed.speedBubble.className = `pointer-events-none absolute bottom-full left-1/2 z-30 mb-2.5 -translate-x-1/2 ${bubbleStyle.wrapper}`;
  managed.speedBubbleInner.className = `relative flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-black leading-none tracking-tight ${bubbleStyle.pill}`;
  managed.speedBubbleIcon.innerHTML = speedBubbleIconSvg(vehicle.speedState);
  managed.speedBubbleText.textContent = `${speedRounded} km/h`;
  managed.speedBubbleArrow.className = `pointer-events-none absolute left-1/2 z-0 h-2.5 w-2.5 -translate-x-1/2 rotate-45 ${bubbleStyle.arrow}`;
  managed.speedBubbleArrow.style.backgroundColor = bubbleStyle.arrowBg;
  managed.speedBubbleArrow.style.borderColor = bubbleStyle.arrowBorder;

  // Circular avatar pin & teardrop tip
  managed.pinWrap.className = selected
    ? 'relative z-10 flex h-11 w-11 scale-[1.1] items-center justify-center transition-transform duration-150'
    : 'relative z-10 flex h-11 w-11 items-center justify-center transition-transform duration-150 group-hover:scale-105';
  managed.avatar.style.backgroundColor = color;
  managed.avatar.style.color = vehicle.speedState === 'caution' ? '#0A2540' : '#ffffff';
  managed.avatar.style.boxShadow = selected
    ? '0 0 0 4px rgba(250, 204, 21, 0.8), 0 14px 28px rgba(10, 37, 64, 0.48)'
    : '0 10px 24px rgba(10, 37, 64, 0.36)';
  managed.avatarLabel.textContent = driverInitials(vehicle, showDriverName);
  managed.pinTip.style.backgroundColor = color;

  managed.pulseRing.style.display = vehicle.speedState === 'overspeed' ? 'block' : 'none';

  if (vehicle.headingDeg !== null && vehicle.speedState !== 'stopped') {
    managed.headingCone.style.display = 'block';
    managed.headingCone.style.color = color;
    managed.headingCone.style.transform = `translateX(-50%) rotate(${vehicle.headingDeg}deg)`;
  } else {
    managed.headingCone.style.display = 'none';
  }

  // Compact bottom identity tag (short label + seats only)
  managed.tag.style.borderColor = selected ? '#facc15' : 'rgba(255, 255, 255, 0.28)';
  managed.tag.textContent = `${label} · ${seatsText}`;
}

export function createVehicleMarkerEngine(
  map: maplibregl.Map,
  options: VehicleMarkerEngineOptions,
): {
  sync: (vehicles: readonly TrackedVehicleTelemetry[], selectedId: string | null) => void;
  clear: () => void;
} {
  const markers = new Map<string, ManagedVehicleMarker>();
  const latestData = new Map<string, TrackedVehicleTelemetry>();
  let onSelect = options.onSelect;
  const showDriverName = Boolean(options.showDriverName);

  const cancelAnimation = (managed: ManagedVehicleMarker) => {
    if (managed.rafId !== null) {
      cancelAnimationFrame(managed.rafId);
      managed.rafId = null;
    }
  };

  const animateMarkerTo = (managed: ManagedVehicleMarker, targetLng: number, targetLat: number) => {
    if (Math.abs(targetLng - managed.targetLng) < 1e-6 && Math.abs(targetLat - managed.targetLat) < 1e-6) {
      return;
    }
    managed.targetLng = targetLng;
    managed.targetLat = targetLat;
    cancelAnimation(managed);
    const startLng = managed.currentLng;
    const startLat = managed.currentLat;
    const deltaLng = targetLng - startLng;
    const deltaLat = targetLat - startLat;

    // Skip animation for tiny jitter or large teleport jumps (> ~2.5 km)
    if (Math.abs(deltaLng) < 1e-6 && Math.abs(deltaLat) < 1e-6) return;
    if (Math.abs(deltaLng) > 0.025 || Math.abs(deltaLat) > 0.025) {
      managed.currentLng = targetLng;
      managed.currentLat = targetLat;
      managed.marker.setLngLat([targetLng, targetLat]);
      return;
    }

    const startTime = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / ANIMATION_DURATION_MS);
      // Cubic ease-out for silky Life360 glide
      const eased = 1 - Math.pow(1 - t, 3);
      managed.currentLng = startLng + deltaLng * eased;
      managed.currentLat = startLat + deltaLat * eased;
      managed.marker.setLngLat([managed.currentLng, managed.currentLat]);
      if (t < 1) {
        managed.rafId = requestAnimationFrame(step);
      } else {
        managed.rafId = null;
      }
    };
    managed.rafId = requestAnimationFrame(step);
  };

  const sync = (vehicles: readonly TrackedVehicleTelemetry[], selectedId: string | null) => {
    onSelect = options.onSelect;
    const seen = new Set<string>();

    for (const v of vehicles) {
      if (!Number.isFinite(v.latitude) || !Number.isFinite(v.longitude)) continue;
      seen.add(v.id);
      latestData.set(v.id, v);
      const selected = v.id === selectedId;
      const existing = markers.get(v.id);

      if (existing) {
        updateMarkerVisuals(existing, v, selected, showDriverName);
        animateMarkerTo(existing, v.longitude, v.latitude);
      } else {
        const dom = createManagedMarkerDom(v, showDriverName, () => {
          const current = latestData.get(v.id);
          if (current) onSelect(current);
        });
        const marker = new maplibregl.Marker({
          element: dom.button,
          anchor: 'center',
        })
          .setLngLat([v.longitude, v.latitude])
          .addTo(map);
        const managed: ManagedVehicleMarker = {
          ...dom,
          marker,
          currentLng: v.longitude,
          currentLat: v.latitude,
          targetLng: v.longitude,
          targetLat: v.latitude,
          rafId: null,
        };
        updateMarkerVisuals(managed, v, selected, showDriverName);
        markers.set(v.id, managed);
      }
    }

    for (const [id, managed] of Array.from(markers.entries())) {
      if (!seen.has(id)) {
        cancelAnimation(managed);
        managed.marker.remove();
        markers.delete(id);
        latestData.delete(id);
      }
    }
  };

  const clear = () => {
    for (const managed of markers.values()) {
      cancelAnimation(managed);
      managed.marker.remove();
    }
    markers.clear();
    latestData.clear();
  };

  return { sync, clear };
}

export function syncVehicleTrailLayers(
  map: maplibregl.Map,
  vehicles: readonly TrackedVehicleTelemetry[],
  selectedVehicleId: string | null,
  showTrails: boolean,
): void {
  try {
    if (!map.getStyle()) return;
  } catch {
    return;
  }

  const features: GeoJSON.Feature<GeoJSON.LineString>[] = [];
  if (showTrails) {
    for (const v of vehicles) {
      if (v.trail.length < 2) continue;
      const isSelected = v.id === selectedVehicleId;
      const fc = buildSpeedColoredTrailGeoJson(v.trail);
      for (const f of fc.features) {
        features.push({
          ...f,
          properties: {
            ...f.properties,
            selected: isSelected ? 1 : 0,
            color: speedStateColor((f.properties?.severity as SpeedState) ?? 'cruising'),
          },
        });
      }
    }
  }

  const data: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
    type: 'FeatureCollection',
    features,
  };

  try {
    const existing = map.getSource(TRAIL_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(data);
      return;
    }

    map.addSource(TRAIL_SOURCE_ID, { type: 'geojson', data });
    map.addLayer({
      id: TRAIL_CASING_LAYER_ID,
      type: 'line',
      source: TRAIL_SOURCE_ID,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-width': ['case', ['==', ['get', 'selected'], 1], 7, 4],
        'line-opacity': ['case', ['==', ['get', 'selected'], 1], 0.85, 0.35],
      },
    });
    map.addLayer({
      id: TRAIL_LINE_LAYER_ID,
      type: 'line',
      source: TRAIL_SOURCE_ID,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['case', ['==', ['get', 'selected'], 1], 4.5, 2.5],
        'line-opacity': ['case', ['==', ['get', 'selected'], 1], 0.95, 0.55],
      },
    });
  } catch {
    // Ignore transient style reload races; caller re-invokes on style.load.
  }
}

export function syncAccuracyCircleLayer(
  map: maplibregl.Map,
  selectedVehicle: TrackedVehicleTelemetry | null,
  isDark = false,
): void {
  try {
    if (!map.getStyle()) return;
  } catch {
    return;
  }

  const fillColor = isDark ? '#facc15' : '#1e3a8a';
  const fillOpacity = isDark ? 0.14 : 0.13;
  const lineColor = isDark ? '#facc15' : '#0a2540';
  const lineOpacity = isDark ? 0.6 : 0.55;

  const data: GeoJSON.FeatureCollection<GeoJSON.Polygon> = {
    type: 'FeatureCollection',
    features:
      selectedVehicle &&
      Number.isFinite(selectedVehicle.latitude) &&
      Number.isFinite(selectedVehicle.longitude)
        ? [buildAccuracyCircleGeoJson(selectedVehicle, selectedVehicle.accuracy, 36)]
        : [],
  };

  try {
    const existing = map.getSource(ACCURACY_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (existing) {
      existing.setData(data);
      if (map.getLayer(ACCURACY_FILL_LAYER_ID)) {
        map.setPaintProperty(ACCURACY_FILL_LAYER_ID, 'fill-color', fillColor);
        map.setPaintProperty(ACCURACY_FILL_LAYER_ID, 'fill-opacity', fillOpacity);
      }
      if (map.getLayer(ACCURACY_LINE_LAYER_ID)) {
        map.setPaintProperty(ACCURACY_LINE_LAYER_ID, 'line-color', lineColor);
        map.setPaintProperty(ACCURACY_LINE_LAYER_ID, 'line-opacity', lineOpacity);
      }
      return;
    }

    map.addSource(ACCURACY_SOURCE_ID, { type: 'geojson', data });
    map.addLayer({
      id: ACCURACY_FILL_LAYER_ID,
      type: 'fill',
      source: ACCURACY_SOURCE_ID,
      paint: {
        'fill-color': fillColor,
        'fill-opacity': fillOpacity,
      },
    });
    map.addLayer({
      id: ACCURACY_LINE_LAYER_ID,
      type: 'line',
      source: ACCURACY_SOURCE_ID,
      paint: {
        'line-color': lineColor,
        'line-width': 1.5,
        'line-opacity': lineOpacity,
      },
    });
  } catch {
    // Ignore transient style reload races; caller re-invokes on style.load.
  }
}
