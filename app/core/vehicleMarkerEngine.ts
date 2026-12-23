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
      return '#D97706';
    case 'cruising':
      return '#059669';
    default:
      return '#475569';
  }
}

function speedBubbleIconSvg(state: SpeedState): string {
  switch (state) {
    case 'overspeed':
      return '<svg viewBox="0 0 12 12" class="h-3 w-3 shrink-0" aria-hidden="true"><path d="M6.8 1L2.5 6.8h3l-.3 4.2 4.3-5.8h-3L6.8 1z" fill="currentColor"/></svg>';
    case 'caution':
      return '<svg viewBox="0 0 12 12" class="h-2.5 w-2.5 shrink-0" aria-hidden="true"><path d="M6 1.2l4.8 9H1.2L6 1.2z" fill="currentColor"/></svg>';
    case 'cruising':
      return '<svg viewBox="0 0 10 10" class="h-2 w-2 shrink-0" aria-hidden="true"><circle cx="5" cy="5" r="4" fill="#10B981"/></svg>';
    default:
      return '<svg viewBox="0 0 10 10" class="h-2 w-2 shrink-0" aria-hidden="true"><rect x="2" y="2" width="6" height="6" rx="1.5" fill="#94A3B8"/></svg>';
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
    pill: 'border-2 border-emerald-500 bg-white text-slate-900',
    arrow: '-bottom-[6px] border-r-2 border-b-2',
    arrowBg: '#ffffff',
    arrowBorder: '#10b981',
  },
  caution: {
    wrapper: 'life360-bubble-shadow',
    pill: 'border-2 border-white bg-amber-400 text-slate-950',
    arrow: '-bottom-[6px] border-r-2 border-b-2',
    arrowBg: '#fbbf24',
    arrowBorder: '#ffffff',
  },
  overspeed: {
    wrapper: 'life360-bubble-shadow-alert',
    pill: 'border-2 border-white bg-red-600 text-white shadow-lg shadow-red-600/45',
    arrow: '-bottom-[6px] border-r-2 border-b-2',
    arrowBg: '#dc2626',
    arrowBorder: '#ffffff',
  },
  stopped: {
    wrapper: 'life360-bubble-shadow',
    pill: 'border border-white/80 bg-slate-800 text-slate-100',
    arrow: '-bottom-[5px] border-r border-b',
    arrowBg: '#1e293b',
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
    'group relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';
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
    'pointer-events-none absolute -top-3 left-1/2 z-0 h-5 w-5 -translate-x-1/2 origin-[50%_34px]';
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
    'relative flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-extrabold leading-none tracking-tight';

  const speedBubbleIcon = document.createElement('span');
  speedBubbleIcon.className = 'relative z-10 inline-flex items-center justify-center';

  const speedBubbleText = document.createElement('span');
  speedBubbleText.className = 'relative z-10 tabular-nums';

  const speedBubbleArrow = document.createElement('span');
  speedBubbleArrow.className =
    'pointer-events-none absolute -bottom-1 left-1/2 z-0 h-2 w-2 -translate-x-1/2 rotate-45';

  speedBubbleInner.append(speedBubbleIcon, speedBubbleText, speedBubbleArrow);
  speedBubble.appendChild(speedBubbleInner);

  // Pin wrapper handles hover/selected scale independently of MapLibre's marker positioning transform
  const pinWrap = document.createElement('div');
  pinWrap.className =
    'relative z-10 flex h-10 w-10 items-center justify-center transition-transform duration-150 group-hover:scale-105';

  // Subtle teardrop pin tip at the bottom of the circle matching avatar fill
  const pinTip = document.createElement('span');
  pinTip.setAttribute('aria-hidden', 'true');
  pinTip.className =
    'pointer-events-none absolute -bottom-[3px] left-1/2 -z-10 h-3 w-3 -translate-x-1/2 rotate-45 rounded-[2px] border-r-[3px] border-b-[3px] border-white shadow-md';

  // Circular Life360 avatar pin centered on [lng, lat]
  const avatar = document.createElement('div');
  avatar.className =
    'relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-white text-[11px] font-black tracking-tight text-white shadow-xl transition-transform duration-150 group-active:scale-95';

  const avatarLabel = document.createElement('span');
  avatarLabel.textContent = driverInitials(vehicle, showDriverName);
  avatar.appendChild(avatarLabel);
  pinWrap.append(pinTip, avatar);

  // Compact frosted dark identity tag BELOW (label + seats only, never repeats speed)
  const tag = document.createElement('div');
  tag.setAttribute('aria-hidden', 'true');
  tag.className =
    'pointer-events-none absolute top-full left-1/2 z-20 mt-2 max-w-[136px] truncate whitespace-nowrap rounded-full border border-white/25 bg-slate-900/90 px-2 py-0.5 text-[10px] font-bold leading-tight text-white shadow-md backdrop-blur-md tabular-nums';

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
  managed.speedBubbleInner.className = `relative flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-extrabold leading-none tracking-tight ${bubbleStyle.pill}`;
  managed.speedBubbleIcon.innerHTML = speedBubbleIconSvg(vehicle.speedState);
  managed.speedBubbleText.textContent = `${speedRounded} km/h`;
  managed.speedBubbleArrow.className = `pointer-events-none absolute left-1/2 z-0 h-2 w-2 -translate-x-1/2 rotate-45 ${bubbleStyle.arrow}`;
  managed.speedBubbleArrow.style.backgroundColor = bubbleStyle.arrowBg;
  managed.speedBubbleArrow.style.borderColor = bubbleStyle.arrowBorder;

  // Circular avatar pin & teardrop tip
  managed.pinWrap.className = selected
    ? 'relative z-10 flex h-10 w-10 scale-[1.1] items-center justify-center transition-transform duration-150'
    : 'relative z-10 flex h-10 w-10 items-center justify-center transition-transform duration-150 group-hover:scale-105';
  managed.avatar.style.backgroundColor = color;
  managed.avatar.style.boxShadow = selected
    ? '0 0 0 4px rgba(56, 189, 248, 0.55), 0 10px 22px rgba(15, 23, 42, 0.4)'
    : '0 8px 18px rgba(15, 23, 42, 0.32)';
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
  managed.tag.style.borderColor = selected ? '#38bdf8' : 'rgba(255, 255, 255, 0.25)';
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
): void {
  try {
    if (!map.getStyle()) return;
  } catch {
    return;
  }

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
      return;
    }

    map.addSource(ACCURACY_SOURCE_ID, { type: 'geojson', data });
    map.addLayer({
      id: ACCURACY_FILL_LAYER_ID,
      type: 'fill',
      source: ACCURACY_SOURCE_ID,
      paint: {
        'fill-color': '#0284c7',
        'fill-opacity': 0.16,
      },
    });
    map.addLayer({
      id: ACCURACY_LINE_LAYER_ID,
      type: 'line',
      source: ACCURACY_SOURCE_ID,
      paint: {
        'line-color': '#0284c7',
        'line-width': 1.5,
        'line-opacity': 0.55,
      },
    });
  } catch {
    // Ignore transient style reload races; caller re-invokes on style.load.
  }
}
