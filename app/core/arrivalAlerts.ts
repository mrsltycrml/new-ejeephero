import { computeVehicleEtaMinutes, haversineMeters } from './transitMath.ts';
import type { GeoPoint, GpsFix, LangCode, LiveVehicle, StopRecord } from './types.ts';

export type ArrivalWatch =
  | {
      kind: 'board_stop';
      stopId: string;
      stopName: string;
      thresholdMinutes: number;
      createdAt: number;
    }
  | {
      kind: 'alight_stop';
      stopId: string;
      stopName: string;
      radiusMeters: number;
      createdAt: number;
    };

export interface ArrivalWatchEvaluation {
  triggered: boolean;
  titleEn: string;
  titleFil: string;
  detailEn: string;
  detailFil: string;
  etaMinutes?: number | null;
  distanceMeters?: number | null;
  matchingVehicleId?: string | null;
}

export function evaluateArrivalWatch(
  watch: ArrivalWatch,
  vehicles: readonly LiveVehicle[],
  stops: readonly StopRecord[],
  routeCoords: readonly GeoPoint[],
  userGps: GpsFix | null,
  nowMs = Date.now(),
): ArrivalWatchEvaluation {
  const targetStop = stops.find((s) => s.id === watch.stopId);
  if (!targetStop) {
    return {
      triggered: false,
      titleEn: 'Stop not found',
      titleFil: 'Hindi nahanap ang sakayan',
      detailEn: `Unable to locate ${watch.stopName}.`,
      detailFil: `Hindi matagpuan ang ${watch.stopName}.`,
    };
  }

  if (watch.kind === 'alight_stop') {
    if (!userGps) {
      return {
        triggered: false,
        titleEn: 'Drop-off Alarm Armed',
        titleFil: 'Naka-arm ang Drop-off Alarm',
        detailEn: `Waiting for GPS lock to alert within ${watch.radiusMeters} m of ${watch.stopName}.`,
        detailFil: `Naghihintay ng GPS para mag-alerto sa loob ng ${watch.radiusMeters} m mula sa ${watch.stopName}.`,
      };
    }
    const dist = Math.round(haversineMeters(userGps, targetStop));
    if (dist <= watch.radiusMeters) {
      return {
        triggered: true,
        distanceMeters: dist,
        titleEn: `Approaching ${watch.stopName}`,
        titleFil: `Malapit na sa ${watch.stopName}`,
        detailEn: `You are ${dist} m away — get ready to alight safely at the designated stop.`,
        detailFil: `Nasa ${dist} m na lang — humanda nang bumaba sa opisyal na hintuan.`,
      };
    }
    return {
      triggered: false,
      distanceMeters: dist,
      titleEn: 'Drop-off Alarm Active',
      titleFil: 'Aktibo ang Drop-off Alarm',
      detailEn: `${dist} m remaining to ${watch.stopName}.`,
      detailFil: `${dist} m pa patungong ${watch.stopName}.`,
    };
  }

  // kind === 'board_stop'
  const hasCorridor = routeCoords.length >= 2;
  const freshMatchingVehicles = vehicles.filter((v) => {
    if (targetStop.route_id && v.route_id && v.route_id !== targetStop.route_id) {
      return false;
    }
    if (v.recorded_at) {
      const recordedMs = Date.parse(v.recorded_at);
      if (Number.isFinite(recordedMs) && nowMs - recordedMs > 45_000) {
        return false;
      }
    }
    return true;
  });

  if (freshMatchingVehicles.length === 0) {
    return {
      triggered: false,
      titleEn: 'Arrival Alert Armed',
      titleFil: 'Naka-arm ang Arrival Alert',
      detailEn: `Waiting for a live e-jeep heading to ${watch.stopName}.`,
      detailFil: `Naghihintay ng live na e-jeep patungong ${watch.stopName}.`,
    };
  }

  let best: { vehicle: LiveVehicle; eta: number | null; dist: number } | null = null;
  for (const v of freshMatchingVehicles) {
    const eta = computeVehicleEtaMinutes(v, targetStop, hasCorridor ? [...routeCoords] : undefined);
    // On a defined directional corridor, ignore units that have already passed the stop.
    if (hasCorridor && eta === null) continue;
    const dist = haversineMeters(v, targetStop);
    if (!best) {
      best = { vehicle: v, eta, dist };
      continue;
    }
    if (eta !== null && best.eta === null) {
      best = { vehicle: v, eta, dist };
      continue;
    }
    if (eta === null && best.eta !== null) continue;
    const currScore = eta ?? (dist / 1000) * 4;
    const bestScore = best.eta ?? (best.dist / 1000) * 4;
    if (currScore < bestScore) {
      best = { vehicle: v, eta, dist };
    }
  }

  const shouldTrigger = hasCorridor
    ? Boolean(best && best.eta !== null && best.eta <= watch.thresholdMinutes)
    : Boolean(best && ((best.eta !== null && best.eta <= watch.thresholdMinutes) || best.dist <= 250));

  if (shouldTrigger && best) {
    const distRounded = Math.round(best.dist);
    const etaLabel = best.eta !== null ? `~${best.eta} min` : `${distRounded} m`;
    return {
      triggered: true,
      etaMinutes: best.eta,
      distanceMeters: distRounded,
      matchingVehicleId: best.vehicle.id,
      titleEn: `${best.vehicle.body_number} arriving at ${watch.stopName}`,
      titleFil: `Parating na ang ${best.vehicle.body_number} sa ${watch.stopName}`,
      detailEn: `Estimated ${etaLabel} away (${Math.round(best.vehicle.speed ?? 0)} km/h). Head to the boarding bay now.`,
      detailFil: `Tinatayang ${etaLabel} (${Math.round(best.vehicle.speed ?? 0)} km/h). Pumunta na sa sakayan.`,
    };
  }

  return {
    triggered: false,
    etaMinutes: best?.eta ?? null,
    distanceMeters: best ? Math.round(best.dist) : null,
    matchingVehicleId: best?.vehicle.id ?? null,
    titleEn: 'Arrival Alert Armed',
    titleFil: 'Naka-arm ang Arrival Alert',
    detailEn: best?.eta != null
      ? `Nearest unit ${best.vehicle.body_number} is ~${best.eta} min from ${watch.stopName}.`
      : `Monitoring live units for ${watch.stopName}.`,
    detailFil: best?.eta != null
      ? `Pinakamalapit: ${best.vehicle.body_number} (~${best.eta} min mula sa ${watch.stopName}).`
      : `Binabantayan ang mga live unit para sa ${watch.stopName}.`,
  };
}

export function getUnitDeepLink(
  bodyNumber: string,
  portal: 'commuter' | 'supervisor' = 'commuter',
  origin = 'https://ejeephero.carlosbusuego15.workers.dev',
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const path = portal === 'supervisor' ? '/supervisor' : '/';
  return `${cleanOrigin}${path}?unit=${encodeURIComponent(bodyNumber.trim().toUpperCase())}`;
}

export function parseUnitQueryParam(search: string): string | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
    const val = params.get('unit');
    if (!val) return null;
    const cleaned = val.trim().toUpperCase();
    return cleaned.length > 0 ? cleaned.slice(0, 32) : null;
  } catch {
    return null;
  }
}

export function buildShareableTripMessage(params: {
  bodyNumber: string;
  plateNumber: string;
  speedKph: number;
  exactLocation: string;
  latitude: number;
  longitude: number;
  etaMinutes?: number | null;
  origin?: string;
  lang: LangCode;
}): { title: string; text: string; url: string } {
  const url = getUnitDeepLink(
    params.bodyNumber,
    'commuter',
    params.origin || 'https://ejeephero.carlosbusuego15.workers.dev',
  );
  const mapsUrl = `https://www.google.com/maps?q=${params.latitude.toFixed(6)},${params.longitude.toFixed(6)}`;
  const speedText = `${Math.max(0, params.speedKph).toFixed(1)} km/h`;
  const etaPart =
    params.etaMinutes !== undefined && params.etaMinutes !== null
      ? params.lang === 'fil'
        ? ` · ETA ~${params.etaMinutes} min`
        : ` · ETA ~${params.etaMinutes} min`
      : '';

  const title =
    params.lang === 'fil'
      ? `Live E-Jeep: ${params.bodyNumber}`
      : `Live E-Jeep: ${params.bodyNumber}`;

  const text =
    params.lang === 'fil'
      ? [
          `EjeepHero Live Trip — ${params.bodyNumber} (Plaka: ${params.plateNumber})`,
          `Bilis: ${speedText}${etaPart}`,
          `Lokasyon: ${params.exactLocation}`,
          `Mapa: ${mapsUrl}`,
          `Live Link: ${url}`,
        ].join('\n')
      : [
          `EjeepHero Live Trip — ${params.bodyNumber} (Plate: ${params.plateNumber})`,
          `Speed: ${speedText}${etaPart}`,
          `Location: ${params.exactLocation}`,
          `Map: ${mapsUrl}`,
          `Live Link: ${url}`,
        ].join('\n');

  return { title, text, url };
}
