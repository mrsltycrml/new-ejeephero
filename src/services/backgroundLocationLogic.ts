import {
  fromDeviceLocation,
  locationQuality,
  type MeasuredFix,
} from './locationQuality.ts';

export const DRIVER_SHIFT_LOCATION_TASK = 'ejeephero-driver-shift-location';
export const ACTIVE_SHIFT_STORAGE_KEY = 'esakay:active-driver-shift';

export type StoredActiveShift = {
  vehicleId: string;
  routeId: string;
};

export type BackgroundLocationSample = {
  timestamp: number;
  coords: {
    latitude: number;
    longitude: number;
    accuracy?: number | null;
    speed?: number | null;
    heading?: number | null;
  };
};

export async function processBackgroundLocations(
  locations: BackgroundLocationSample[] | undefined | null,
  activeShift: StoredActiveShift | null,
  publishFn: (vehicleId: string, fix: MeasuredFix) => Promise<void>,
  now = Date.now(),
): Promise<{ published: boolean; fix?: MeasuredFix }> {
  if (!activeShift?.vehicleId || !Array.isArray(locations) || locations.length === 0) {
    return { published: false };
  }
  const validFixes = locations
    .map(sample =>
      fromDeviceLocation({
        timestamp: sample.timestamp,
        coords: {
          latitude: sample.coords.latitude,
          longitude: sample.coords.longitude,
          accuracy: sample.coords.accuracy ?? null,
          speed: sample.coords.speed ?? null,
          heading: sample.coords.heading ?? null,
        },
      }),
    )
    .filter(fix => locationQuality(fix, now) === 'live')
    .sort((a, b) => a.timestamp - b.timestamp);

  const latest = validFixes[validFixes.length - 1];
  if (!latest) return { published: false };

  await publishFn(activeShift.vehicleId, latest);
  return { published: true, fix: latest };
}
