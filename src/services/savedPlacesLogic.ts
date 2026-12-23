export type FavoriteStopLabel = 'home' | 'work' | 'saved';

export type FavoriteStop = {
  id: string;
  route_id: string;
  name: string;
  label: FavoriteStopLabel;
};

export type RecentDestination = {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  usedAt: number;
};

export type SavedPlacesState = {
  favorites: FavoriteStop[];
  recents: RecentDestination[];
};

export function parseSavedPlaces(raw: string | null | undefined): SavedPlacesState {
  if (!raw) return { favorites: [], recents: [] };
  try {
    const parsed = JSON.parse(raw) as Partial<SavedPlacesState> | null;
    const favorites = Array.isArray(parsed?.favorites)
      ? parsed.favorites.filter(
          (f): f is FavoriteStop =>
            Boolean(f) &&
            typeof f.id === 'string' &&
            typeof f.route_id === 'string' &&
            typeof f.name === 'string' &&
            (f.label === 'home' || f.label === 'work' || f.label === 'saved'),
        )
      : [];
    const recents = Array.isArray(parsed?.recents)
      ? parsed.recents.filter(
          (r): r is RecentDestination =>
            Boolean(r) &&
            typeof r.id === 'string' &&
            typeof r.name === 'string' &&
            typeof r.address === 'string' &&
            Number.isFinite(r.latitude) &&
            Number.isFinite(r.longitude) &&
            Number.isFinite(r.usedAt),
        )
      : [];
    return { favorites, recents };
  } catch {
    return { favorites: [], recents: [] };
  }
}

export function toggleFavoriteStop(
  list: FavoriteStop[],
  stop: { id: string; route_id: string; name: string },
  label: FavoriteStopLabel = 'saved',
  max = 6,
): FavoriteStop[] {
  const existing = list.find(item => item.id === stop.id);
  if (existing && existing.label === label) {
    return list.filter(item => item.id !== stop.id);
  }
  const filtered = list.filter(item => {
    if (item.id === stop.id) return false;
    if ((label === 'home' || label === 'work') && item.label === label) return false;
    return true;
  });
  return [{ id: stop.id, route_id: stop.route_id, name: stop.name, label }, ...filtered].slice(0, max);
}

export function recordRecentDestination(
  list: RecentDestination[],
  place: { id: string; name: string; address: string; latitude: number; longitude: number },
  now = Date.now(),
  max = 5,
): RecentDestination[] {
  const next: RecentDestination = {
    id: place.id,
    name: place.name,
    address: place.address,
    latitude: place.latitude,
    longitude: place.longitude,
    usedAt: now,
  };
  return [next, ...list.filter(item => item.id !== place.id)].slice(0, max);
}
