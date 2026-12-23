import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { buildTransitChatContext } from "./context.ts";
import { arrivalForRoute, type ArrivalFix } from "./arrival.ts";
import {
  quotePassengerFare,
  validFareMatrix,
  verifiedRideDistance,
  type FareMatrix,
  type RoadSegment,
} from "../_shared/passengerFare.ts";
import { manilaDateKey } from "../_shared/manilaDate.ts";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_BODY_BYTES = 16_000;
const RATE_LIMIT_MAX = 15;
const RATE_LIMIT_WINDOW_MS = 60_000;
const DEEPSEEK_TIMEOUT_MS = 12_000;

type RateBucket = { count: number; resetAt: number };
const memoryRateLimits = new Map<string, RateBucket>();

const SEPT_2026_FALLBACK_BRACKETS: Array<{ up_to_km: number; regular: number; discounted: number }> = [
  { up_to_km: 1, regular: 17, discounted: 13.5 },
  { up_to_km: 2, regular: 17, discounted: 13.5 },
  { up_to_km: 3, regular: 17, discounted: 13.5 },
  { up_to_km: 4, regular: 17, discounted: 13.5 },
  { up_to_km: 5, regular: 19.5, discounted: 15.5 },
  { up_to_km: 6, regular: 21.75, discounted: 17.5 },
  { up_to_km: 7, regular: 24.25, discounted: 19.25 },
  { up_to_km: 8, regular: 26.5, discounted: 21.25 },
  { up_to_km: 9, regular: 29, discounted: 23.25 },
  { up_to_km: 10, regular: 31.5, discounted: 25 },
  { up_to_km: 11, regular: 33.75, discounted: 27 },
  { up_to_km: 12, regular: 36.25, discounted: 29 },
  { up_to_km: 13, regular: 38.5, discounted: 31 },
  { up_to_km: 14, regular: 41, discounted: 32.75 },
  { up_to_km: 15, regular: 43.5, discounted: 34.75 },
  { up_to_km: 16, regular: 45.75, discounted: 36.75 },
  { up_to_km: 17, regular: 48.25, discounted: 38.5 },
  { up_to_km: 18, regular: 50.5, discounted: 40.5 },
  { up_to_km: 19, regular: 53, discounted: 42.5 },
  { up_to_km: 20, regular: 55.5, discounted: 44.25 },
  { up_to_km: 21, regular: 57.75, discounted: 46.25 },
  { up_to_km: 22, regular: 60.25, discounted: 48.25 },
  { up_to_km: 23, regular: 62.5, discounted: 50 },
  { up_to_km: 24, regular: 65, discounted: 52 },
  { up_to_km: 25, regular: 67.5, discounted: 54 },
  { up_to_km: 26, regular: 69.75, discounted: 55.75 },
  { up_to_km: 27, regular: 72.25, discounted: 57.75 },
  { up_to_km: 28, regular: 74.5, discounted: 59.75 },
  { up_to_km: 29, regular: 77, discounted: 61.5 },
  { up_to_km: 30, regular: 79.5, discounted: 63.5 },
  { up_to_km: 31, regular: 81.75, discounted: 65.5 },
  { up_to_km: 32, regular: 84.25, discounted: 67.25 },
  { up_to_km: 33, regular: 86.5, discounted: 69.25 },
  { up_to_km: 34, regular: 89, discounted: 71.25 },
  { up_to_km: 35, regular: 91.5, discounted: 73 },
  { up_to_km: 36, regular: 93.75, discounted: 75 },
  { up_to_km: 37, regular: 96.25, discounted: 77 },
  { up_to_km: 38, regular: 98.5, discounted: 79 },
  { up_to_km: 39, regular: 101, discounted: 80.75 },
  { up_to_km: 40, regular: 103.5, discounted: 82.75 },
  { up_to_km: 41, regular: 105.75, discounted: 84.75 },
  { up_to_km: 42, regular: 108.25, discounted: 86.5 },
  { up_to_km: 43, regular: 110.5, discounted: 88.5 },
  { up_to_km: 44, regular: 113, discounted: 90.5 },
  { up_to_km: 45, regular: 115.5, discounted: 92.25 },
  { up_to_km: 46, regular: 117.75, discounted: 94.25 },
  { up_to_km: 47, regular: 120.25, discounted: 96.25 },
  { up_to_km: 48, regular: 122.5, discounted: 98 },
  { up_to_km: 49, regular: 125, discounted: 100 },
  { up_to_km: 50, regular: 127.5, discounted: 102 },
];

type LiveVehicleRow = ArrivalFix & {
  id?: string;
  body_number?: string | null;
  plate_number?: string | null;
  passenger_count?: number | null;
  max_capacity?: number | null;
};

type TransitCatalogSnapshot = {
  routes: Record<string, unknown>[];
  terminals: Record<string, unknown>[];
  fareMatrices: FareMatrix[];
  rideSegments: RoadSegment[];
  vehicles: LiveVehicleRow[];
};

function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      ...extraHeaders,
    },
  });
}

function checkMemoryRateLimit(key: string, now = Date.now()): boolean {
  if (memoryRateLimits.size > 1000) {
    for (const [entryKey, bucket] of memoryRateLimits.entries()) {
      if (bucket.resetAt <= now) memoryRateLimits.delete(entryKey);
    }
  }
  const existing = memoryRateLimits.get(key);
  if (!existing || existing.resetAt <= now) {
    memoryRateLimits.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  existing.count += 1;
  return existing.count <= RATE_LIMIT_MAX;
}

function extractClientIp(req: Request): string {
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

async function hashScopeKey(prefix: string, raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(raw);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${prefix}:${hex}`;
}

function isTaglish(text: string): boolean {
  return /\b(magkano|pamasahe|saan|sakayan|bababa|babaan|kailan|darating|oras|estudyante|malapit|paano|lakad|tipid|tulong|saklolo|po|naman|meron|mayroon|wala|jeep|biyahe|ruta|papunta|galing|dadaan|pwede|ba)\b/i
    .test(text);
}

function php(amount: number): string {
  return `PHP ${amount.toFixed(2)}`;
}

function isPublishedRoute(row: Record<string, unknown>): boolean {
  return !row.is_sample && !row.is_archived && !row.deleted_at && row.is_active !== false
    && row.is_published !== false && !row.is_coming_soon;
}

function lookupBracket(
  km: number,
  matrices: FareMatrix[],
  routeId: string | null,
  now: number,
): { up_to_km: number; regular: number; discounted: number; effectiveFrom: string; sourceUrl: string } {
  const date = manilaDateKey(new Date(now));
  const sorted = [...matrices].sort((a, b) => String(b.effective_from).localeCompare(String(a.effective_from)));
  const activeMatrix = (routeId ? sorted.find((m) => validFareMatrix(m, routeId, date, now)) : null)
    ?? sorted.find((m) => Array.isArray(m.brackets) && m.brackets.length > 0);
  const brackets = activeMatrix?.brackets?.length ? activeMatrix.brackets : SEPT_2026_FALLBACK_BRACKETS;
  const clampedKm = Math.max(1, Math.min(50, km));
  const found = brackets.find((b) => b.up_to_km >= clampedKm) ?? brackets[brackets.length - 1];
  return {
    up_to_km: found.up_to_km,
    regular: found.regular,
    discounted: found.discounted,
    effectiveFrom: activeMatrix?.effective_from ?? "2026-09-28",
    sourceUrl: activeMatrix?.source_url ?? "https://ejeephero.carlosbusuego15.workers.dev/fare-matrix",
  };
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function routePolylineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
  coords: unknown,
): number | null {
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const pts: Array<{ latitude: number; longitude: number }> = [];
  for (const item of coords) {
    if (
      item && typeof item === "object" &&
      typeof (item as Record<string, unknown>).latitude === "number" &&
      typeof (item as Record<string, unknown>).longitude === "number"
    ) {
      pts.push({
        latitude: (item as Record<string, number>).latitude,
        longitude: (item as Record<string, number>).longitude,
      });
    }
  }
  if (pts.length < 2) return null;

  const project = (lat: number, lon: number) => {
    let bestPerp = Infinity;
    let bestAlong = 0;
    let cumulative = 0;
    const degToRad = Math.PI / 180;
    const mPerDeg = 111_132.92;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = haversineKm(a.latitude, a.longitude, b.latitude, b.longitude) * 1000;
      const cosLat = Math.max(0.01, Math.cos(((a.latitude + b.latitude) / 2) * degToRad));
      const ax = a.longitude * mPerDeg * cosLat;
      const ay = a.latitude * mPerDeg;
      const bx = b.longitude * mPerDeg * cosLat;
      const by = b.latitude * mPerDeg;
      const px = lon * mPerDeg * cosLat;
      const py = lat * mPerDeg;
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;
      const t = lenSq > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
      const pLat = a.latitude + (b.latitude - a.latitude) * t;
      const pLon = a.longitude + (b.longitude - a.longitude) * t;
      const perp = haversineKm(lat, lon, pLat, pLon) * 1000;
      if (perp < bestPerp) {
        bestPerp = perp;
        bestAlong = cumulative + segLen * t;
      }
      cumulative += segLen;
    }
    return { alongMeters: bestAlong, perpMeters: bestPerp };
  };

  const p1 = project(lat1, lon1);
  const p2 = project(lat2, lon2);
  const delta = Math.abs(p2.alongMeters - p1.alongMeters);
  if (delta > 5 && p1.perpMeters <= 1200 && p2.perpMeters <= 1200) {
    return Math.round((delta / 1000) * 100) / 100;
  }
  return null;
}

function isBuendiaEndpoint(name: string): boolean {
  return /\b(buendia|zodiac)\b/i.test(name);
}

function isMaysiloEndpoint(name: string): boolean {
  return /\b(maysilo|city\s*hall)\b/i.test(name);
}

function findMentionedStops(message: string, stops: Record<string, unknown>[]): Record<string, unknown>[] {
  const lower = message.toLowerCase();
  const matches: Array<{ stop: Record<string, unknown>; pos: number; priority: number }> = [];
  for (const stop of stops) {
    const name = String(stop.name ?? "").trim();
    if (!name) continue;
    const nameLower = name.toLowerCase();
    const tokens = nameLower
      .split(/[\s/,–-]+/)
      .filter((t) =>
        t.length >= 4 &&
        !["street", "avenue", "circle", "terminal", "stop", "city", "hall", "makati", "mandaluyong", "hub"].includes(t)
      );
    let bestPos = lower.indexOf(nameLower);
    let priority = bestPos >= 0 ? 0 : 2;
    if (bestPos < 0) {
      for (const token of tokens) {
        const idx = lower.indexOf(token);
        if (idx >= 0 && (bestPos < 0 || idx < bestPos)) {
          bestPos = idx;
          priority = 1;
        }
      }
    }
    if (bestPos < 0 && isBuendiaEndpoint(name) && /\b(buendia|zodiac|mrt)\b/i.test(lower)) {
      bestPos = lower.search(/\b(buendia|zodiac|mrt)\b/i);
      priority = 1;
    }
    if (bestPos < 0 && isMaysiloEndpoint(name) && /\b(maysilo|mandaluyong|city\s*hall)\b/i.test(lower)) {
      bestPos = lower.search(/\b(maysilo|mandaluyong|city\s*hall)\b/i);
      priority = 1;
    }
    if (bestPos >= 0) matches.push({ stop, pos: bestPos, priority });
  }
  matches.sort((a, b) => a.pos - b.pos || a.priority - b.priority);
  const unique: Record<string, unknown>[] = [];
  for (const m of matches) {
    if (!unique.some((u) => u.id === m.stop.id)) unique.push(m.stop);
  }
  return unique;
}

function buildCompactRatePromptAppendix(catalog: TransitCatalogSnapshot, now: number): string {
  const activeRoutes = catalog.routes.filter(isPublishedRoute);
  const primaryRoute = activeRoutes[0] ?? null;
  const routeId = primaryRoute ? String(primaryRoute.id) : null;
  const base = lookupBracket(4, catalog.fareMatrices, routeId, now);
  const km5 = lookupBracket(5, catalog.fareMatrices, routeId, now);
  const km6 = lookupBracket(6, catalog.fareMatrices, routeId, now);
  const km7 = lookupBracket(7, catalog.fareMatrices, routeId, now);
  const km8 = lookupBracket(8, catalog.fareMatrices, routeId, now);
  const km10 = lookupBracket(10, catalog.fareMatrices, routeId, now);
  const liveCount = catalog.vehicles.length;
  const hours = String(primaryRoute?.operating_hours || "4:00 AM - 12:00 MN");

  return [
    "\nVerified EjeepHero Operational Summary:",
    `- Active route: ${String(primaryRoute?.name || "Route 1: MRT Buendia / Zodiac Street <-> Maysilo Circle / Mandaluyong City Hall")} (Operating hours: ${hours}).`,
    `- Live broadcasting e-jeeps right now: ${liveCount}. Never invent vehicles or fake ETAs when liveCount is 0.`,
    `- Official LTFRB Fare Matrix (Effective ${base.effectiveFrom}, source: ${base.sourceUrl}): 1-4 km ${php(base.regular)} Regular / ${php(base.discounted)} Student-Senior-PWD; 5 km ${php(km5.regular)} / ${php(km5.discounted)}; 6 km ${php(km6.regular)} / ${php(km6.discounted)}; 7 km ${php(km7.regular)} / ${php(km7.discounted)}; 8 km ${php(km8.regular)} / ${php(km8.discounted)}; 10 km ${php(km10.regular)} / ${php(km10.discounted)}.`,
    "- Commuters pay cash onboard (no in-app booking or wallet). Valid ID required for 20% Student, Senior Citizen, or PWD discount.",
    "- Emergency SOS: Top-right red SOS pill starts a 5-second cancellable countdown sending GPS + recorded vehicle body/plate to Supervisor Ops and opening cellular SMS to saved trusted contacts. Makati hotlines: National 911, Makati Command Center (02) 8870-1923 / 168.",
  ].join("\n");
}

interface HeroBotExtraContext {
  lang?: "en" | "fil";
  weather?: { tempC: number; conditionLabel: string; advisory?: string } | null;
  gps?: { latitude: number; longitude: number } | null;
}

function findNearestStopFromGps(
  gps: { latitude: number; longitude: number } | null | undefined,
  stops: Array<Record<string, unknown>>,
): { name: string; meters: number } | null {
  if (!gps || !Number.isFinite(gps.latitude) || !Number.isFinite(gps.longitude)) return null;
  let best: { name: string; meters: number } | null = null;
  for (const s of stops) {
    const lat = Number(s.latitude);
    const lng = Number(s.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const meters = Math.round(haversineKm(gps.latitude, gps.longitude, lat, lng) * 1000);
    if (!best || meters < best.meters) {
      best = { name: String(s.name ?? "Designated stop"), meters };
    }
  }
  return best;
}

function buildSmartTransitFallback(
  message: string,
  catalog: TransitCatalogSnapshot,
  now = Date.now(),
  extra?: HeroBotExtraContext,
): string {
  const tl = extra?.lang === "fil" || (extra?.lang !== "en" && isTaglish(message));
  const lower = message.toLowerCase();
  const activeRoutes = catalog.routes.filter(isPublishedRoute);
  const primaryRoute = activeRoutes[0] ?? null;
  const primaryRouteId = primaryRoute ? String(primaryRoute.id) : null;
  const routeName = String(
    primaryRoute?.name || "Route 1: MRT Buendia / Zodiac Street - Maysilo Circle / Mandaluyong City Hall",
  );
  const operatingHours = String(primaryRoute?.operating_hours || "4:00 AM - 12:00 MN");

  const routeStops = catalog.terminals
    .filter((s) => (!primaryRouteId || s.route_id === primaryRouteId) && s.is_active !== false && !s.deleted_at && !s.is_sample)
    .sort((a, b) => Number(a.sequence_order ?? 0) - Number(b.sequence_order ?? 0));

  const vehicles = catalog.vehicles;

  // 0. Live Weather query
  if (extra?.weather && /\b(weather|panahon|rain|ulan|temp|temperature|forecast|hot|init)\b/i.test(lower)) {
    const w = extra.weather;
    const temp = Math.round(w.tempC);
    const advisory = w.advisory ? ` ${w.advisory}` : "";
    return tl
      ? `Panahon sa Makati ngayon: ${temp}°C, ${w.conditionLabel}.${advisory}`
      : `Makati weather right now: ${temp}°C, ${w.conditionLabel}.${advisory}`;
  }

  // 1. Emergency / SOS / Hotlines
  if (/\b(sos|emergency|tulong|saklolo|accident|aksidente|breakdown|nasira|hotline|police|pulis|hospital|911)\b/i.test(lower)) {
    return tl
      ? "Para sa emergency, pindutin ang pulang SOS button sa kanang itaas ng screen. May 5-second countdown ito bago magpadala ng alert sa e-Sakay Supervisor Ops at maghanda ng cellular SMS (may live GPS link at naka-record na e-jeep Body & Plate) para sa iyong Trusted Contacts. Pwede ka ring tumawag direkta sa 911, Makati Command Center (02) 8870-1923 / 168, Makati Police (02) 8899-9014, o Ospital ng Makati (02) 8882-6316."
      : "For emergencies, tap the red SOS button at the top-right. It starts a 5-second cancellable countdown that alerts e-Sakay Supervisor Ops and prepares a cellular SMS with your live GPS Google Maps link and recorded e-jeep Body & Plate for your saved Trusted Contacts. You can also dial 911, Makati Command Center (02) 8870-1923 / 168, Makati Police (02) 8899-9014, or Ospital ng Makati (02) 8882-6316 directly.";
  }

  // 2. Walk & Save / Distance-Saver
  if (/\b(walk\s*(&|and|to)?\s*save|distance[\s-]*saver|tipid|lakad)\b/i.test(lower)) {
    return tl
      ? "Sinusuri ng Walk & Save sa Fare & Saver tab ang mga katabing opisyal na sakayan o babaan sa loob ng 600 meters na lakad. Kapag ang maikling lakad ay magpapababa ng distansya ng sakay sa mas murang 1-km LTFRB fare bracket (effective Sept 28, 2026), ipapakita ng app ang eksaktong metro ng lakad, alternatibong stop, at halagang matitipid mo."
      : "Walk & Save in the Fare & Saver tab checks adjacent designated stops within a 600 m walk. Whenever walking drops your ride into a lower 1-km LTFRB fare bracket (Sept 28, 2026 matrix), EjeepHero shows the exact walking distance, alternate stop name, and peso savings so you can apply it in one tap.";
  }

  // 3. Fare / Pamasahe / Student / Senior / PWD
  if (/\b(fare|pamasahe|magkano|price|cost|rate|matrix|ltfrb|discount|student|estudyante|senior|elderly|pwd|bayad)\b/i.test(lower)) {
    const kmMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:km|kilometer|kilometers|kilometro)\b/i);
    if (kmMatch) {
      const km = Number(kmMatch[1]);
      if (Number.isFinite(km) && km > 0 && km <= 50) {
        const b = lookupBracket(km, catalog.fareMatrices, primaryRouteId, now);
        return tl
          ? `Base sa opisyal na LTFRB Fare Matrix (effective ${b.effectiveFrom}), ang pamasahe para sa ${km} km (hanggang ${b.up_to_km} km bracket) ay ${php(b.regular)} Regular at ${php(b.discounted)} para sa Student, Senior Citizen, o PWD (may valid ID). Bayad direkta sa konduktor/driver; tingnan ang Fare & Saver tab o /fare-matrix para sa kumpletong 1-50 km table.`
          : `Under the official LTFRB Fare Matrix (effective ${b.effectiveFrom}), the fare for ${km} km (up to ${b.up_to_km} km bracket) is ${php(b.regular)} Regular and ${php(b.discounted)} for Student, Senior Citizen, or PWD (with valid ID). Pay onboard; see the Fare & Saver tab or /fare-matrix for the full 1-50 km table.`;
      }
    }

    const mentioned = findMentionedStops(message, routeStops);
    if (mentioned.length >= 2 && primaryRouteId) {
      const from = mentioned[0];
      const to = mentioned[1];
      const date = manilaDateKey(new Date(now));
      const sortedMatrices = [...catalog.fareMatrices].sort((a, b) =>
        String(b.effective_from).localeCompare(String(a.effective_from))
      );
      const matrix = sortedMatrices.find((m) => validFareMatrix(m, primaryRouteId, date, now));
      const eligibleStops = routeStops.flatMap((s) =>
        typeof s.id === "string" && typeof s.sequence_order === "number"
          ? [{ ...s, id: s.id, route_id: primaryRouteId, sequence_order: s.sequence_order }]
          : []
      );
      let distKm = verifiedRideDistance(String(from.id), String(to.id), primaryRouteId, catalog.rideSegments, eligibleStops, now);
      const fromName = String(from.name ?? "");
      const toName = String(to.name ?? "");
      const isFullRoute1Endpoints =
        (isBuendiaEndpoint(fromName) && isMaysiloEndpoint(toName)) ||
        (isMaysiloEndpoint(fromName) && isBuendiaEndpoint(toName));

      if (distKm == null) {
        if (isFullRoute1Endpoints) {
          distKm = 5.0;
        } else {
          const lat1 = Number(from.latitude);
          const lon1 = Number(from.longitude);
          const lat2 = Number(to.latitude);
          const lon2 = Number(to.longitude);
          if ([lat1, lon1, lat2, lon2].every(Number.isFinite)) {
            const polyKm = routePolylineDistanceKm(lat1, lon1, lat2, lon2, primaryRoute?.coordinates);
            distKm = polyKm ?? Math.max(1, Math.round(haversineKm(lat1, lon1, lat2, lon2) * 1.25 * 100) / 100);
          }
        }
      }
      if (distKm != null) {
        const quote = matrix ? quotePassengerFare(distKm, "student", { id: primaryRouteId }, matrix, date, now) : null;
        const bracket = lookupBracket(distKm, catalog.fareMatrices, primaryRouteId, now);
        const reg = quote ? quote.regular : bracket.regular;
        const disc = quote ? quote.amount : bracket.discounted;
        return tl
          ? `Mula ${String(from.name)} hanggang ${String(to.name)} (~${distKm.toFixed(2)} km, LTFRB matrix effective ${bracket.effectiveFrom}): ${php(reg)} Regular at ${php(disc)} para sa Student, Senior Citizen, o PWD. Buksan ang Fare & Saver tab para makita kung may Walk & Save tipid stop.`
          : `From ${String(from.name)} to ${String(to.name)} (~${distKm.toFixed(2)} km, LTFRB matrix effective ${bracket.effectiveFrom}): ${php(reg)} Regular and ${php(disc)} for Student, Senior Citizen, or PWD. Open the Fare & Saver tab to check for Walk & Save tips.`;
      }
    }

    if (/\b(buendia|zodiac)\b/i.test(lower) && /\b(maysilo|mandaluyong|city\s*hall)\b/i.test(lower)) {
      const km5 = lookupBracket(5, catalog.fareMatrices, primaryRouteId, now);
      return tl
        ? `Para sa buong biyahe ng Route 1 (MRT Buendia / Zodiac Street hanggang Maysilo Circle / Mandaluyong City Hall, 5.00 km — effective ${km5.effectiveFrom}): ${php(km5.regular)} Regular at ${php(km5.discounted)} para sa Student, Senior Citizen, o PWD (20% discount na may valid ID).`
        : `For the full Route 1 trip (MRT Buendia / Zodiac Street to Maysilo Circle / Mandaluyong City Hall, 5.00 km — effective ${km5.effectiveFrom}): ${php(km5.regular)} Regular and ${php(km5.discounted)} for Student, Senior Citizen, or PWD (20% statutory discount with valid ID).`;
    }

    const base = lookupBracket(4, catalog.fareMatrices, primaryRouteId, now);
    const km5 = lookupBracket(5, catalog.fareMatrices, primaryRouteId, now);
    return tl
      ? `Opisyal na e-Sakay LTFRB Fare Matrix (effective ${base.effectiveFrom}): unang 4 km ay ${php(base.regular)} Regular at ${php(base.discounted)} para sa Student, Senior Citizen, at PWD. Ang 5 km (MRT Buendia - Maysilo Circle) ay ${php(km5.regular)} Regular / ${php(km5.discounted)} Discounted. Walang in-app payment — direktang cash payment onboard. Buksan ang Fare & Saver tab para sa eksaktong stop-to-stop quote at Walk & Save.`
      : `Official e-Sakay LTFRB Fare Matrix (effective ${base.effectiveFrom}): first 4 km is ${php(base.regular)} Regular and ${php(base.discounted)} for Student, Senior Citizen, and PWD. A 5 km trip (MRT Buendia to Maysilo Circle) is ${php(km5.regular)} Regular / ${php(km5.discounted)} Discounted. Fares are paid directly onboard — open the Fare & Saver tab for exact stop-to-stop quotes and Walk & Save.`;
  }

  // 4. Live ETA / Next E-Jeep / Vehicle Count
  const asksAboutStopsOnly =
    /\b(stop|stops|terminal|sakayan|babaan|loading|board|boarding)\b/i.test(lower) &&
    !/\b(eta|next|arrival|darating|kailan|live|active|bus|jeep|e-?jeep|ejeep|track|tracking)\b/i.test(lower);
  if (!asksAboutStopsOnly && /\b(eta|next|arrival|darating|kailan|live|active|bus|jeep|e-?jeep|ejeep|track|tracking|nasaan|where)\b/i.test(lower)) {
    if (vehicles.length === 0) {
      return tl
        ? `Sa ngayon, 0 live e-jeeps ang nagbo-broadcast ng GPS sa ${routeName}. Hindi nag-iimbento ng pekeng ETA ang EjeepHero — karaniwang operating hours ay ${operatingHours}. Tingnan ang Live Map tab para sa real-time updates kapag may pumasada nang unit.`
        : `Right now, 0 live e-jeeps are broadcasting GPS on ${routeName}. EjeepHero never fabricates arrival times — standard operating hours are ${operatingHours}. Watch the Live Map tab for real-time updates once drivers start a shift.`;
    }

    const etaLines: string[] = [];
    if (primaryRoute) {
      const etaFn = arrivalForRoute({ ...primaryRoute, id: String(primaryRoute.id) }, vehicles, now);
      const mentioned = findMentionedStops(message, routeStops);
      const targetStops = mentioned.length > 0 ? mentioned.slice(0, 3) : routeStops.slice(0, 4);
      for (const stop of targetStops) {
        const est = etaFn(stop);
        if (est) {
          etaLines.push(`${String(stop.name)}: ~${est.minutes} min (GPS estimate)`);
        }
      }
    }

    const unitSummary = vehicles
      .slice(0, 4)
      .map((v) => {
        const label = v.body_number || v.plate_number || "e-Jeep";
        const speed = typeof v.speed === "number" ? `${Math.round(v.speed)} km/h` : "live";
        const occ = typeof v.passenger_count === "number" && typeof v.max_capacity === "number"
          ? ` (${v.passenger_count}/${v.max_capacity} pax)`
          : "";
        return `${label} [${speed}${occ}]`;
      })
      .join(", ");

    if (etaLines.length > 0) {
      return tl
        ? `May ${vehicles.length} live e-jeep na bumibiyahe ngayon (${unitSummary}). Tinatayang ETA mula sa live GPS: ${etaLines.join("; ")}. Buksan ang Live Map tab para makita ang eksaktong galaw nila.`
        : `There ${vehicles.length === 1 ? "is" : "are"} ${vehicles.length} live e-jeep${vehicles.length === 1 ? "" : "s"} active now (${unitSummary}). Estimated arrivals from live GPS: ${etaLines.join("; ")}. Check the Live Map tab to follow them in real time.`;
    }

    return tl
      ? `May ${vehicles.length} live e-jeep na naka-broadcast ngayon (${unitSummary}), pero wala pang sapat na directional GPS heading para sa eksaktong stop ETA. Buksan ang Live Map tab para makita ang kanilang real-time na lokasyon.`
      : `There ${vehicles.length === 1 ? "is" : "are"} ${vehicles.length} live e-jeep${vehicles.length === 1 ? "" : "s"} broadcasting now (${unitSummary}), though stop-level GPS arrival estimates are currently unavailable. View their live pins on the Live Map tab.`;
  }

  // 5. Stops / Boarding / Loading Zones / Geofence
  if (/\b(stop|stops|terminal|sakayan|babaan|loading|board|boarding|geofence|nearest|malapit|legal|saan)\b/i.test(lower)) {
    const nearest = findNearestStopFromGps(extra?.gps, routeStops);
    if (nearest && /\b(nearest|pinakamalapit|closest|malapit)\b/i.test(lower)) {
      const distLabel = nearest.meters >= 1000
        ? `${(nearest.meters / 1000).toFixed(2)} km`
        : `${nearest.meters} m`;
      return tl
        ? `Pinakamalapit na opisyal na sakayan mula sa iyong GPS: ${nearest.name} (~${distLabel}). Sumakay at bumaba lamang sa mga opisyal na designated stop.`
        : `Nearest official loading stop from your GPS: ${nearest.name} (~${distLabel}). Please board and alight only at designated stops.`;
    }

    const stopList = routeStops
      .slice(0, 12)
      .map((s, idx) => `${idx + 1}. ${String(s.name)}`)
      .join(", ");
    return tl
      ? `Para sa ${routeName}, sa mga opisyal na designated stops lang dapat sumakay at bumaba${stopList ? `: ${stopList}` : ""}. Kung nakatayo ka sa labas ng geofence ng opisyal na stop sa loob ng ruta, maglalabas ang EjeepHero ng amber warning na magtuturo sa pinakamalapit na legal na sakayan. Buksan ang Live Map tab para makita ang nearest stop gamit ang iyong GPS.`
      : `On ${routeName}, commuters must board and alight only at designated stops${stopList ? `: ${stopList}` : ""}. If you wait along the route corridor outside an official stop's geofence, EjeepHero shows an amber warning pointing to the nearest legal stop. Open the Live Map tab to locate your nearest stop with GPS.`;
  }

  // 6. Operating Hours / Schedule / Route Overview
  if (/\b(hour|hours|open|close|schedule|oras|bukas|sara|route|ruta|biyahe)\b/i.test(lower)) {
    return tl
      ? `Ang aktibong ruta ay ${routeName} na may operating hours na ${operatingHours}. Sa kasalukuyan, may ${vehicles.length} live e-jeep na nagbo-broadcast ng GPS. Ang Route 2 ay nakatakda pa (Coming soon).`
      : `The active route is ${routeName} with operating hours of ${operatingHours}. Currently ${vehicles.length} live e-jeep${vehicles.length === 1 ? " is" : "s are"} broadcasting GPS. Route 2 is listed as Coming soon.`;
  }

  // 7. Default concise helper
  const base = lookupBracket(4, catalog.fareMatrices, primaryRouteId, now);
  const km5 = lookupBracket(5, catalog.fareMatrices, primaryRouteId, now);
  return tl
    ? `Kumusta! Ako si HeroBot para sa e-Sakay Makati (${routeName}, ${operatingHours}). Ngayon: ${vehicles.length} live e-jeep sa mapa. Base fare (1-4 km): ${php(base.regular)} Regular / ${php(base.discounted)} Student-Senior-PWD; Buendia-Maysilo (5 km): ${php(km5.regular)} / ${php(km5.discounted)} (Sept 28, 2026 matrix). Magtanong tungkol sa ETA, pamasahe, Walk & Save, opisyal na sakayan, o SOS!`
    : `Hi! I'm HeroBot for e-Sakay Makati (${routeName}, ${operatingHours}). Live now: ${vehicles.length} active e-jeep${vehicles.length === 1 ? "" : "s"}. Base fare (1-4 km): ${php(base.regular)} Regular / ${php(base.discounted)} Student-Senior-PWD; Buendia-Maysilo (5 km): ${php(km5.regular)} / ${php(km5.discounted)} (Sept 28, 2026 matrix). Ask me about live ETAs, LTFRB fares, Walk & Save, designated loading stops, or emergency SOS!`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405, { Allow: "POST, OPTIONS" });
  }

  try {
    // 1. Enforce request body byte limit BEFORE JSON.parse
    const declaredLength = Number(req.headers.get("Content-Length") || 0);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return jsonResponse({ error: "Request payload exceeds 16 KB limit." }, 413);
    }

    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
      return jsonResponse({ error: "Request payload exceeds 16 KB limit." }, 413);
    }

    let payload: { message?: unknown; history?: unknown; lang?: unknown; weather?: unknown; gps?: unknown };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "Invalid JSON request body." }, 400);
    }

    const trimmedMessage = String(payload?.message ?? "").trim();
    if (!trimmedMessage || trimmedMessage.length > 2000) {
      return jsonResponse({ error: "Message is required (1 to 2000 characters)." }, 400);
    }

    const preferredLang: "en" | "fil" | undefined =
      payload?.lang === "fil" ? "fil" : payload?.lang === "en" ? "en" : undefined;

    const rawWeather = payload?.weather as Record<string, unknown> | undefined;
    const weatherContext =
      rawWeather &&
      typeof rawWeather === "object" &&
      typeof rawWeather.tempC === "number" &&
      Number.isFinite(rawWeather.tempC) &&
      typeof rawWeather.conditionLabel === "string"
        ? {
            tempC: rawWeather.tempC,
            conditionLabel: rawWeather.conditionLabel.slice(0, 60),
            advisory:
              typeof rawWeather.advisory === "string"
                ? rawWeather.advisory.slice(0, 200)
                : undefined,
          }
        : null;

    const rawGps = payload?.gps as Record<string, unknown> | undefined;
    const gpsContext =
      rawGps &&
      typeof rawGps === "object" &&
      typeof rawGps.latitude === "number" &&
      typeof rawGps.longitude === "number" &&
      Number.isFinite(rawGps.latitude) &&
      Number.isFinite(rawGps.longitude) &&
      Math.abs(rawGps.latitude) <= 90 &&
      Math.abs(rawGps.longitude) <= 180
        ? {
            latitude: rawGps.latitude,
            longitude: rawGps.longitude,
          }
        : null;

    const extraContext: HeroBotExtraContext = {
      lang: preferredLang,
      weather: weatherContext,
      gps: gpsContext,
    };

    const recentHistory = Array.isArray(payload?.history)
      ? payload.history
          .slice(-6)
          .filter(
            (item: unknown): item is { role: "user" | "assistant"; content: string } =>
              Boolean(item) &&
              typeof item === "object" &&
              ((item as Record<string, unknown>).role === "user" ||
                (item as Record<string, unknown>).role === "assistant") &&
              typeof (item as Record<string, unknown>).content === "string",
          )
          .map((item) => ({ role: item.role, content: item.content.trim().slice(0, 600) }))
          .filter((item) => item.content.length > 0)
      : [];

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const serviceDb = supabaseUrl && supabaseServiceKey
      ? createClient(supabaseUrl, supabaseServiceKey, { auth: { persistSession: false } })
      : null;

    // 2. Resolve optional signed-in identity (guests / anon commuters are fully allowed!)
    const authHeader = req.headers.get("Authorization") ?? "";
    const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    let resolvedUserId: string | null = null;

    if (supabaseUrl && supabaseAnonKey && bearerToken && bearerToken !== supabaseAnonKey) {
      try {
        const sessionDb = createClient(supabaseUrl, supabaseAnonKey, {
          global: { headers: { Authorization: authHeader } },
          auth: { persistSession: false },
        });
        const identity = await sessionDb.rpc("current_profile_id");
        if (!identity.error && typeof identity.data === "string" && identity.data) {
          resolvedUserId = identity.data;
          const account = await sessionDb
            .from("profiles")
            .select("status")
            .eq("id", resolvedUserId)
            .maybeSingle();
          if (account.data?.status === "suspended" || account.data?.status === "rejected") {
            return jsonResponse({ error: "Your account is not active." }, 403);
          }
        }
      } catch {
        // Invalid/expired token falls back cleanly to guest commuter mode.
        resolvedUserId = null;
      }
    }

    // 3. Enforce in-memory + DB per-IP / per-user rate limiting (15 req/min)
    const rateScopeKey = resolvedUserId
      ? `user:${resolvedUserId}`
      : await hashScopeKey("ip", extractClientIp(req));

    if (!checkMemoryRateLimit(rateScopeKey)) {
      return jsonResponse(
        { error: "Rate limit reached (15 requests/minute). Please wait a moment and try again." },
        429,
        { "Retry-After": "60" },
      );
    }

    if (serviceDb) {
      try {
        const budget = await serviceDb.rpc("claim_herobot_request", {
          p_scope_key: rateScopeKey,
          p_max_per_minute: RATE_LIMIT_MAX,
        });
        if (!budget.error && budget.data === false) {
          return jsonResponse(
            { error: "Rate limit reached (15 requests/minute). Please wait a moment and try again." },
            429,
            { "Retry-After": "60" },
          );
        }
      } catch {
        // Keep in-memory limiter active if DB rate table is temporarily unavailable.
      }
    }

    // 4. Load live public transit reference data + fleet snapshot
    const catalog: TransitCatalogSnapshot = {
      routes: [],
      terminals: [],
      fareMatrices: [],
      rideSegments: [],
      vehicles: [],
    };
    const now = Date.now();
    let contextText = buildTransitChatContext(null, null, { now });

    const readDb = supabaseUrl && supabaseAnonKey
      ? createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false } })
      : serviceDb;

    if (readDb) {
      try {
        const [routesRes, terminalsRes, fareMatricesRes, rideSegmentsRes, fleetRes] = await Promise.all([
          readDb.from("routes").select("*").order("is_coming_soon", { ascending: true }).limit(21),
          readDb.from("terminals").select("*").order("sequence_order").limit(201),
          readDb.from("passenger_fare_matrices").select("*").order("effective_from", { ascending: false }).limit(201),
          readDb.from("passenger_route_segments").select("*").order("id").limit(501),
          readDb.rpc("get_passenger_fleet_snapshot"),
        ]);

        if (!routesRes.error && Array.isArray(routesRes.data)) {
          catalog.routes = routesRes.data as Record<string, unknown>[];
        }
        if (!terminalsRes.error && Array.isArray(terminalsRes.data)) {
          catalog.terminals = terminalsRes.data as Record<string, unknown>[];
        }
        if (!fareMatricesRes.error && Array.isArray(fareMatricesRes.data)) {
          catalog.fareMatrices = fareMatricesRes.data as FareMatrix[];
        }
        if (!rideSegmentsRes.error && Array.isArray(rideSegmentsRes.data)) {
          catalog.rideSegments = rideSegmentsRes.data as RoadSegment[];
        }
        if (!fleetRes.error && Array.isArray(fleetRes.data?.vehicles)) {
          catalog.vehicles = fleetRes.data.vehicles as LiveVehicleRow[];
        }

        contextText = buildTransitChatContext(
          catalog.routes.length <= 20 ? catalog.routes : null,
          catalog.terminals.length <= 200 ? catalog.terminals : null,
          {
            fareMatrices: catalog.fareMatrices.length <= 200 ? catalog.fareMatrices : [],
            rideSegments: catalog.rideSegments.length <= 500 ? catalog.rideSegments : [],
            vehicles: catalog.vehicles,
            now,
          },
        );
      } catch {
        // Proceed with resilient built-in Sept 28, 2026 fallback data.
      }
    }

    const extraPromptLines: string[] = [];
    if (preferredLang === "fil") {
      extraPromptLines.push("- Language preference: Reply in natural, concise Filipino/Taglish.");
    } else if (preferredLang === "en") {
      extraPromptLines.push("- Language preference: Reply in concise English.");
    }
    if (weatherContext) {
      extraPromptLines.push(
        `- Live Makati weather: ${Math.round(weatherContext.tempC)}°C, ${weatherContext.conditionLabel}${weatherContext.advisory ? `. Advisory: ${weatherContext.advisory}` : "."}`,
      );
    }
    if (gpsContext) {
      const routeStops = catalog.terminals.filter(
        (s) => s.is_active !== false && !s.deleted_at && !s.is_sample,
      );
      const nearest = findNearestStopFromGps(gpsContext, routeStops);
      if (nearest) {
        const distLabel = nearest.meters >= 1000
          ? `${(nearest.meters / 1000).toFixed(2)} km`
          : `${nearest.meters} m`;
        extraPromptLines.push(`- Nearest official loading stop to commuter GPS: ${nearest.name} (~${distLabel}).`);
      }
    }
    const systemPrompt =
      contextText +
      buildCompactRatePromptAppendix(catalog, now) +
      (extraPromptLines.length > 0 ? `\n${extraPromptLines.join("\n")}` : "");
    const deepseekApiKey = Deno.env.get("DEEPSEEK_API_KEY") ?? "";

    // 5. Primary LLM: DeepSeek Chat with 12-second timeout + automatic smart transit fallback
    if (deepseekApiKey) {
      try {
        const response = await fetch("https://api.deepseek.com/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${deepseekApiKey}`,
          },
          body: JSON.stringify({
            model: "deepseek-chat",
            temperature: 0.2,
            max_tokens: 450,
            messages: [
              { role: "system", content: systemPrompt },
              ...recentHistory,
              { role: "user", content: trimmedMessage },
            ],
          }),
          signal: AbortSignal.timeout(DEEPSEEK_TIMEOUT_MS),
        });

        if (response.ok) {
          const data = await response.json();
          const reply = String(data?.choices?.[0]?.message?.content ?? "")
            .replace(/[*#`]/g, "")
            .replace(/\n{3,}/g, "\n\n")
            .trim();
          if (reply) {
            return jsonResponse({ reply, mode: "deepseek" });
          }
        }
      } catch {
        // Timeout or upstream failure falls through cleanly to deterministic transit fallback.
      }
    }

    // 6. Smart deterministic transit fallback (English / Taglish grounded in live Supabase data)
    const fallbackReply = buildSmartTransitFallback(trimmedMessage, catalog, now, extraContext);
    return jsonResponse({ reply: fallbackReply, mode: "transit_fallback" });
  } catch {
    return jsonResponse(
      { error: "HeroBot could not process your request right now. Please try again." },
      500,
    );
  }
});
