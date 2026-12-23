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

function applySecurityHeaders(headers) {
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');
}

async function handleMakatiWeather(request, env) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const apiKey = env?.OPENWEATHER_API_KEY;
  if (!apiKey || typeof apiKey !== 'string') {
    const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    applySecurityHeaders(headers);
    return new Response(JSON.stringify({ error: 'Weather service not configured.' }), {
      status: 503,
      headers,
    });
  }

  const upstreamUrl = `https://api.openweathermap.org/data/2.5/weather?lat=14.5665&lon=121.0298&units=metric&appid=${encodeURIComponent(
    apiKey,
  )}`;

  try {
    const upstream = await fetch(upstreamUrl, {
      cf: { cacheTtl: 600, cacheEverything: true },
    });
    const headers = new Headers({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': upstream.ok ? 'public, max-age=600' : 'no-store',
    });
    applySecurityHeaders(headers);
    if (!upstream.ok) {
      return new Response(JSON.stringify({ error: 'Weather provider unavailable.' }), {
        status: 502,
        headers,
      });
    }
    return new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: 200,
      headers,
    });
  } catch {
    const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    applySecurityHeaders(headers);
    return new Response(JSON.stringify({ error: 'Weather request failed.' }), {
      status: 502,
      headers,
    });
  }
}

async function handleReverseGeocode(request, url) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const lat = Number(url.searchParams.get('lat'));
  const lon = Number(url.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 13.5 || lat > 15.5 || lon < 120.0 || lon > 122.0) {
    const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    applySecurityHeaders(headers);
    return new Response(JSON.stringify({ error: 'Coordinates out of Metro Manila service bounds.' }), {
      status: 400,
      headers,
    });
  }

  const upstreamUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${encodeURIComponent(
    lat.toFixed(5),
  )}&lon=${encodeURIComponent(lon.toFixed(5))}`;

  try {
    const upstream = await fetch(upstreamUrl, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'EjeepHero-PWA/2.0 (https://ejeephero.carlosbusuego15.workers.dev)',
      },
    });
    const headers = new Headers({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': upstream.ok ? 'public, max-age=3600' : 'no-store',
    });
    applySecurityHeaders(headers);
    if (!upstream.ok) {
      return new Response(JSON.stringify({ error: 'Geocoder unavailable.' }), {
        status: 502,
        headers,
      });
    }
    return new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: 200,
      headers,
    });
  } catch {
    const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    applySecurityHeaders(headers);
    return new Response(JSON.stringify({ error: 'Geocoder request failed.' }), {
      status: 502,
      headers,
    });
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
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          },
        });
      }
      if (!['GET', 'HEAD'].includes(request.method)) {
        return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
      }
      if (url.pathname === '/releases/ejeephero-latest.apk' && env.ANDROID_RELEASE_TAG) {
        const tag = encodeURIComponent(env.ANDROID_RELEASE_TAG);
        return new Response(null, {
          status: 302,
          headers: {
            Location: `https://github.com/mrsltycrml/new-ejeephero/releases/download/${tag}/eSAKAY.apk`,
            'Cache-Control': 'no-store',
            'Access-Control-Allow-Origin': '*',
            'X-Frame-Options': 'DENY',
            'Content-Security-Policy': "frame-ancestors 'none'",
          },
        });
      }
      let key;
      try {
        key = decodeURIComponent(url.pathname.slice(1));
      } catch {
        return new Response('Invalid path', { status: 400 });
      }
      if (key.includes('..') || key.includes('\\') || !/^[A-Za-z0-9/_.,-]+$/.test(key)) {
        return new Response('Invalid path', { status: 400 });
      }
      const object = await env.EJEEPHERO_STATIC.get(key);
      if (!object) {
        return new Response('File not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
      }
      const headers = new Headers();
      object.writeHttpMetadata(headers);
      const type = contentTypes[key.split('.').pop()?.toLowerCase()];
      if (type) headers.set('Content-Type', type);
      headers.set('ETag', object.httpEtag);
      applySecurityHeaders(headers);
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
