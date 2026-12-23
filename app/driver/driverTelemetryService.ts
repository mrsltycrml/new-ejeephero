import { supabase } from '../core/supabase';
import { OPERATOR_SPEED_CAP_KPH } from '../core/transitMath';
import type { GpsFix } from '../core/types';
import type { ActiveDriverShift } from './driverTypes';

const STALE_GPS_MS = 60_000;
const MAKATI_ROUTE1_FALLBACK_COORD = { latitude: 14.5547, longitude: 121.0244 };

export async function publishVehicleTelemetry(
  vehicleId: string,
  fix: GpsFix,
  capturedAtIso?: string,
): Promise<string> {
  const isoNow = capturedAtIso || new Date().toISOString();
  const safeSpeed = Number.isFinite(fix.speedKph)
    ? Math.max(0, Math.min(130, Number(fix.speedKph.toFixed(1))))
    : 0;
  const safeHeading =
    fix.heading != null && Number.isFinite(fix.heading)
      ? Number((((fix.heading % 360) + 360) % 360).toFixed(1))
      : null;
  const safeAccuracy = Number.isFinite(fix.accuracy)
    ? Math.max(0, Math.min(100_000, Number(fix.accuracy.toFixed(1))))
    : null;

  const { error } = await supabase.from('vehicle_positions').insert({
    vehicle_id: vehicleId,
    latitude: fix.latitude,
    longitude: fix.longitude,
    speed: safeSpeed,
    heading: safeHeading,
    accuracy: safeAccuracy,
    timestamp: isoNow,
    captured_at: isoNow,
  });

  if (error) {
    throw new Error(error.message || 'Telemetry publish failed.');
  }

  return isoNow;
}

export async function fetchShiftSpeedDeductions(userId: string, shiftId: string): Promise<number> {
  const { data, error } = await supabase
    .from('speed_events')
    .select('score_deduction')
    .eq('driver_id', userId)
    .eq('vehicle_id', shiftId);

  if (error || !Array.isArray(data)) return 0;
  return data.reduce((sum, row) => {
    const val = Number((row as { score_deduction?: unknown }).score_deduction);
    return sum + (Number.isFinite(val) ? val : 0);
  }, 0);
}

export async function logOverspeedEvent(params: {
  driverId: string;
  vehicleId: string;
  routeId: string;
  bodyNumber: string;
  plateNumber: string;
  latitude: number;
  longitude: number;
  speedKph: number;
}): Promise<boolean> {
  const speedRounded = Number(Math.max(OPERATOR_SPEED_CAP_KPH + 0.1, params.speedKph).toFixed(1));
  const { error } = await supabase.from('speed_events').insert({
    driver_id: params.driverId,
    vehicle_id: params.vehicleId,
    route_id: params.routeId,
    body_number: params.bodyNumber,
    plate_number: params.plateNumber,
    latitude: params.latitude,
    longitude: params.longitude,
    policy_type: 'operator_cap',
    zone_label: 'Makati e-Sakay Operator Cap',
    speed_kph: speedRounded,
    speed_limit_kph: OPERATOR_SPEED_CAP_KPH,
    limit_kph: OPERATOR_SPEED_CAP_KPH,
    score_deduction: 5,
  });
  return !error;
}

export async function dispatchDriverIncident(params: {
  incidentType: 'accident' | 'breakdown';
  shift: ActiveDriverShift;
  fix: GpsFix | null;
  notes?: string;
}): Promise<{ viaFallback: boolean }> {
  const requestId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  const fixAgeMs = params.fix ? Math.abs(Date.now() - params.fix.timestamp) : Infinity;
  const isFreshGps = Boolean(params.fix && fixAgeMs <= STALE_GPS_MS);

  const latitude = params.fix?.latitude ?? MAKATI_ROUTE1_FALLBACK_COORD.latitude;
  const longitude = params.fix?.longitude ?? MAKATI_ROUTE1_FALLBACK_COORD.longitude;
  const accuracy = params.fix?.accuracy ?? null;

  if (isFreshGps && params.fix) {
    const primary = await supabase.rpc('report_fleet_incident', {
      p_request_id: requestId,
      p_incident_type: params.incidentType,
      p_latitude: latitude,
      p_longitude: longitude,
      p_accuracy: accuracy,
      p_captured_at: new Date(params.fix.timestamp).toISOString(),
      p_vehicle_id: params.shift.id,
    });

    if (!primary.error) {
      return { viaFallback: false };
    }
  }

  // Fallback to `report_commuter_sos` if GPS is stale > 60s indoors or primary RPC declines.
  const fallback = await supabase.rpc('report_commuter_sos', {
    p_request_id: requestId,
    p_incident_type: params.incidentType,
    p_latitude: latitude,
    p_longitude: longitude,
    p_accuracy: accuracy,
    p_vehicle_body: params.shift.body_number,
    p_vehicle_plate: params.shift.plate_number,
    p_notes:
      params.notes ||
      (isFreshGps
        ? `Driver cockpit ${params.incidentType} report`
        : `Driver cockpit ${params.incidentType} report (indoor/stale GPS fallback)`),
  });

  if (fallback.error) {
    throw new Error(fallback.error.message || 'Could not dispatch fleet incident.');
  }

  return { viaFallback: true };
}
