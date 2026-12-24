// Verified Makati Route 1 reference geometry & Objective 6 QA statistics helpers.

export type SupervisorPageId =
  | 'map'
  | 'routes'
  | 'incidents'
  | 'compliance'
  | 'scorecards'
  | 'roster'
  | 'qalab';

export type PeriodFilter = 'today' | '7d' | '30d' | 'all';

export interface ServiceNoticeRow {
  id: string;
  route_id: string | null;
  notice_type: 'delay' | 'detour' | 'closure';
  title: string;
  body: string;
  starts_at: string;
  expires_at: string;
  cancelled_at: string | null;
  created_at: string;
}

export interface FleetRegistryUnitRow {
  id: string;
  body_number: string;
  plate_number: string | null;
  route_name: string;
  assigned_driver: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface GeofenceRefPoint {
  id: string;
  label: string;
  zone: 'authorized' | 'unauthorized';
  latitude: number;
  longitude: number;
  radiusMeters?: number;
  note: string;
}

export const ROUTE1_OUTBOUND_ID = '550e8400-e29b-41d4-a716-446655440000';
export const ROUTE1_DEFAULT_NAME = 'Route 1: MRT Buendia → Mandaluyong City Hall';
export const QA_BODY_NUMBER = 'TEST-01';
export const QA_PLATE_NUMBER = 'TEST-LAB';

// Fallback Route 1 coordinates ([lng, lat] GeoJSON order) snapped to OSM Makati-Mandaluyong corridor.
export const ROUTE1_FALLBACK_POLYLINE: [number, number][] = [
  [121.0353314, 14.555717], [121.0338713, 14.5573644], [121.0321575, 14.5593255],
  [121.0300644, 14.5610651], [121.0281673, 14.5620699], [121.0261061, 14.5627079],
  [121.0240274, 14.5629187], [121.0222873, 14.5628661], [121.0229096, 14.5650002],
  [121.0235811, 14.5666495], [121.0265841, 14.565532], [121.0293216, 14.5644399],
  [121.0305542, 14.5669736], [121.0308934, 14.5684889], [121.0321339, 14.5697969],
  [121.0312517, 14.5704608], [121.0289924, 14.5725629], [121.0310424, 14.574586],
  [121.0331487, 14.5766643], [121.0346977, 14.5767199], [121.0344662, 14.5781694],
  [121.0331516, 14.5782172], [121.0331371, 14.5767939],
];

// Real-coordinate Makati Route 1 reference points for Chrome DevTools Sensors geofence demo.
export const GEOFENCE_REFERENCE_POINTS: GeofenceRefPoint[] = [
  {
    id: 'auth-buendia',
    label: 'MRT Buendia / Zodiac St (Stop 1)',
    zone: 'authorized',
    latitude: 14.555717,
    longitude: 121.035331,
    radiusMeters: 60,
    note: 'Designated origin loading terminal — no geofence warning.',
  },
  {
    id: 'auth-jupiter',
    label: 'Jupiter St / Nicanor Garcia (Stop 2)',
    zone: 'authorized',
    latitude: 14.562866,
    longitude: 121.022287,
    radiusMeters: 50,
    note: 'Designated Makati CBD stop — legal boarding zone.',
  },
  {
    id: 'auth-maysilo',
    label: 'Maysilo Circle / Mandaluyong City Hall (End)',
    zone: 'authorized',
    latitude: 14.577491,
    longitude: 121.034902,
    radiusMeters: 65,
    note: 'Designated turnaround terminal — legal alighting/boarding.',
  },
  {
    id: 'unauth-buendia-mid',
    label: 'Sen. Gil Puyat Mid-Block (Between Stops)',
    zone: 'unauthorized',
    latitude: 14.560437,
    longitude: 121.030936,
    note: 'On Route 1 corridor (~8 m off line) but > 300 m outside any stop — triggers Amber Geofence Banner after 8 s dwell.',
  },
  {
    id: 'unauth-makati-ave',
    label: 'J.P. Rizal / Makati Ave Mid-Block',
    zone: 'unauthorized',
    latitude: 14.565532,
    longitude: 121.026584,
    note: 'Inside corridor (< 15 m) outside legal stop geofences — triggers educational walk-to-nearest-stop banner.',
  },
  {
    id: 'unauth-bridge',
    label: 'Estrella–Pantaleon Bridge Approach',
    zone: 'unauthorized',
    latitude: 14.569797,
    longitude: 121.032134,
    note: 'No-loading bridge corridor segment — triggers unauthorized-zone alert.',
  },
];

export interface GeoAccuracyStats {
  count: number;
  meanMeters: number;
  rmseMeters: number;
  minMeters: number;
  maxMeters: number;
  cep95Meters: number;
}

export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function computeGeoAccuracyStats(errorsMeters: number[]): GeoAccuracyStats {
  const count = errorsMeters.length;
  if (count === 0) {
    return { count: 0, meanMeters: 0, rmseMeters: 0, minMeters: 0, maxMeters: 0, cep95Meters: 0 };
  }
  const sorted = [...errorsMeters].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const sqSum = sorted.reduce((acc, v) => acc + v * v, 0);
  return {
    count,
    meanMeters: sum / count,
    rmseMeters: Math.sqrt(sqSum / count),
    minMeters: sorted[0],
    maxMeters: sorted[count - 1],
    cep95Meters: percentile(sorted, 95),
  };
}

export interface LoadBenchStats {
  workload: string;
  concurrency: number;
  p50Ms: number;
  p95Ms: number;
  meanMs: number;
  maxMs: number;
  successCount: number;
  totalCount: number;
  successPct: number;
  note: string;
}

export function computeLoadStats(
  workload: string,
  concurrency: number,
  latenciesMs: number[],
  successCount: number,
  note: string,
): LoadBenchStats {
  const totalCount = latenciesMs.length;
  if (totalCount === 0) {
    return { workload, concurrency, p50Ms: 0, p95Ms: 0, meanMs: 0, maxMs: 0, successCount: 0, totalCount: 0, successPct: 0, note };
  }
  const sorted = [...latenciesMs].sort((a, b) => a - b);
  const meanMs = sorted.reduce((acc, v) => acc + v, 0) / totalCount;
  return {
    workload,
    concurrency,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    meanMs,
    maxMs: sorted[totalCount - 1],
    successCount,
    totalCount,
    successPct: (successCount / totalCount) * 100,
    note,
  };
}

export function filterByPeriod<T extends { created_at?: string | null }>(rows: T[], period: PeriodFilter): T[] {
  if (period === 'all') return rows;
  const now = Date.now();
  let cutoffMs = 0;
  if (period === 'today') {
    const manilaNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Manila' }));
    manilaNow.setHours(0, 0, 0, 0);
    // Offset Manila midnight back to UTC epoch (+8h).
    cutoffMs = Date.now() - (Date.now() - manilaNow.getTime());
    const manilaDateStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
    cutoffMs = Date.parse(`${manilaDateStr}T00:00:00+08:00`);
  } else if (period === '7d') {
    cutoffMs = now - 7 * 86_400_000;
  } else if (period === '30d') {
    cutoffMs = now - 30 * 86_400_000;
  }
  return rows.filter(r => {
    const t = r.created_at ? Date.parse(r.created_at) : NaN;
    return Number.isFinite(t) && t >= cutoffMs;
  });
}

export function normalizeRouteLineOrEmpty(coords: unknown): [number, number][] {
  if (!Array.isArray(coords) || coords.length < 2) return [];
  const parsed: [number, number][] = [];
  for (const pt of coords) {
    if (Array.isArray(pt) && pt.length >= 2) {
      const a = Number(pt[0]);
      const b = Number(pt[1]);
      if (Number.isFinite(a) && Number.isFinite(b)) {
        // Handle [lng, lat] vs [lat, lng] cleanly for Philippines (~121, ~14.5).
        parsed.push(Math.abs(a) > 90 ? [a, b] : [b, a]);
      }
    } else if (pt && typeof pt === 'object') {
      const obj = pt as { lat?: unknown; lng?: unknown; latitude?: unknown; longitude?: unknown };
      const lat = Number(obj.latitude ?? obj.lat);
      const lng = Number(obj.longitude ?? obj.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        parsed.push([lng, lat]);
      }
    }
  }
  return parsed.length >= 2 ? parsed : [];
}

export function normalizeRouteCoordinates(coords: unknown): [number, number][] {
  const parsed = normalizeRouteLineOrEmpty(coords);
  return parsed.length >= 2 ? parsed : ROUTE1_FALLBACK_POLYLINE;
}
