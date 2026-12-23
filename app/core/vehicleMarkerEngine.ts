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
  avatar: HTMLDivElement;
  avatarLabel: HTMLSpanElement;
  headingCone: HTMLDivElement;
  pulseRing: HTMLSpanElement;
  pill: HTMLDivElement;
  pillTitle: HTMLSpanElement;
  pillSpeed: HTMLSpanElement;
  pillOcc: HTMLSpanElement;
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

function createManagedMarkerDom(
  vehicle: TrackedVehicleTelemetry,
  showDriverName: boolean,
  onClick: () => void,
): Omit<ManagedVehicleMarker, 'marker' | 'currentLng' | 'currentLat' | 'targetLng' | 'targetLat' | 'rafId'> {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'group relative flex h-10 w-10 cursor-pointer items-center justify-center focus:outline-none';
  button.style.zIndex = '5';
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });

  // Directional heading cone behind avatar
  const headingCone = document.createElement('div');
  headingCone.setAttribute('aria-hidden', 'true');
  headingCone.className = 'pointer-events-none absolute -top-3.5 left-1/2 h-5 w-5 -translate-x-1/2 origin-[50%_34px]';
  headingCone.style.display = 'none';
  headingCone.innerHTML =
    '<svg viewBox="0 0 20 20" class="h-5 w-5 drop-shadow"><path d="M10 1 L17 15 L10 11 L3 15 Z" fill="currentColor" stroke="#ffffff" stroke-width="1.5" stroke-linejoin="round"/></svg>';

  // Outer pulse ring for overspeeding alerts
  const pulseRing = document.createElement('span');
  pulseRing.setAttribute('aria-hidden', 'true');
  pulseRing.className = 'pointer-events-none absolute -inset-1.5 animate-ping rounded-full bg-red-500/55';
  pulseRing.style.display = 'none';

  // Circular Life360-style pin avatar centered exactly on [lng, lat]
  const avatar = document.createElement('div');
  avatar.className =
    'relative z-10 flex h-9 w-9 items-center justify-center rounded-full border-2 border-white text-[11px] font-black tracking-tight text-white shadow-lg transition-transform duration-150 group-hover:scale-105';

  const avatarLabel = document.createElement('span');
  avatarLabel.textContent = driverInitials(vehicle, showDriverName);
  avatar.appendChild(avatarLabel);

  // Floating speed & identity pill anchored directly underneath the avatar
  const pill = document.createElement('div');
  pill.className =
    'pointer-events-none absolute top-full left-1/2 z-20 mt-1 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-white/80 bg-slate-900/92 px-2 py-0.5 text-[10px] font-bold text-white shadow-md backdrop-blur-xs';

  const pillTitle = document.createElement('span');
  pillTitle.className = 'max-w-[92px] truncate';

  const pillSpeed = document.createElement('span');
  pillSpeed.className = 'rounded px-1 tabular-nums';

  const pillOcc = document.createElement('span');
  pillOcc.className = 'text-slate-300 tabular-nums';

  pill.append(pillTitle, pillSpeed, pillOcc);
  button.append(headingCone, pulseRing, avatar, pill);

  return {
    button,
    avatar,
    avatarLabel,
    headingCone,
    pulseRing,
    pill,
    pillTitle,
    pillSpeed,
    pillOcc,
  };
}

function updateMarkerVisuals(
  managed: ManagedVehicleMarker,
  vehicle: TrackedVehicleTelemetry,
  selected: boolean,
  showDriverName: boolean,
): void {
  const color = stateBadgeBg(vehicle.speedState);
  const isQa = /^TEST-/i.test(vehicle.body_number);
  const speedRounded = Math.round(vehicle.speed ?? 0);
  const shortName = showDriverName ? shortenDriverName(vehicle.driver_name) : null;
  const label = isQa ? `[TEST] ${vehicle.body_number}` : shortName || vehicle.body_number;
  const speedText = vehicle.speedState === 'stopped' ? 'Stopped' : `${speedRounded} km/h`;

  managed.button.setAttribute(
    'aria-label',
    `${label} (${vehicle.plate_number}) · ${speedText} · ${vehicle.corridorPlaceLabel}`,
  );
  managed.button.style.zIndex = selected ? '30' : vehicle.speedState === 'overspeed' ? '20' : '10';

  managed.avatar.style.backgroundColor = color;
  managed.avatar.style.boxShadow = selected
    ? '0 0 0 4px rgba(0, 102, 204, 0.5), 0 8px 18px rgba(15, 23, 42, 0.35)'
    : '0 6px 14px rgba(15, 23, 42, 0.28)';
  managed.avatar.style.transform = selected ? 'scale(1.12)' : 'scale(1)';
  managed.avatarLabel.textContent = driverInitials(vehicle, showDriverName);

  managed.pulseRing.style.display = vehicle.speedState === 'overspeed' ? 'block' : 'none';

  if (vehicle.headingDeg !== null && vehicle.speedState !== 'stopped') {
    managed.headingCone.style.display = 'block';
    managed.headingCone.style.color = color;
    managed.headingCone.style.transform = `translateX(-50%) rotate(${vehicle.headingDeg}deg)`;
  } else {
    managed.headingCone.style.display = 'none';
  }

  managed.pill.style.borderColor = selected ? '#38bdf8' : 'rgba(255,255,255,0.8)';
  managed.pillTitle.textContent = label;
  managed.pillSpeed.textContent = speedText;
  managed.pillSpeed.style.backgroundColor = color;
  managed.pillSpeed.style.color = '#ffffff';
  managed.pillOcc.textContent = `${vehicle.passenger_count ?? 0}/${vehicle.max_capacity ?? 22}`;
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
