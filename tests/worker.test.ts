import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore Worker source is shipped directly as ESM.
import worker from '../cloudflare/worker.mjs';

function assertCoreSecurityHeaders(res: Response, expectedCorp: 'same-origin' | 'cross-origin' = 'same-origin') {
  assert.equal(res.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(res.headers.get('permissions-policy'), 'geolocation=(self), camera=(), microphone=()');
  assert.equal(res.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(res.headers.get('cross-origin-resource-policy'), expectedCorp);
  const csp = res.headers.get('content-security-policy') || '';
  assert.ok(csp.includes("default-src 'self'"));
  assert.ok(csp.includes("object-src 'none'"));
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.ok(csp.includes("worker-src 'self' blob:"));
  assert.ok(!csp.includes('openweathermap.org'), 'Browser CSP should not expose direct OpenWeather requests');
}

function makeEnv(extra: Record<string, unknown> = {}) {
  return {
    EJEEPHERO_STATIC: {
      get: async (key: string) =>
        key === 'transit/test.json'
          ? {
              body: '{"ok":true}',
              httpEtag: '"one"',
              writeHttpMetadata: (h: Headers) => h.set('Content-Type', 'application/json'),
            }
          : null,
    },
    ASSETS: {
      fetch: async () => new Response('<html>app</html>', { headers: { 'Content-Type': 'text/html' } }),
    },
    ...extra,
  };
}

test('asset gateway returns R2 JSON and genuine missing-file errors, never the app HTML', async () => {
  const env = makeEnv();
  const found = await worker.fetch(new Request('https://app.example/transit/test.json'), env);
  assert.equal(found.status, 200);
  assert.equal(found.headers.get('content-type'), 'application/json');
  assert.deepEqual(await found.json(), { ok: true });
  assertCoreSecurityHeaders(found, 'cross-origin');

  const preflight = await worker.fetch(new Request('https://app.example/transit/test.json', { method: 'OPTIONS' }), env);
  assert.equal(preflight.status, 204);
  assertCoreSecurityHeaders(preflight, 'cross-origin');

  const missing = await worker.fetch(new Request('https://app.example/releases/missing.apk'), env);
  assert.equal(missing.status, 404);
  assertCoreSecurityHeaders(missing, 'same-origin');

  for (const badPath of ['/transit/foo..bar.json', '/transit/bad%5cpath.json', '/transit/%E0%A4%A.json', '/transit/%252e%252e/secret.json']) {
    const invalidPath = await worker.fetch(new Request(`https://app.example${badPath}`), env);
    assert.equal(invalidPath.status, 400, `Expected 400 for ${badPath}`);
    assertCoreSecurityHeaders(invalidPath, 'same-origin');
  }

  const published = { ...env, ANDROID_RELEASE_TAG: 'android-v1.0.0-6' };
  for (const method of ['GET', 'HEAD']) {
    const download = await worker.fetch(
      new Request('https://app.example/releases/ejeephero-latest.apk', { method }),
      published,
    );
    assert.equal(download.status, 302);
    assert.equal(
      download.headers.get('location'),
      'https://github.com/mrsltycrml/new-ejeephero/releases/download/android-v1.0.0-6/eSAKAY.apk',
    );
    assert.equal(download.headers.get('cache-control'), 'no-store');
    assertCoreSecurityHeaders(download, 'cross-origin');
  }

  const method = await worker.fetch(new Request('https://app.example/transit/test.json', { method: 'POST' }), env);
  assert.equal(method.status, 405);
  assertCoreSecurityHeaders(method, 'same-origin');

  const page = await worker.fetch(new Request('https://app.example/'), env);
  assert.equal(page.headers.get('cache-control'), 'no-cache');
  assertCoreSecurityHeaders(page, 'same-origin');

  const weatherBadMethod = await worker.fetch(new Request('https://app.example/api/weather', { method: 'POST' }), env);
  assert.equal(weatherBadMethod.status, 405);
  assertCoreSecurityHeaders(weatherBadMethod, 'same-origin');

  const weatherMissingKey = await worker.fetch(
    new Request('https://app.example/api/weather', { headers: { 'CF-Connecting-IP': '198.51.100.1' } }),
    env,
  );
  assert.equal(weatherMissingKey.status, 503);
  assertCoreSecurityHeaders(weatherMissingKey, 'same-origin');

  const geoBadMethod = await worker.fetch(
    new Request('https://app.example/api/reverse-geocode?lat=14.5655&lon=121.0266', { method: 'POST' }),
    env,
  );
  assert.equal(geoBadMethod.status, 405);
  assertCoreSecurityHeaders(geoBadMethod, 'same-origin');

  const geoOutOfBounds = await worker.fetch(
    new Request('https://app.example/api/reverse-geocode?lat=0&lon=0', {
      headers: { 'CF-Connecting-IP': '198.51.100.2' },
    }),
    env,
  );
  assert.equal(geoOutOfBounds.status, 400);
  assertCoreSecurityHeaders(geoOutOfBounds, 'same-origin');

  const geoMissing = await worker.fetch(
    new Request('https://app.example/api/reverse-geocode', {
      headers: { 'CF-Connecting-IP': '198.51.100.3' },
    }),
    env,
  );
  assert.equal(geoMissing.status, 400);
  assertCoreSecurityHeaders(geoMissing, 'same-origin');

  const assetEnv = {
    EJEEPHERO_STATIC: env.EJEEPHERO_STATIC,
    ASSETS: { fetch: async () => new Response('console.log(1)', { headers: { 'Content-Type': 'application/javascript' } }) },
  };
  const jsAsset = await worker.fetch(new Request('https://app.example/_expo/static/js/web/entry-abc123.js'), assetEnv);
  assert.equal(jsAsset.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assertCoreSecurityHeaders(jsAsset, 'same-origin');
});

test('/api/weather projects strict DTO, enforces fetch hardening, and rate limits at 60 req/min', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; init?: RequestInit & { cf?: Record<string, unknown> } }> = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init as RequestInit & { cf?: Record<string, unknown> } });
    return new Response(
      JSON.stringify({
        coord: { lon: 121.0298, lat: 14.5665 },
        base: 'stations',
        visibility: 10000,
        sys: { country: 'PH', sunrise: 1, sunset: 2 },
        name: 'Makati',
        extra_secret: 'should-be-stripped',
        main: { temp: 29.4, feels_like: 33.1, humidity: 72, pressure: 1011, temp_min: 28, temp_max: 31 },
        weather: [{ id: 500, main: 'Rain', description: 'light rain', icon: '10d' }],
        wind: { speed: 4.2, deg: 180, gust: 9.1 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const env = makeEnv({ OPENWEATHER_API_KEY: 'test-key-not-real' });
    const res = await worker.fetch(
      new Request('https://app.example/api/weather', { headers: { 'CF-Connecting-IP': '198.51.100.10' } }),
      env,
    );
    assert.equal(res.status, 200);
    assertCoreSecurityHeaders(res, 'same-origin');
    const dto = await res.json();
    assert.deepEqual(dto, {
      main: { temp: 29.4, feels_like: 33.1, humidity: 72 },
      weather: [{ id: 500, main: 'Rain', description: 'light rain' }],
      wind: { speed: 4.2 },
    });
    assert.equal(calls[0].init?.redirect, 'manual');
    assert.ok(calls[0].init?.signal instanceof AbortSignal);

    const headRes = await worker.fetch(
      new Request('https://app.example/api/weather', {
        method: 'HEAD',
        headers: { 'CF-Connecting-IP': '198.51.100.10' },
      }),
      env,
    );
    assert.equal(headRes.status, 200);
    assert.equal(await headRes.text(), '');
    assertCoreSecurityHeaders(headRes, 'same-origin');

    // Already consumed 2 requests above for 198.51.100.10; next 58 succeed, 61st returns 429.
    for (let i = 0; i < 58; i += 1) {
      const ok = await worker.fetch(
        new Request('https://app.example/api/weather', { headers: { 'CF-Connecting-IP': '198.51.100.10' } }),
        env,
      );
      assert.equal(ok.status, 200);
    }
    const limited = await worker.fetch(
      new Request('https://app.example/api/weather', { headers: { 'CF-Connecting-IP': '198.51.100.10' } }),
      env,
    );
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get('retry-after'), '60');
    assertCoreSecurityHeaders(limited, 'same-origin');

    // Upstream 3xx redirect must be rejected with 502 (SSRF protection).
    globalThis.fetch = (async () =>
      new Response(null, { status: 302, headers: { Location: 'https://internal.example/' } })) as typeof fetch;
    const redirected = await worker.fetch(
      new Request('https://app.example/api/weather', { headers: { 'CF-Connecting-IP': '198.51.100.99' } }),
      env,
    );
    assert.equal(redirected.status, 502);
    assertCoreSecurityHeaders(redirected, 'same-origin');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('/api/reverse-geocode rejects empty params, quantizes to 4 decimals, projects DTO, and rate limits independently at 30 req/min', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; init?: RequestInit & { cf?: Record<string, unknown> } }> = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const urlStr = String(input);
    calls.push({ url: urlStr, init: init as RequestInit & { cf?: Record<string, unknown> } });
    if (urlStr.includes('openweathermap.org')) {
      return new Response(
        JSON.stringify({ main: { temp: 30, feels_like: 32, humidity: 65 }, weather: [{ id: 800, main: 'Clear', description: 'clear sky' }], wind: { speed: 2 } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(
      JSON.stringify({
        place_id: 99999,
        licence: 'ODbL',
        osm_type: 'way',
        osm_id: 123456,
        lat: '14.5656',
        lon: '121.0266',
        display_name: 'Ayala Avenue, Makati, Metro Manila',
        extratags: { secret: 'strip-me' },
        address: {
          house_number: '42',
          road: 'Ayala Avenue',
          suburb: 'Bel-Air',
          city: 'Makati',
          postcode: '1209',
          country: 'Philippines',
          country_code: 'ph',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const env = makeEnv({ OPENWEATHER_API_KEY: 'test-key-not-real' });
    for (const query of ['', '?lat=&lon=', '?lat=%20%20&lon=121.0266', '?lat=14.5655&lon=%20', '?lat=abc&lon=121.0266', '?lat=14.5655']) {
      const bad = await worker.fetch(
        new Request(`https://app.example/api/reverse-geocode${query}`, {
          headers: { 'CF-Connecting-IP': '203.0.113.5' },
        }),
        env,
      );
      assert.equal(bad.status, 400, `Expected 400 for query "${query}"`);
      assertCoreSecurityHeaders(bad, 'same-origin');
    }
    assert.equal(calls.length, 0, 'Invalid/empty query parameters must not reach upstream');

    // Use X-Forwarded-For first IP extraction on a fresh client IP.
    const xffHeaders = { 'X-Forwarded-For': '203.0.113.20, 10.0.0.1' };
    const res = await worker.fetch(
      new Request('https://app.example/api/reverse-geocode?lat=14.565599&lon=121.026611', { headers: xffHeaders }),
      env,
    );
    assert.equal(res.status, 200);
    assertCoreSecurityHeaders(res, 'same-origin');
    const dto = await res.json();
    assert.deepEqual(dto, {
      display_name: 'Ayala Avenue, Makati, Metro Manila',
      address: {
        road: 'Ayala Avenue',
        suburb: 'Bel-Air',
        city: 'Makati',
      },
    });
    const upstreamUrl = new URL(calls[0].url);
    assert.equal(upstreamUrl.searchParams.get('lat'), '14.5656');
    assert.equal(upstreamUrl.searchParams.get('lon'), '121.0266');
    assert.equal(calls[0].init?.redirect, 'manual');
    assert.ok(calls[0].init?.signal instanceof AbortSignal);
    assert.deepEqual(calls[0].init?.cf, { cacheTtl: 3600, cacheEverything: true });

    // Remaining 29 requests for 203.0.113.20 succeed, 31st returns 429.
    for (let i = 0; i < 29; i += 1) {
      const ok = await worker.fetch(
        new Request('https://app.example/api/reverse-geocode?lat=14.5656&lon=121.0266', { headers: xffHeaders }),
        env,
      );
      assert.equal(ok.status, 200);
    }
    const limited = await worker.fetch(
      new Request('https://app.example/api/reverse-geocode?lat=14.5656&lon=121.0266', { headers: xffHeaders }),
      env,
    );
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get('retry-after'), '60');
    assertCoreSecurityHeaders(limited, 'same-origin');

    // Weather bucket for the same IP must remain unaffected (endpoint isolation).
    const weatherRes = await worker.fetch(
      new Request('https://app.example/api/weather', { headers: xffHeaders }),
      env,
    );
    assert.equal(weatherRes.status, 200);
    assertCoreSecurityHeaders(weatherRes, 'same-origin');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
