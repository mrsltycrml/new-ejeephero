const CACHE_NAME = 'ejeephero-pwa-v10';
const PRECACHE_URLS = [
  '/',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/privacy.html',
  '/support.html',
  '/fare-matrix.html',
];

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  // Wait in the 'waiting' state until the user clicks "Reload to Update" so active
  // driver telemetry shifts and commuter SOS countdowns are never interrupted mid-flow.
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => {}),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Never intercept cross-origin APIs (Supabase, OpenFreeMap tiles, etc.), Worker API routes, or sw.js.
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname === '/sw.js' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/functions/') ||
    url.pathname.startsWith('/rest/')
  ) {
    return;
  }

  // Hashed Vite assets under /assets/* are immutable: cache-first with graceful offline fallback.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            if (response.ok && response.type === 'basic') {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
            }
            return response;
          })
          .catch(
            () =>
              new Response('Offline — reconnect to load this asset.', {
                status: 503,
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
              }),
          );
      }),
    );
    return;
  }

  const cacheKey = request.mode === 'navigate' ? url.pathname : request;

  // Network-first for HTML pages, SPA navigations, manifest, and static images.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy)).catch(() => {});
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(cacheKey);
        if (cached) return cached;
        if (request.mode === 'navigate') {
          const htmlAlias = await caches.match(`${url.pathname.replace(/\/+$/, '')}.html`);
          if (htmlAlias) return htmlAlias;
          const rootCached = await caches.match('/');
          if (rootCached) return rootCached;
        }
        return new Response('Offline — please reconnect to load EjeepHero.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }),
  );
});
