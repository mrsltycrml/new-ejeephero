import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  parseSavedPlaces,
  recordRecentDestination,
  toggleFavoriteStop,
  type FavoriteStop,
  type RecentDestination,
  type SavedPlacesState,
} from './savedPlacesLogic';

export {
  parseSavedPlaces,
  recordRecentDestination,
  toggleFavoriteStop,
  type FavoriteStop,
  type FavoriteStopLabel,
  type RecentDestination,
  type SavedPlacesState,
} from './savedPlacesLogic';

const storageKey = (userId?: string) => `esakay:saved-places:${userId || 'guest'}`;

export async function loadSavedPlaces(userId?: string): Promise<SavedPlacesState> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId));
    return parseSavedPlaces(raw);
  } catch {
    return { favorites: [], recents: [] };
  }
}

export async function saveSavedPlaces(
  userId: string | undefined,
  state: SavedPlacesState,
): Promise<void> {
  try {
    await AsyncStorage.setItem(storageKey(userId), JSON.stringify(state));
  } catch {
    // Non-fatal if device storage is unavailable.
  }
}
