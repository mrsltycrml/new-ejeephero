import { useEffect, useState } from 'react';
import { buildMakatiWeatherSnapshot, type MakatiWeatherSnapshot } from './weatherAdvisory';

const WEATHER_CACHE_KEY = 'ejeephero_makati_weather_v1';
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAKATI_LAT = 14.5665;
const MAKATI_LON = 121.0298;

function readCachedWeather(): MakatiWeatherSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MakatiWeatherSnapshot;
    if (!parsed || typeof parsed.tempC !== 'number' || typeof parsed.fetchedAt !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedWeather(snapshot: MakatiWeatherSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors.
  }
}

export function useMakatiWeather(enabled = true): MakatiWeatherSnapshot | null {
  const [weather, setWeather] = useState<MakatiWeatherSnapshot | null>(() => readCachedWeather());

  useEffect(() => {
    if (!enabled) return;
    const apiKey = import.meta.env.EXPO_PUBLIC_OPENWEATHER_API_KEY;
    if (!apiKey || typeof apiKey !== 'string') return;

    let cancelled = false;

    const load = async (force = false) => {
      const cached = readCachedWeather();
      if (!force && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
        if (!cancelled) setWeather(cached);
        return;
      }
      try {
        const res = await fetch(
          `https://api.openweathermap.org/data/2.5/weather?lat=${MAKATI_LAT}&lon=${MAKATI_LON}&units=metric&appid=${encodeURIComponent(apiKey)}`,
          { signal: AbortSignal.timeout(8000) },
        );
        if (!res.ok) return;
        const json = (await res.json()) as Parameters<typeof buildMakatiWeatherSnapshot>[0];
        const snapshot = buildMakatiWeatherSnapshot(json, Date.now());
        if (!snapshot) return;
        writeCachedWeather(snapshot);
        if (!cancelled) setWeather(snapshot);
      } catch {
        // Offline or blocked: keep last cached snapshot silently.
      }
    };

    void load(false);
    const timer = window.setInterval(() => void load(true), CACHE_TTL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [enabled]);

  return weather;
}
