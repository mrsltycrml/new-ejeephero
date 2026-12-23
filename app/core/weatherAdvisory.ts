export type WeatherSeverity = 'clear' | 'cloudy' | 'rain' | 'storm' | 'heat';

export interface MakatiWeatherSnapshot {
  tempC: number;
  feelsLikeC: number;
  conditionId: number;
  conditionLabel: string;
  windKph: number;
  humidityPct: number;
  severity: WeatherSeverity;
  commuterTipEn: string;
  commuterTipFil: string;
  driverTipEn: string;
  driverTipFil: string;
  fetchedAt: number;
}

export interface WeatherAdvisory {
  severity: WeatherSeverity;
  commuterTipEn: string;
  commuterTipFil: string;
  driverTipEn: string;
  driverTipFil: string;
}

/**
 * Pure OpenWeather condition + temperature classifier for Makati e-Sakay operations.
 * Safe in Node.js unit tests (no browser globals).
 */
export function classifyWeatherAdvisory(
  conditionId: number,
  tempC: number,
  feelsLikeC: number,
): WeatherAdvisory {
  const safeId = Number.isFinite(conditionId) ? Math.round(conditionId) : 800;
  const safeTemp = Number.isFinite(tempC) ? tempC : 28;
  const safeFeels = Number.isFinite(feelsLikeC) ? feelsLikeC : safeTemp;

  if (safeId >= 200 && safeId <= 299) {
    return {
      severity: 'storm',
      commuterTipEn: 'Thunderstorm in Makati — expect slower e-jeep boarding and wait under covered stops.',
      commuterTipFil: 'May bagyo/kulog sa Makati — maghintay sa may silong na sakayan at asahan ang mas mabagal na biyahe.',
      driverTipEn: 'Storm caution: turn on hazard/headlights, extend braking distance, and keep speed well below 15 km/h.',
      driverTipFil: 'Babala sa bagyo: buksan ang ilaw, dagdagan ang distansya sa preno, at bagalan sa ilalim ng 15 km/h.',
    };
  }

  if (safeId >= 300 && safeId <= 599) {
    return {
      severity: 'rain',
      commuterTipEn: 'Light to heavy rain reported — carry an umbrella and allow extra walking time to official stops.',
      commuterTipFil: 'May ulan sa Makati — magdala ng payong at maglaan ng dagdag na oras sa paglakad patungong sakayan.',
      driverTipEn: 'Wet roads on Route 1 — drive smoothly, allow extra stopping distance, and stay below 18 km/h.',
      driverTipFil: 'Madulas ang kalsada sa Route 1 — dahan-dahan sa pagpreno at panatilihin ang bilis na mababa sa 18 km/h.',
    };
  }

  if (safeFeels >= 36 || safeTemp >= 35) {
    return {
      severity: 'heat',
      commuterTipEn: `High heat index (feels like ${Math.round(safeFeels)}°C) — hydrate and wait in shaded stop bays.`,
      commuterTipFil: `Mataas ang init (parang ${Math.round(safeFeels)}°C) — uminom ng tubig at sumilong habang naghihintay.`,
      driverTipEn: 'High cabin heat alert — keep air circulation/AC steady and monitor battery temperature.',
      driverTipFil: 'Mataas ang init — panatilihing maayos ang bentilasyon/AC at bantayan ang baterya.',
    };
  }

  if (safeId >= 801 && safeId <= 804) {
    return {
      severity: 'cloudy',
      commuterTipEn: 'Partly cloudy over Makati — comfortable conditions for walking to Route 1 stops.',
      commuterTipFil: 'Maulap sa Makati — maayos ang panahon para sa paglakad patungong sakayan.',
      driverTipEn: 'Good visibility across Route 1. Maintain standard 20 km/h e-Sakay speed cap.',
      driverTipFil: 'Maayos ang paningin sa Route 1. Panatilihin ang 20 km/h na limitasyon.',
    };
  }

  return {
    severity: 'clear',
    commuterTipEn: 'Clear Makati skies — smooth visibility along MRT Buendia to Maysilo Circle.',
    commuterTipFil: 'Maaliwalas sa Makati — maganda ang biyahe mula MRT Buendia hanggang Maysilo Circle.',
    driverTipEn: 'Clear road conditions. Maintain safe 20 km/h e-Sakay cruise speed.',
    driverTipFil: 'Malinaw ang daan. Panatilihin ang ligtas na 20 km/h na takbo.',
  };
}

export function buildMakatiWeatherSnapshot(
  raw: {
    main?: { temp?: number; feels_like?: number; humidity?: number };
    weather?: Array<{ id?: number; main?: string; description?: string }>;
    wind?: { speed?: number };
  },
  fetchedAt = Date.now(),
): MakatiWeatherSnapshot | null {
  const tempC = Number(raw.main?.temp);
  if (!Number.isFinite(tempC)) return null;
  const feelsLikeRaw = Number(raw.main?.feels_like);
  const feelsLikeC = Number.isFinite(feelsLikeRaw) ? feelsLikeRaw : tempC;
  const humidityRaw = Number(raw.main?.humidity);
  const humidityPct = Number.isFinite(humidityRaw) ? Math.round(humidityRaw) : 0;
  const windMs = Number(raw.wind?.speed);
  const windKph = Number.isFinite(windMs) ? Number((windMs * 3.6).toFixed(1)) : 0;
  const first = Array.isArray(raw.weather) ? raw.weather[0] : undefined;
  const conditionId = Number.isFinite(Number(first?.id)) ? Number(first?.id) : 800;
  const conditionLabel =
    typeof first?.main === 'string' && first.main.trim() ? first.main.trim() : 'Clear';

  const advisory = classifyWeatherAdvisory(conditionId, tempC, feelsLikeC);
  return {
    tempC: Number(tempC.toFixed(1)),
    feelsLikeC: Number(feelsLikeC.toFixed(1)),
    conditionId,
    conditionLabel,
    windKph,
    humidityPct,
    fetchedAt,
    ...advisory,
  };
}
