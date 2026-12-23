import { supabase } from '../core/supabase';
import type { ActiveDriverShift, AvailableFleetUnit } from './driverTypes';

function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeShiftRow(row: Record<string, unknown>): ActiveDriverShift {
  return {
    id: String(row.id),
    driver_id: String(row.driver_id),
    route_id: String(row.route_id),
    body_number: cleanText(row.body_number) || 'UNIT',
    plate_number: cleanText(row.plate_number) || 'N/A',
    passenger_count: Number.isFinite(Number(row.passenger_count)) ? Number(row.passenger_count) : 0,
    max_capacity:
      Number.isFinite(Number(row.max_capacity)) && Number(row.max_capacity) > 0
        ? Number(row.max_capacity)
        : 22,
    is_active: Boolean(row.is_active),
    created_at: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    ended_at: typeof row.ended_at === 'string' ? row.ended_at : null,
  };
}

/**
 * Checks if this driver already has an active open shift (`is_active = true`, `ended_at is null`)
 * so reloading `/driver` resumes the shift automatically.
 */
export async function fetchActiveDriverShift(userId: string): Promise<ActiveDriverShift | null> {
  const { data, error } = await supabase
    .from('vehicles')
    .select(
      'id, driver_id, route_id, body_number, plate_number, passenger_count, max_capacity, is_active, created_at, ended_at',
    )
    .eq('driver_id', userId)
    .eq('is_active', true)
    .is('ended_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return normalizeShiftRow(data as Record<string, unknown>);
}

/**
 * Loads available fleet units via `get_available_fleet_units`, falling back to
 * `fleet_registry_units` (`deleted_at is null`), and marks units active elsewhere.
 */
export async function fetchAvailableFleetUnits(userId: string): Promise<AvailableFleetUnit[]> {
  let rawUnits: Array<{ body_number?: string | null; plate_number?: string | null }> = [];

  const rpcRes = await supabase.rpc('get_available_fleet_units');
  if (!rpcRes.error && Array.isArray(rpcRes.data)) {
    rawUnits = rpcRes.data as Array<{ body_number?: string | null; plate_number?: string | null }>;
  } else {
    const tableRes = await supabase
      .from('fleet_registry_units')
      .select('body_number, plate_number')
      .is('deleted_at', null)
      .order('body_number', { ascending: true });
    if (!tableRes.error && Array.isArray(tableRes.data)) {
      rawUnits = tableRes.data as Array<{ body_number?: string | null; plate_number?: string | null }>;
    }
  }

  const busyBodies = new Set<string>();
  const activeRes = await supabase
    .from('vehicles')
    .select('body_number, driver_id')
    .eq('is_active', true)
    .is('ended_at', null);

  if (!activeRes.error && Array.isArray(activeRes.data)) {
    for (const row of activeRes.data as Array<{ body_number?: string | null; driver_id?: string | null }>) {
      const body = cleanText(row.body_number).toUpperCase();
      if (body && row.driver_id !== userId) {
        busyBodies.add(body);
      }
    }
  }

  const seen = new Map<string, AvailableFleetUnit>();
  for (const unit of rawUnits) {
    const body = cleanText(unit.body_number);
    const plate = cleanText(unit.plate_number);
    if (!body) continue;
    const key = body.toUpperCase();
    if (!seen.has(key)) {
      seen.set(key, {
        body_number: body,
        plate_number: plate || 'UNASSIGNED',
        in_use_elsewhere: busyBodies.has(key),
      });
    }
  }

  return Array.from(seen.values()).sort((a, b) => a.body_number.localeCompare(b.body_number));
}

export async function startDriverShift(params: {
  driverId: string;
  routeId: string;
  bodyNumber: string;
  plateNumber: string;
  maxCapacity: number;
  isAdmin?: boolean;
}): Promise<ActiveDriverShift> {
  const body = params.bodyNumber.trim();
  const plate = params.plateNumber.trim();
  const capacity = Math.max(8, Math.min(40, Math.round(params.maxCapacity || 22)));

  if (!body || !plate) {
    throw new Error('Body number and plate number are required.');
  }

  const insertShift = () =>
    supabase
      .from('vehicles')
      .insert({
        driver_id: params.driverId,
        route_id: params.routeId,
        body_number: body,
        plate_number: plate,
        is_active: true,
        passenger_count: 0,
        max_capacity: capacity,
      })
      .select(
        'id, driver_id, route_id, body_number, plate_number, passenger_count, max_capacity, is_active, created_at, ended_at',
      )
      .single();

  let { data, error } = await insertShift();

  if (error && params.isAdmin && /registered unit/i.test(error.message)) {
    const reg = await supabase
      .from('fleet_registry_units')
      .insert({ body_number: body, plate_number: plate });
    if (!reg.error) {
      const retry = await insertShift();
      data = retry.data;
      error = retry.error;
    }
  }

  if (error || !data) {
    throw new Error(error?.message || 'Unable to start shift. Verify unit selection and permissions.');
  }

  return normalizeShiftRow(data as Record<string, unknown>);
}

export async function endDriverShift(vehicleId: string): Promise<void> {
  const { error } = await supabase
    .from('vehicles')
    .update({
      is_active: false,
      passenger_count: 0,
      ended_at: new Date().toISOString(),
    })
    .eq('id', vehicleId);

  if (error) {
    throw new Error(error.message || 'Unable to end shift cleanly.');
  }
}

export async function updateVehicleOccupancy(vehicleId: string, passengerCount: number): Promise<void> {
  const safeCount = Math.max(0, Math.round(passengerCount));
  const { error } = await supabase
    .from('vehicles')
    .update({ passenger_count: safeCount })
    .eq('id', vehicleId)
    .eq('is_active', true);

  if (error) {
    throw new Error(error.message || 'Could not update passenger occupancy.');
  }
}
