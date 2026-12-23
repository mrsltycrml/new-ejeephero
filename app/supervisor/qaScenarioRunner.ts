import { supabase } from '../core/supabase';
import { QA_BODY_NUMBER, QA_PLATE_NUMBER } from './supervisorConstants';

export interface QaWaypoint {
  name: string;
  latitude: number;
  longitude: number;
}

export const FALLBACK_QA_STOPS: QaWaypoint[] = [
  { name: 'MRT Buendia / Zodiac St', latitude: 14.555717, longitude: 121.035331 },
  { name: 'Sen. Gil Puyat / Makati Ave', latitude: 14.560437, longitude: 121.030936 },
  { name: 'Jupiter St / Nicanor Garcia', latitude: 14.562866, longitude: 121.022287 },
  { name: 'J.P. Rizal / Makati Ave', latitude: 14.565532, longitude: 121.026584 },
  { name: 'Estrella–Pantaleon Bridge', latitude: 14.569797, longitude: 121.032134 },
  { name: 'Maysilo Circle / Mandaluyong City Hall', latitude: 14.577491, longitude: 121.034902 },
];

export const sleepMs = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms));

export async function activateQaTestVehicle(routeId: string, driverId: string): Promise<string> {
  const nowIso = new Date().toISOString();
  await supabase.from('vehicles').update({ is_active: false, ended_at: nowIso }).eq('is_active', true).eq('body_number', QA_BODY_NUMBER);
  await supabase.from('vehicles').update({ is_active: false, ended_at: nowIso }).eq('is_active', true).eq('driver_id', driverId);

  const basePayload = {
    driver_id: driverId,
    route_id: routeId,
    body_number: QA_BODY_NUMBER,
    plate_number: QA_PLATE_NUMBER,
    passenger_count: 9,
    max_capacity: 23,
    is_active: true,
  };

  let res = await supabase.from('vehicles').insert({ ...basePayload, is_sample: false }).select('id').single();
  if (res.error && /is_sample/i.test(res.error.message)) {
    res = await supabase.from('vehicles').insert(basePayload).select('id').single();
  }
  if (res.error || !res.data?.id) {
    throw new Error(res.error?.message || 'Failed to activate TEST-01 unit.');
  }
  return String(res.data.id);
}

export async function publishQaPosition(
  vehicleId: string,
  latitude: number,
  longitude: number,
  speed: number,
  heading = 45,
): Promise<void> {
  const nowIso = new Date().toISOString();
  const base = {
    vehicle_id: vehicleId,
    latitude,
    longitude,
    speed,
    heading,
    accuracy: 7,
    timestamp: nowIso,
    captured_at: nowIso,
  };
  let res = await supabase.from('vehicle_positions').insert({ ...base, is_sample: false });
  if (res.error && /is_sample/i.test(res.error.message)) {
    res = await supabase.from('vehicle_positions').insert(base);
  }
  if (res.error) throw new Error(res.error.message);
}

export async function ensureQaOverspeedRow(
  vehicleId: string,
  driverId: string,
  routeId: string,
  latitude: number,
  longitude: number,
): Promise<void> {
  const { data: existing } = await supabase.from('speed_events').select('id').eq('vehicle_id', vehicleId).limit(1);
  if (existing && existing.length > 0) return;

  await supabase.from('speed_events').insert({
    vehicle_id: vehicleId,
    driver_id: driverId,
    route_id: routeId,
    body_number: QA_BODY_NUMBER,
    plate_number: QA_PLATE_NUMBER,
    policy_type: 'operator_cap',
    zone_label: 'eSAKAY 20 km/h cap [SUPERVISOR TEST LAB]',
    speed_kph: 27,
    limit_kph: 20,
    score_deduction: 5,
    latitude,
    longitude,
  });
}
