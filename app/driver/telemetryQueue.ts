import { createUuid } from '../core/liveTracking.ts';
import type { GpsFix } from '../core/types.ts';

export const TELEMETRY_QUEUE_STORAGE_KEY = 'ejeephero_driver_telemetry_queue_v1';
export const MAX_TELEMETRY_QUEUE_ITEMS = 60;
export const MAX_RLS_TELEMETRY_AGE_MS = 55_000;
export const MAX_BACKFILL_TELEMETRY_AGE_MS = 14 * 60 * 1000;

export interface QueuedTelemetryItem {
  id?: string;
  vehicleId: string;
  fix: GpsFix;
  capturedAtIso: string;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readQueue(storage?: StorageLike | null): QueuedTelemetryItem[] {
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(TELEMETRY_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is QueuedTelemetryItem =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as QueuedTelemetryItem).vehicleId === 'string' &&
              typeof (item as QueuedTelemetryItem).capturedAtIso === 'string' &&
              (item as QueuedTelemetryItem).fix &&
              Number.isFinite((item as QueuedTelemetryItem).fix.latitude) &&
              Number.isFinite((item as QueuedTelemetryItem).fix.longitude),
          ),
      )
      .map((item) => ({
        ...item,
        id: typeof item.id === 'string' && item.id.length > 0 ? item.id : createUuid(),
      }));
  } catch {
    return [];
  }
}

function writeQueue(items: QueuedTelemetryItem[], storage?: StorageLike | null): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    if (items.length === 0) {
      store.removeItem(TELEMETRY_QUEUE_STORAGE_KEY);
      return;
    }
    const capped = items.slice(-MAX_TELEMETRY_QUEUE_ITEMS);
    store.setItem(TELEMETRY_QUEUE_STORAGE_KEY, JSON.stringify(capped));
  } catch {
    // Ignore storage quota issues
  }
}

export function enqueueTelemetryItem(
  item: QueuedTelemetryItem,
  storage?: StorageLike | null,
): number {
  const current = readQueue(storage);
  const withId: QueuedTelemetryItem = {
    ...item,
    id: item.id && item.id.length > 0 ? item.id : createUuid(),
  };
  const next = [...current, withId].slice(-MAX_TELEMETRY_QUEUE_ITEMS);
  writeQueue(next, storage);
  return next.length;
}

export function peekTelemetryItems(
  limit = 5,
  storage?: StorageLike | null,
): QueuedTelemetryItem[] {
  if (limit <= 0) return [];
  return readQueue(storage).slice(0, limit);
}

export function removeTelemetryItemsById(
  ids: ReadonlySet<string>,
  storage?: StorageLike | null,
): number {
  if (ids.size === 0) return readQueue(storage).length;
  const remaining = readQueue(storage).filter((item) => !item.id || !ids.has(item.id));
  writeQueue(remaining, storage);
  return remaining.length;
}

export function pruneTelemetryQueue(
  keep: (item: QueuedTelemetryItem) => boolean,
  storage?: StorageLike | null,
): number {
  const current = readQueue(storage);
  const remaining = current.filter(keep);
  if (remaining.length !== current.length) {
    writeQueue(remaining, storage);
  }
  return remaining.length;
}

export function dropTelemetryItems(
  count: number,
  storage?: StorageLike | null,
): number {
  if (count <= 0) return readQueue(storage).length;
  const remaining = readQueue(storage).slice(count);
  writeQueue(remaining, storage);
  return remaining.length;
}

export function getTelemetryQueueSize(storage?: StorageLike | null): number {
  return readQueue(storage).length;
}

export function clearTelemetryQueue(storage?: StorageLike | null): void {
  writeQueue([], storage);
}

export function isTelemetryItemEligibleForShift(
  item: QueuedTelemetryItem,
  activeVehicleId: string,
  shiftCreatedAtIso?: string | null,
  nowMs = Date.now(),
): boolean {
  if (item.vehicleId !== activeVehicleId) return false;
  const ts = Date.parse(item.capturedAtIso);
  if (!Number.isFinite(ts)) return false;
  if (nowMs - ts > MAX_BACKFILL_TELEMETRY_AGE_MS) return false;
  if (ts > nowMs + 15_000) return false;
  if (shiftCreatedAtIso) {
    const shiftStartMs = Date.parse(shiftCreatedAtIso);
    if (Number.isFinite(shiftStartMs) && ts < shiftStartMs - 5_000) {
      return false;
    }
  }
  return true;
}

export function partitionQueuedTelemetryItems(
  items: ReadonlyArray<QueuedTelemetryItem>,
  activeVehicleId: string,
  shiftCreatedAtIso?: string | null,
  nowMs = Date.now(),
): {
  fresh: QueuedTelemetryItem[];
  backfill: QueuedTelemetryItem[];
  expired: QueuedTelemetryItem[];
} {
  const fresh: QueuedTelemetryItem[] = [];
  const backfill: QueuedTelemetryItem[] = [];
  const expired: QueuedTelemetryItem[] = [];

  for (const item of items) {
    if (!isTelemetryItemEligibleForShift(item, activeVehicleId, shiftCreatedAtIso, nowMs)) {
      expired.push(item);
      continue;
    }
    const ts = Date.parse(item.capturedAtIso);
    if (nowMs - ts <= MAX_RLS_TELEMETRY_AGE_MS) {
      fresh.push(item);
    } else {
      backfill.push(item);
    }
  }

  return { fresh, backfill, expired };
}
