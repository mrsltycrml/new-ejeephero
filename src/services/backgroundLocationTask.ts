import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { offlineTransit } from './offlineTransitService';
import {
  ACTIVE_SHIFT_STORAGE_KEY,
  DRIVER_SHIFT_LOCATION_TASK,
  processBackgroundLocations,
  type BackgroundLocationSample,
  type StoredActiveShift,
} from './backgroundLocationLogic';

export { DRIVER_SHIFT_LOCATION_TASK, processBackgroundLocations };
export type BackgroundTrackingMode = 'background' | 'foreground_only';

if (Platform.OS !== 'web' && typeof TaskManager?.defineTask === 'function') {
  TaskManager.defineTask(DRIVER_SHIFT_LOCATION_TASK, async ({ data, error }) => {
    if (error) return;
    try {
      const raw = await AsyncStorage.getItem(ACTIVE_SHIFT_STORAGE_KEY);
      if (!raw) return;
      const activeShift = JSON.parse(raw) as StoredActiveShift | null;
      const payload = data as { locations?: BackgroundLocationSample[] } | undefined;
      await processBackgroundLocations(
        payload?.locations,
        activeShift,
        (vehicleId, fix) => offlineTransit.publishPosition(vehicleId, fix),
      );
    } catch {
      // Next foreground or background reading retries automatically.
    }
  });
}

export async function startDriverBackgroundTracking(
  vehicleId: string,
  routeId: string,
): Promise<BackgroundTrackingMode> {
  if (Platform.OS === 'web') return 'foreground_only';
  try {
    await AsyncStorage.setItem(
      ACTIVE_SHIFT_STORAGE_KEY,
      JSON.stringify({ vehicleId, routeId } satisfies StoredActiveShift),
    );
    const currentBg = await Location.getBackgroundPermissionsAsync();
    const bgStatus =
      currentBg.status === 'granted'
        ? currentBg.status
        : (await Location.requestBackgroundPermissionsAsync()).status;
    if (bgStatus !== 'granted') return 'foreground_only';

    const started = await Location.hasStartedLocationUpdatesAsync(DRIVER_SHIFT_LOCATION_TASK);
    if (!started) {
      await Location.startLocationUpdatesAsync(DRIVER_SHIFT_LOCATION_TASK, {
        accuracy: Location.Accuracy.High,
        timeInterval: 5000,
        distanceInterval: 0,
        showsBackgroundLocationIndicator: true,
        pausesUpdatesAutomatically: false,
        foregroundService: {
          notificationTitle: 'eSAKAY shift active',
          notificationBody: 'Sharing live e-jeep location while on duty.',
          notificationColor: '#13263F',
        },
      });
    }
    return 'background';
  } catch {
    return 'foreground_only';
  }
}

export async function stopDriverBackgroundTracking(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await AsyncStorage.removeItem(ACTIVE_SHIFT_STORAGE_KEY);
    const started = await Location.hasStartedLocationUpdatesAsync(DRIVER_SHIFT_LOCATION_TASK);
    if (started) {
      await Location.stopLocationUpdatesAsync(DRIVER_SHIFT_LOCATION_TASK);
    }
  } catch {
    // Ignore cleanup errors when task manager or location service is unavailable.
  }
}
