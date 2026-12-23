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

/** Old pre-Sept 28, 2026 LTFRB Modern PUJ rates (1-50 km) for comparison toggle. */
const OLD_RATE_SERIES: ReadonlyArray<[number, number]> = [
  [15, 12], [15, 12], [15, 12], [15, 12], [17.25, 13.75],
  [19.5, 15.5], [21.5, 17.25], [23.75, 19], [26, 20.75], [28.25, 22.5],
  [30.5, 24.25], [32.5, 26], [34.75, 27.75], [37, 29.5], [39.25, 31.25],
  [41.5, 33], [43.5, 35], [45.75, 36.75], [48, 38.5], [50.25, 40.25],
  [52.5, 42], [54.5, 43.75], [56.75, 45.5], [59, 47.25], [61.25, 49],
  [63.5, 50.75], [65.5, 52.5], [67.75, 54.25], [70, 56], [72.25, 57.75],
  [74.5, 59.5], [76.5, 61.25], [78.75, 63], [81, 64.75], [83.25, 66.5],
  [85.5, 68.25], [87.5, 70], [89.75, 71.75], [92, 73.5], [94.25, 75.25],
  [96.5, 77], [98.5, 79], [100.75, 80.75], [103, 82.5], [105.25, 84.25],
  [107.5, 86], [109.5, 87.75], [111.75, 89.5], [114, 91.25], [116.25, 93],
];

export function getOldLtfrbRate(km: number): { regular: number; discounted: number } | null {
  const idx = Math.round(km) - 1;
  if (idx < 0 || idx >= OLD_RATE_SERIES.length) return null;
  const [regular, discounted] = OLD_RATE_SERIES[idx];
  return { regular, discounted };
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

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function extractRouteCoords(route: RouteRecord | undefined | null): GeoPoint[] {
  const raw = route?.coordinates;
  if (!Array.isArray(raw) || raw.length < 2) return ROUTE1_FALLBACK_COORDS;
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
  return parsed.length >= 2 ? parsed : ROUTE1_FALLBACK_COORDS;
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
  if (/sos|emergency|accident|aksidente|hotline|tulong|police|pulis|ambulance|ambulansya|rescue|fire/.test(q)) {
    const lines = MAKATI_HOTLINES.slice(0, 4).map((h) => `${h.label}: ${h.number}`).join(' · ');
    return isFil
      ? `Para sa emergency, pindutin ang pulang SOS button sa itaas (5-segundong alerto sa Supervisor + SMS sa trusted contacts). Mga Hotline: ${lines}.`
      : `For emergencies, tap the red SOS button at the top (5-second alert to Supervisor Ops + SMS to your trusted contacts). Hotlines: ${lines}.`;
  }

  // 2. Live Makati weather & commute tips
  if (/weather|rain|ulan|panahon|init|heat|storm|bagyo|temp|humid/.test(q)) {
    if (!weather) {
      return isFil
        ? 'Hindi pa ma-load ang live weather ng Makati ngayon. Magdala ng payong kapag maulap at maghintay sa may silong na opisyal na sakayan.'
        : 'Live Makati weather is temporarily unavailable. Check the sky before walking and wait at covered designated e-Sakay stops if raining.';
    }
    const tip = isFil ? weather.commuterTipFil : weather.commuterTipEn;
    return isFil
      ? `Panahon sa Makati ngayon: ${Math.round(weather.tempC)}°C (${weather.conditionLabel}, parang ${Math.round(weather.feelsLikeC)}°C, ${weather.humidityPct}% humidity). ${tip}`
      : `Current Makati weather: ${Math.round(weather.tempC)}°C (${weather.conditionLabel}, feels like ${Math.round(weather.feelsLikeC)}°C, ${weather.humidityPct}% humidity). ${tip}`;
  }

  // 3. Live driver location, speed, open seats & ETA
  if (/where|nasaan|speed|bilis|fast|seat|bakante|puno|full|occup|eta|next|kailan|darating|live|jeep|bus|unit/.test(q)) {
    if (!vehicles.length) {
      return isFil
        ? `Walang aktibong e-jeep na nagbo-broadcast sa Route 1 ngayon. Oras ng operasyon: ${ROUTE1_OPERATING_HOURS}.`
        : `No active e-jeeps are broadcasting on Route 1 right now. Operating hours are ${ROUTE1_OPERATING_HOURS}.`;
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

    const summary = details.slice(0, 3).map(({ v, mins, loc, seats }) => {
      const spd = Math.round(v.speed ?? 0);
      const etaTxt = mins != null ? `ETA ~${mins} min` : (isFil ? 'aktibo' : 'live');
      const seatTxt = seats === 0 ? (isFil ? 'puno' : 'full') : `${seats} ${isFil ? 'bakante' : 'open'}`;
      return `${v.body_number} (${spd} km/h, ${seatTxt}, ${loc.placeLabel}, ${etaTxt})`;
    }).join(' · ');

    return isFil
      ? `${vehicles.length} live e-jeep patungong ${targetStop.name}: ${summary}.`
      : `${vehicles.length} live e-jeep(s) near/heading to ${targetStop.name}: ${summary}.`;
  }

  // 4. Stop-pair or general LTFRB fare quote (+ Walk & Save tip)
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
      const tipText = walkTip
        ? isFil
          ? ` Walk & Save: maglakad ng ~${Math.round(walkTip.walkMeters)} m papuntang ${walkTip.alternateStop.name} para makatipid ng ${formatPhp(walkTip.pesoSaved)}!`
          : ` Walk & Save tip: walk ~${Math.round(walkTip.walkMeters)} m via ${walkTip.alternateStop.name} to save ${formatPhp(walkTip.pesoSaved)}!`
        : '';
      return isFil
        ? `${origin.name} → ${dest.name} (${distKm.toFixed(2)} km, bracket ≤${reg.bracketKm} km): ${formatPhp(reg.payable)} Regular / ${formatPhp(disc.payable)} Student-Senior-PWD.${tipText}`
        : `${origin.name} → ${dest.name} (${distKm.toFixed(2)} km, ≤${reg.bracketKm} km bracket): ${formatPhp(reg.payable)} Regular / ${formatPhp(disc.payable)} Student-Senior-PWD.${tipText}`;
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
      ? `Opisyal na LTFRB pamasahe (epektibo ${quote.effectiveFrom}): Buendia ↔ Maysilo (5.00 km) ay ${formatPhp(reg.payable)} Regular at ${formatPhp(disc.payable)} para sa Student/Senior/PWD (20% discount). Minimum 1–4 km: ${formatPhp(base.regular)} Regular / ${formatPhp(base.discounted)} Discounted.`
      : `Official LTFRB fare (effective ${quote.effectiveFrom}): MRT Buendia ↔ Maysilo Circle (5.00 km) is ${formatPhp(reg.payable)} Regular and ${formatPhp(disc.payable)} for Student, Senior, or PWD (20% statutory discount). Base 1–4 km fare: ${formatPhp(base.regular)} Regular / ${formatPhp(base.discounted)} Discounted.`;
  }

  // 5. Walk & Save explanation
  if (/walk|save|tipid|lakad|saver/.test(q)) {
    return isFil
      ? 'Sinusuri ng Walk & Save ang mga opisyal na hintuan sa loob ng 600 m. Kapag bumaba ang distansya ng biyahe sa mas mababang 1-km LTFRB bracket sa pamamagitan ng maikling lakad, ipinapakita agad sa tab na Fare & Saver ang eksaktong matitipid.'
      : 'Walk & Save checks nearby designated stops within 600 m. Whenever a short walk drops your ride into a lower 1-km LTFRB bracket, the Fare & Saver tab displays the exact walking distance and peso savings with 1-tap apply.';
  }

  // 6. Official stops & geofence
  if (/stop|loading|sakayan|nearest|pinakamalapit|geofence|bawal/.test(q)) {
    if (gps) {
      const sorted = [...stopPool].sort((a, b) => haversineMeters(gps, a) - haversineMeters(gps, b));
      const nearest = sorted[0];
      const dist = formatMeters(haversineMeters(gps, nearest));
      return isFil
        ? `Pinakamalapit na opisyal na sakayan: ${nearest.name} (${dist} mula sa iyo). Sumakay lamang sa mga itinalagang Makati e-Sakay stops.`
        : `Nearest designated e-Sakay stop: ${nearest.name} (${dist} away). Always board and alight only at designated Makati City stops.`;
    }
    const names = stopPool.slice(0, 6).map((s) => s.name).join(', ');
    return isFil
      ? `Mga opisyal na hintuan sa Route 1: ${names}. I-on ang GPS para makita ang pinakamalapit na sakayan sa Live Map.`
      : `Official Route 1 designated stops include: ${names}. Enable GPS on the Live Map tab to measure distance to your nearest legal boarding stop.`;
  }

  return isFil
    ? `e-Sakay Route 1 (MRT Buendia ↔ Mandaluyong City Hall) ay bukas ${ROUTE1_OPERATING_HOURS}. Pamasahe: ${formatPhp(17)} Regular / ${formatPhp(13.5)} Discounted (1–4 km), at ${formatPhp(19.5)} Regular / ${formatPhp(15.5)} Discounted para sa 5.00 km.`
    : `e-Sakay Route 1 (MRT Buendia ↔ Mandaluyong City Hall) operates ${ROUTE1_OPERATING_HOURS}. Official Sept 28, 2026 fares start at ${formatPhp(17)} Regular / ${formatPhp(13.5)} Discounted (1–4 km), and ${formatPhp(19.5)} Regular / ${formatPhp(15.5)} Discounted for 5.00 km.`;
}
