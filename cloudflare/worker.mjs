const prefixes = ['/transit/', '/boundaries/', '/releases/'];
const contentTypes = {
  json: 'application/json',
  apk: 'application/vnd.android.package-archive',
  png: 'image/png',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.openfreemap.org",
  "font-src 'self' data: https://*.openfreemap.org",
  "worker-src 'self' blob:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.openfreemap.org",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_BUCKETS = 1000;
const WEATHER_RATE_LIMIT = 60;
const GEOCODE_RATE_LIMIT = 30;
const UPSTREAM_TIMEOUT_MS = 5000;

const weatherRateBuckets = new Map();
const geocodeRateBuckets = new Map();

const GEOCODE_ADDRESS_FIELDS = [
  'road',
  'pedestrian',
  'footway',
  'neighbourhood',
  'quarter',
  'suburb',
  'village',
  'city_district',
  'city',
  'town',
  'municipality',
];

function applySecurityHeaders(headers, { crossOriginResource = false } = {}) {
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Resource-Policy', crossOriginResource ? 'cross-origin' : 'same-origin');
}

function jsonResponse(body, status, extraHeaders = {}, options = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  for (const [key, value] of Object.entries(extraHeaders)) {
    headers.set(key, value);
  }
  applySecurityHeaders(headers, options);
  return new Response(JSON.stringify(body), { status, headers });
}

function textResponse(body, status, extraHeaders = {}, options = {}) {
  const headers = new Headers({ 'Content-Type': 'text/plain; charset=utf-8' });
  for (const [key, value] of Object.entries(extraHeaders)) {
    headers.set(key, value);
  }
  applySecurityHeaders(headers, options);
  return new Response(body, { status, headers });
}

function getClientIp(request) {
  const cfIp = request.headers.get('CF-Connecting-IP')?.trim();
  if (cfIp) return cfIp;
  const forwardedFor = request.headers.get('X-Forwarded-For');
  if (forwardedFor) {
    const first = forwardedFor.split(',')[0]?.trim();
    if (first) return first;
  }
  return 'unknown';
}

function checkRateLimit(buckets, ip, limit, windowMs = RATE_LIMIT_WINDOW_MS, now = Date.now()) {
  if (buckets.size > RATE_LIMIT_MAX_BUCKETS) {
    for (const [key, entry] of buckets) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }
  const existing = buckets.get(ip);
  if (!existing || existing.resetAt <= now) {
    buckets.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= limit) {
    return false;
  }
  existing.count += 1;
  return true;
}

function projectWeatherPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const mainRaw = raw.main && typeof raw.main === 'object' && !Array.isArray(raw.main) ? raw.main : {};
  const windRaw = raw.wind && typeof raw.wind === 'object' && !Array.isArray(raw.wind) ? raw.wind : {};
  const weatherRaw = Array.isArray(raw.weather) ? raw.weather : [];

  const main = {};
  if (typeof mainRaw.temp === 'number' && Number.isFinite(mainRaw.temp)) main.temp = mainRaw.temp;
  if (typeof mainRaw.feels_like === 'number' && Number.isFinite(mainRaw.feels_like)) main.feels_like = mainRaw.feels_like;
  if (typeof mainRaw.humidity === 'number' && Number.isFinite(mainRaw.humidity)) main.humidity = mainRaw.humidity;

  const weather = weatherRaw
    .slice(0, 3)
    .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
    .map((item) => {
      const projected = {};
      if (typeof item.id === 'number' && Number.isFinite(item.id)) projected.id = item.id;
      if (typeof item.main === 'string') projected.main = item.main.slice(0, 64);
      if (typeof item.description === 'string') projected.description = item.description.slice(0, 128);
      return projected;
    })
    .filter((entry) => Object.keys(entry).length > 0);

  const wind = {};
  if (typeof windRaw.speed === 'number' && Number.isFinite(windRaw.speed)) wind.speed = windRaw.speed;

  return { main, weather, wind };
}

function projectReverseGeocodePayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const projected = {};
  if (typeof raw.display_name === 'string') {
    projected.display_name = raw.display_name.slice(0, 512);
  }
  const addressRaw = raw.address && typeof raw.address === 'object' && !Array.isArray(raw.address) ? raw.address : null;
  if (addressRaw) {
    const address = {};
    for (const field of GEOCODE_ADDRESS_FIELDS) {
      const value = addressRaw[field];
      if (typeof value === 'string') {
        address[field] = value.slice(0, 160);
      }
    }
    projected.address = address;
  }
  return projected;
}

async function handleMakatiWeather(request, env) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    return textResponse('Method not allowed', 405, { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' });
  }
  if (!checkRateLimit(weatherRateBuckets, getClientIp(request), WEATHER_RATE_LIMIT)) {
    return jsonResponse({ error: 'Too many requests. Please try again later.' }, 429, { 'Retry-After': '60' });
  }
  const apiKey = env?.OPENWEATHER_API_KEY;
  if (!apiKey || typeof apiKey !== 'string') {
    return jsonResponse({ error: 'Weather service not configured.' }, 503);
  }

  const upstreamUrl = `https://api.openweathermap.org/data/2.5/weather?lat=14.5665&lon=121.0298&units=metric&appid=${encodeURIComponent(
    apiKey,
  )}`;

  try {
    const upstream = await fetch(upstreamUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      cf: { cacheTtl: 600, cacheEverything: true },
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return jsonResponse({ error: 'Weather provider unavailable.' }, 502);
    }
    const headers = new Headers({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=600',
    });
    applySecurityHeaders(headers);
    if (request.method === 'HEAD') {
      await upstream.body?.cancel();
      return new Response(null, { status: 200, headers });
    }
    const projected = projectWeatherPayload(await upstream.json());
    if (!projected) {
      return jsonResponse({ error: 'Weather provider unavailable.' }, 502);
    }
    return new Response(JSON.stringify(projected), {
      status: 200,
      headers,
    });
  } catch {
    return jsonResponse({ error: 'Weather request failed.' }, 502);
  }
}

async function handleReverseGeocode(request, url) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    return textResponse('Method not allowed', 405, { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' });
  }
  if (!checkRateLimit(geocodeRateBuckets, getClientIp(request), GEOCODE_RATE_LIMIT)) {
    return jsonResponse({ error: 'Too many requests. Please try again later.' }, 429, { 'Retry-After': '60' });
  }
  const rawLat = url.searchParams.get('lat');
  const rawLon = url.searchParams.get('lon');
  if (!rawLat || !rawLat.trim() || !rawLon || !rawLon.trim()) {
    return jsonResponse({ error: 'Coordinates out of Metro Manila service bounds.' }, 400);
  }
  const lat = Number(rawLat.trim());
  const lon = Number(rawLon.trim());
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 13.5 || lat > 15.5 || lon < 120.0 || lon > 122.0) {
    return jsonResponse({ error: 'Coordinates out of Metro Manila service bounds.' }, 400);
  }

  const upstreamUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${encodeURIComponent(
    lat.toFixed(4),
  )}&lon=${encodeURIComponent(lon.toFixed(4))}`;

  try {
    const upstream = await fetch(upstreamUrl, {
      redirect: 'manual',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      cf: { cacheTtl: 3600, cacheEverything: true },
      headers: {
        Accept: 'application/json',
        'User-Agent': 'EjeepHero-PWA/2.0 (https://ejeephero.carlosbusuego15.workers.dev)',
      },
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      return jsonResponse({ error: 'Geocoder unavailable.' }, 502);
    }
    const headers = new Headers({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    });
    applySecurityHeaders(headers);
    if (request.method === 'HEAD') {
      await upstream.body?.cancel();
      return new Response(null, { status: 200, headers });
    }
    const projected = projectReverseGeocodePayload(await upstream.json());
    if (!projected) {
      return jsonResponse({ error: 'Geocoder unavailable.' }, 502);
    }
    return new Response(JSON.stringify(projected), {
      status: 200,
      headers,
    });
  } catch {
    return jsonResponse({ error: 'Geocoder request failed.' }, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/weather') {
      return handleMakatiWeather(request, env);
    }

    if (url.pathname === '/api/reverse-geocode') {
      return handleReverseGeocode(request, url);
    }

    if (prefixes.some((prefix) => url.pathname.startsWith(prefix))) {
      if (request.method === 'OPTIONS') {
        const headers = new Headers({
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        });
        applySecurityHeaders(headers, { crossOriginResource: true });
        return new Response(null, { status: 204, headers });
      }
      if (!['GET', 'HEAD'].includes(request.method)) {
        return textResponse('Method not allowed', 405, { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' });
      }
      if (url.pathname === '/releases/ejeephero-latest.apk' && env.ANDROID_RELEASE_TAG) {
        const tag = encodeURIComponent(env.ANDROID_RELEASE_TAG);
        const headers = new Headers({
          Location: `https://github.com/mrsltycrml/new-ejeephero/releases/download/${tag}/eSAKAY.apk`,
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        });
        applySecurityHeaders(headers, { crossOriginResource: true });
        return new Response(null, { status: 302, headers });
      }
      let key;
      try {
        key = decodeURIComponent(url.pathname.slice(1));
      } catch {
        return textResponse('Invalid path', 400, { 'Cache-Control': 'no-store' });
      }
      if (key.includes('..') || key.includes('\\') || !/^[A-Za-z0-9/_.,-]+$/.test(key)) {
        return textResponse('Invalid path', 400, { 'Cache-Control': 'no-store' });
      }
      const object = await env.EJEEPHERO_STATIC.get(key);
      if (!object) {
        return textResponse('File not found', 404, { 'Cache-Control': 'no-store' });
      }
      const headers = new Headers();
      object.writeHttpMetadata(headers);
      const type = contentTypes[key.split('.').pop()?.toLowerCase()];
      if (type) headers.set('Content-Type', type);
      headers.set('ETag', object.httpEtag);
      applySecurityHeaders(headers, { crossOriginResource: true });
      headers.set('Access-Control-Allow-Origin', '*');
      headers.set('Cache-Control', key.endsWith('-latest.apk') ? 'no-cache' : 'public, max-age=3600');
      if (request.headers.get('If-None-Match') === object.httpEtag) {
        return new Response(null, { status: 304, headers });
      }
      return new Response(request.method === 'HEAD' ? null : object.body, { headers });
    }

    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    applySecurityHeaders(headers);

    const contentType = headers.get('Content-Type') || '';
    if (
      contentType.includes('text/html') ||
      url.pathname === '/manifest.json' ||
      url.pathname === '/sw.js'
    ) {
      headers.set('Cache-Control', 'no-cache');
    } else if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/_expo/static/')) {
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};
