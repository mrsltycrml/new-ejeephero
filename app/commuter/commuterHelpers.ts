import type {
  FareMatrixRecord,
  GeoPoint,
  GpsFix,
  LangCode,
  LiveVehicle,
  RouteRecord,
  StopRecord,
} from '../core/types.ts';
import type { MakatiWeatherSnapshot } from '../core/weatherAdvisory.ts';
import { describeCorridorLocation } from '../core/liveTracking.ts';
import {
  MAKATI_HOTLINES,
  SEPT_2026_FALLBACK_BRACKETS,
  calculateLtfrbFare,
  computeVehicleEtaMinutes,
  findWalkAndSaveTip,
  haversineMeters,
  routeDistanceBetweenPointsKm,
} from '../core/transitMath.ts';

export const ROUTE1_ID = '550e8400-e29b-41d4-a716-446655440000';
export const ROUTE1_OPERATING_HOURS = '4:00 AM – 12:00 MN';
export const ROUTE1_EFFECTIVE_DATE = '2026-09-28';
export const ROUTE1_DEFAULT_DISTANCE_KM = 5.0;

/** Verified OSM-snapped Makati Route 1 reference polyline (MRT Buendia <-> Maysilo Circle). */
export const ROUTE1_FALLBACK_COORDS: GeoPoint[] = [
  { latitude: 14.555717, longitude: 121.0353314 },
  { latitude: 14.5573644, longitude: 121.0338713 },
  { latitude: 14.5599051, longitude: 121.0315291 },
  { latitude: 14.5616051, longitude: 121.0291622 },
  { latitude: 14.5628661, longitude: 121.0222873 },
  { latitude: 14.5653712, longitude: 121.02307 },
  { latitude: 14.5666495, longitude: 121.0235811 },
  { latitude: 14.5653383, longitude: 121.0271051 },
  { latitude: 14.5644399, longitude: 121.0293216 },
  { latitude: 14.5674117, longitude: 121.0307181 },
  { latitude: 14.5699542, longitude: 121.032167 },
  { latitude: 14.5725629, longitude: 121.0289924 },
  { latitude: 14.5751629, longitude: 121.0316236 },
  { latitude: 14.5767939, longitude: 121.0331371 },
];

export const ROUTE1_FALLBACK_STOPS: StopRecord[] = [
  {
    id: 'fallback-stop-buendia',
    route_id: ROUTE1_ID,
    name: 'MRT Buendia / Zodiac Street',
    latitude: 14.555717,
    longitude: 121.0353314,
    sequence_order: 1,
    geofence_radius_meters: 45,
    passenger_use: 'both',
  },
  {
    id: 'fallback-stop-maysilo',
    route_id: ROUTE1_ID,
    name: 'Maysilo Circle / Mandaluyong City Hall',
    latitude: 14.5767939,
    longitude: 121.0331371,
    sequence_order: 2,
    geofence_radius_meters: 50,
    passenger_use: 'both',
  },
];

/** Old pre-Sept 28, 2026 LTFRB Modern PUJ rates derived from SEPT_2026_FALLBACK_BRACKETS (single source of truth). */
export function getOldLtfrbRate(km: number): { regular: number; discounted: number } | null {
  const targetKm = Math.round(km);
  const bracket = SEPT_2026_FALLBACK_BRACKETS.find((b) => b.up_to_km === targetKm);
  if (!bracket) return null;
  return {
    regular: Number(bracket.old_regular ?? bracket.oldRegular ?? 15),
    discounted: Number(bracket.old_discounted ?? bracket.oldDiscounted ?? 12),
  };
}

export function formatPhp(value: number): string {
  return `₱${value.toFixed(2)}`;
}

export function formatMeters(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '0\u00A0m';
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)}\u00A0km`;
  return `${Math.round(meters)}\u00A0m`;
}

export function formatWalkMeters(meters: number): string {
  return `${Math.max(1, Math.round(meters))}\u00A0m`;
}

export { createUuid } from '../core/liveTracking.ts';

export function extractRouteCoords(
  route: RouteRecord | undefined | null,
  routeStops?: readonly StopRecord[],
): GeoPoint[] {
  const raw = route?.coordinates;
  if (Array.isArray(raw) && raw.length >= 2) {
    const parsed: GeoPoint[] = [];
    for (const item of raw) {
      if (Array.isArray(item) && item.length >= 2) {
        const lng = Number(item[0]);
        const lat = Number(item[1]);
        if (Number.isFinite(lat) && Number.isFinite(lng)) parsed.push({ latitude: lat, longitude: lng });
      } else if (item && typeof item === 'object') {
        const obj = item as { latitude?: unknown; longitude?: unknown; lat?: unknown; lng?: unknown };
        const lat = Number(obj.latitude ?? obj.lat);
        const lng = Number(obj.longitude ?? obj.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng)) parsed.push({ latitude: lat, longitude: lng });
      }
    }
    if (parsed.length >= 2) return parsed;
  }
  if (!route || route.id === ROUTE1_ID) return ROUTE1_FALLBACK_COORDS;
  if (routeStops && routeStops.length >= 2) {
    return [...routeStops]
      .filter((s) => Number.isFinite(s.latitude) && Number.isFinite(s.longitude))
      .sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0))
      .map((s) => ({ latitude: s.latitude, longitude: s.longitude }));
  }
  return [];
}

export function pickDefaultEndpoints(stops: StopRecord[], gps: GpsFix | null): { origin: StopRecord; dest: StopRecord } {
  const list = stops.length >= 2 ? stops : ROUTE1_FALLBACK_STOPS;
  const buendia = list.find((s) => /buendia|zodiac/i.test(s.name)) ?? list[0];
  const maysilo =
    list.find((s) => /maysilo/i.test(s.name)) ??
    list.find((s) => /city\s*hall/i.test(s.name)) ??
    list[list.length - 1];
  const defaultDest = maysilo.id !== buendia.id ? maysilo : list[list.length - 1];

  if (gps) {
    const boarding = list.filter((s) => !s.passenger_use || s.passenger_use === 'board' || s.passenger_use === 'both');
    const pool = boarding.length ? boarding : list;
    let nearest = pool[0];
    let minMeters = Infinity;
    for (const stop of pool) {
      const d = haversineMeters(gps, stop);
      if (d < minMeters) {
        minMeters = d;
        nearest = stop;
      }
    }
    if (minMeters <= 5000) {
      const dest = nearest.id === defaultDest.id ? buendia : defaultDest;
      return { origin: nearest, dest };
    }
  }
  return { origin: buendia, dest: defaultDest };
}

function matchMentionedStops(question: string, stops: readonly StopRecord[]): StopRecord[] {
  const q = question.toLowerCase();
  const matches: Array<{ stop: StopRecord; index: number }> = [];
  for (const stop of stops) {
    const tokens = stop.name
      .toLowerCase()
      .split(/[/,()–-]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 4 && !/^(street|circle|avenue|station|terminal|stop|hall|city|mandaluyong|makati)$/.test(t));
    // Also match compound recognizable keywords
    const extra: string[] = [];
    if (/buendia|zodiac/i.test(stop.name)) extra.push('buendia', 'zodiac');
    if (/maysilo|city\s*hall/i.test(stop.name)) extra.push('maysilo', 'city hall');
    if (/makati\s*ave/i.test(stop.name)) extra.push('makati ave');
    if (/kalayaan/i.test(stop.name)) extra.push('kalayaan');
    if (/jp\s*rizal|j\.?p\.?\s*rizal/i.test(stop.name)) extra.push('jp rizal', 'rizal');
    if (/jupiter/i.test(stop.name)) extra.push('jupiter');
    if (/ayala/i.test(stop.name)) extra.push('ayala');
    if (/circuit|hippodrome/i.test(stop.name)) extra.push('circuit', 'hippodrome');

    let bestIndex = -1;
    for (const term of [...tokens, ...extra]) {
      const idx = q.indexOf(term);
      if (idx !== -1 && (bestIndex === -1 || idx < bestIndex)) {
        bestIndex = idx;
      }
    }
    if (bestIndex !== -1) {
      matches.push({ stop, index: bestIndex });
    }
  }
  return matches.sort((a, b) => a.index - b.index).map((m) => m.stop);
}

export type HeroBotAction = 'map' | 'fare' | 'sos' | 'call_911';

export function inferHeroBotActions(text: string): HeroBotAction[] {
  const q = text.toLowerCase();
  if (/\b(sos|emergency|tulong|saklolo|accident|aksidente|hotlines?|police|pulis|ambulance|ambulansya|rescue|fire|911)\b/.test(q)) {
    return ['sos', 'call_911'];
  }
  if (/\b(fares?|pamasahe|magkano|walk\s*(?:&|and|to)?\s*save|tipid|lakad|saver|discounts?|student|senior|pwd|ltfrb|matrix)\b/.test(q)) {
    return ['fare', 'map'];
  }
  if (/\b(where|nasaan|nearest|pinakamalapit|closest|stops?|sakayan|loading|live|jeeps?|e-?jeeps?|eta|next|susunod|darating|route|hours?|oras|schedule)\b/.test(q)) {
    return ['map'];
  }
  return [];
}

export function buildLocalHeroBotReply(params: {
  question: string;
  lang: LangCode;
  stops: StopRecord[];
  vehicles: LiveVehicle[];
  fareMatrix: FareMatrixRecord | null;
  routeCoords: GeoPoint[];
  gps: GpsFix | null;
  weather?: MakatiWeatherSnapshot | null;
}): string {
  const { question, lang, stops, vehicles, fareMatrix, routeCoords, gps, weather } = params;
  const q = question.toLowerCase();
  const isFil = lang === 'fil';
  const stopPool = stops.length ? stops : ROUTE1_FALLBACK_STOPS;

  // 1. SOS / Emergency hotlines
  if (/sos|emergency|accident|aksidente|hotline|tulong|police|pulis|ambulance|ambulansya|rescue|fire|911/.test(q)) {
    const cmd = MAKATI_HOTLINES.find((h) => h.id === 'makati-command')?.number ?? '(02) 8870-1923';
    const police = MAKATI_HOTLINES.find((h) => h.id === 'makati-police')?.number ?? '(02) 8899-9014';
    const osmak = MAKATI_HOTLINES.find((h) => h.id === 'osmak')?.number ?? '(02) 8882-6316';
    return isFil
      ? `Pindutin ang pulang SOS (kanang itaas) para sa 5s alerto + SMS.\n• 911 · Makati Cmd: ${cmd}\n• Police: ${police} · OsMak: ${osmak}`
      : `Tap red SOS (top-right) for a 5s Ops alert + SMS.\n• 911 · Makati Cmd: ${cmd}\n• Police: ${police} · OsMak: ${osmak}`;
  }

  // 2. Account & Driver / Supervisor portal help
  if (
    /\b(account|login|log\s*in|sign\s*in|sign\s*up|register|password|forgot|reset\s*password|profile|delete\s*account)\b/.test(q) ||
    /\b(supervisor\s*(?:approval|portal|ops)|driver\s*(?:portal|account|login|approval|signup|sign\s*up|register|apply))\b/.test(q)
  ) {
    return isFil
      ? 'Account at Portal:\n• Commuter/Driver: /login (reset, pangalan, delete)\n• Driver shift: /driver (kailangan ng supervisor approval)'
      : 'Account & Portals:\n• Commuter/Driver: /login (reset, name, delete)\n• Driver shift: /driver (supervisor approval required)';
  }

  // 3. Live Makati weather & commute tips
  if (/weather|rain|ulan|panahon|init|heat|storm|bagyo|temp|humid/.test(q)) {
    if (!weather) {
      return isFil
        ? 'Hindi pa ma-load ang weather sa Makati ngayon.\nMagdala ng payong at maghintay sa may silong na sakayan.'
        : 'Live Makati weather unavailable right now.\nWait at covered official e-Sakay stops if raining.';
    }
    const tip = isFil ? weather.commuterTipFil : weather.commuterTipEn;
    return isFil
      ? `Makati: ${Math.round(weather.tempC)}°C · ${weather.conditionLabel} (parang ${Math.round(weather.feelsLikeC)}°C, ${weather.humidityPct}% RH)\n${tip}`
      : `Makati: ${Math.round(weather.tempC)}°C · ${weather.conditionLabel} (feels ${Math.round(weather.feelsLikeC)}°C, ${weather.humidityPct}% RH)\n${tip}`;
  }

  // 4. Live driver location, speed, open seats & ETA
  if (/where|nasaan|speed|bilis|fast|seat|bakante|puno|full|occup|eta|next|kailan|darating|live|jeep|bus|unit/.test(q)) {
    if (!vehicles.length) {
      return isFil
        ? `Walang live e-jeep sa Route 1 ngayon.\nOras: ${ROUTE1_OPERATING_HOURS}.`
        : `0 live e-jeeps on Route 1 right now.\nHours: ${ROUTE1_OPERATING_HOURS}.`;
    }
    const targetStop = gps
      ? [...stopPool].sort((a, b) => haversineMeters(gps, a) - haversineMeters(gps, b))[0]
      : stopPool[0];
    const details = vehicles
      .map((v) => ({
        v,
        mins: computeVehicleEtaMinutes(v, targetStop, routeCoords),
        loc: describeCorridorLocation(v, stopPool),
        seats: Math.max(0, (v.max_capacity || 22) - (v.passenger_count || 0)),
      }))
      .sort((a, b) => (a.mins ?? 999) - (b.mins ?? 999));

    const unitLines = details.slice(0, 2).map(({ v, mins, loc, seats }) => {
      const spd = Math.round(v.speed ?? 0);
      const etaTxt = mins != null ? `~${mins}m` : (isFil ? 'live' : 'live');
      const seatTxt = seats === 0 ? (isFil ? 'puno' : 'full') : `${seats} ${isFil ? 'bakante' : 'open'}`;
      return `• ${v.body_number} · ${spd} km/h · ${seatTxt} · ${loc.placeLabel} (${etaTxt})`;
    });
    const extraSuffix = details.length > 2 ? ` (+${details.length - 2})` : '';
    const header = isFil
      ? `${vehicles.length} live → ${targetStop.name}${extraSuffix}`
      : `${vehicles.length} live → ${targetStop.name}${extraSuffix}`;
    return [header, ...unitLines].join('\n');
  }

  // 5. Stop-pair or general LTFRB fare quote (+ Walk & Save tip)
  if (/fare|pamasahe|magkano|student|senior|pwd|discount|buendia|maysilo|ayala|jupiter|kalayaan|rizal|makati/.test(q)) {
    const isDiscounted = /student|senior|pwd|estudyante|discount/.test(q);
    const mentioned = matchMentionedStops(question, stopPool);
    if (mentioned.length >= 2) {
      const origin = mentioned[0];
      const dest = mentioned[1];
      const rawKm = routeDistanceBetweenPointsKm(origin, dest, routeCoords);
      const distKm =
        (/buendia|zodiac/i.test(origin.name) && /maysilo|city\s*hall/i.test(dest.name)) ||
        (/maysilo|city\s*hall/i.test(origin.name) && /buendia|zodiac/i.test(dest.name))
          ? ROUTE1_DEFAULT_DISTANCE_KM
          : Math.max(0.5, Number(rawKm.toFixed(2)));
      const reg = calculateLtfrbFare(distKm, 'regular', fareMatrix ?? undefined);
      const disc = calculateLtfrbFare(distKm, 'student', fareMatrix ?? undefined);
      const walkTip = findWalkAndSaveTip(
        origin,
        dest,
        stopPool,
        routeCoords,
        isDiscounted ? 'student' : 'regular',
        fareMatrix ?? undefined,
        600,
      );
      const line3 = walkTip
        ? isFil
          ? `Tipid: lakad ~${Math.round(walkTip.walkMeters)} m via ${walkTip.alternateStop.name} (−${formatPhp(walkTip.pesoSaved)})`
          : `Walk ~${Math.round(walkTip.walkMeters)} m via ${walkTip.alternateStop.name} · Save ${formatPhp(walkTip.pesoSaved)}`
        : isFil
          ? 'Cash onboard · Valid ID para sa 20% discount'
          : 'Cash onboard · Valid ID for 20% discount';
      return isFil
        ? `${origin.name} → ${dest.name} (${distKm.toFixed(2)} km)\n• ${formatPhp(reg.payable)} Regular · ${formatPhp(disc.payable)} Student/Senior/PWD\n${line3}`
        : `${origin.name} → ${dest.name} (${distKm.toFixed(2)} km)\n• ${formatPhp(reg.payable)} Regular · ${formatPhp(disc.payable)} Student/Senior/PWD\n${line3}`;
    }

    const quote = calculateLtfrbFare(
      ROUTE1_DEFAULT_DISTANCE_KM,
      isDiscounted ? 'student' : 'regular',
      fareMatrix ?? undefined,
    );
    const reg = calculateLtfrbFare(ROUTE1_DEFAULT_DISTANCE_KM, 'regular', fareMatrix ?? undefined);
    const disc = calculateLtfrbFare(ROUTE1_DEFAULT_DISTANCE_KM, 'student', fareMatrix ?? undefined);
    const base = SEPT_2026_FALLBACK_BRACKETS[0];
    return isFil
      ? `LTFRB pamasahe (${quote.effectiveFrom}):\n• 1–4 km: ${formatPhp(base.regular)} Reg · ${formatPhp(base.discounted)} Disc\n• 5 km: ${formatPhp(reg.payable)} Reg · ${formatPhp(disc.payable)} Disc (ID required)`
      : `LTFRB fares (${quote.effectiveFrom}):\n• 1–4 km: ${formatPhp(base.regular)} Reg · ${formatPhp(base.discounted)} Disc\n• 5 km: ${formatPhp(reg.payable)} Reg · ${formatPhp(disc.payable)} Disc (ID required)`;
  }

  // 6. Walk & Save explanation
  if (/walk|save|tipid|lakad|saver/.test(q)) {
    return isFil
      ? 'Walk & Save: sinusuri ang opisyal na stops ≤600 m.\nMaikling lakad = mas mababang 1-km LTFRB bracket.\nBuksan ang Fare tab para i-apply agad.'
      : 'Walk & Save checks official stops within 600 m.\nA short walk can drop a 1-km LTFRB bracket.\nOpen Fare to apply savings in 1 tap.';
  }

  // 7. Official stops & geofence
  if (/stop|loading|sakayan|nearest|pinakamalapit|geofence|bawal/.test(q)) {
    if (gps) {
      const sorted = [...stopPool].sort((a, b) => haversineMeters(gps, a) - haversineMeters(gps, b));
      const nearest = sorted[0];
      const dist = formatMeters(haversineMeters(gps, nearest));
      return isFil
        ? `Pinakamalapit: ${nearest.name} (${dist})\nSumakay at bumaba sa opisyal na sakayan lang.`
        : `Nearest stop: ${nearest.name} (${dist})\nBoard & alight at official e-Sakay stops only.`;
    }
    const names = stopPool.slice(0, 4).map((s) => s.name).join(', ');
    return isFil
      ? `Route 1 stops: ${names}${stopPool.length > 4 ? '…' : ''}\nI-on ang GPS sa Map para sa pinakamalapit.`
      : `Route 1 stops: ${names}${stopPool.length > 4 ? '…' : ''}\nTurn on GPS on Map for nearest stop.`;
  }

  // 8. Operating hours & route overview
  if (/hour|hours|open|close|schedule|oras|bukas|sara|route|ruta|biyahe/.test(q)) {
    return isFil
      ? `Route 1: MRT Buendia ↔ Maysilo Circle\nOras: ${ROUTE1_OPERATING_HOURS}\nLive ngayon: ${vehicles.length} e-jeep.`
      : `Route 1: MRT Buendia ↔ Maysilo Circle\nHours: ${ROUTE1_OPERATING_HOURS}\nLive now: ${vehicles.length} e-jeep${vehicles.length === 1 ? '' : 's'}.`;
  }

  return isFil
    ? `Route 1 · ${ROUTE1_OPERATING_HOURS}\n• 1–4 km: ${formatPhp(17)} Reg · ${formatPhp(13.5)} Disc\n• 5 km: ${formatPhp(19.5)} Reg · ${formatPhp(15.5)} Disc`
    : `Route 1 · ${ROUTE1_OPERATING_HOURS}\n• 1–4 km: ${formatPhp(17)} Reg · ${formatPhp(13.5)} Disc\n• 5 km: ${formatPhp(19.5)} Reg · ${formatPhp(15.5)} Disc`;
}
