// Service Worker for Đấu Tu Đại Lục (2-Tier OTA Hot-Update + Streaming-Friendly Sprite Cache)
// - Tier 1 (code updates): swaps SHELL_CACHE while PRESERVING RUNTIME_CACHE (911 PNG sprites) to save 4G data.
// - version.json & config/live-release.json ALWAYS bypass cache (no-store) for instant OTA detection.
// - HTML/JS/CSS use network-first; streamed sprites use cache-first.

const SHELL_CACHE = 'dtdl-shell-v16';
const RUNTIME_CACHE = 'dtdl-runtime-v10';
const SHELL_FILES = [
  './',
  './index.html',
  './game.html',
  './manifest.json',
  './css/style.css',
  './css/mobile-ui.css',
  './css/ui-pages.css',
  './css/hud-jx2.css',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_FILES))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== RUNTIME_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (data.type === 'CLEAR_SHELL_ONLY') {
    event.waitUntil(
      caches.keys()
        .then((keys) => Promise.all(keys.filter((k) => k.startsWith('dtdl-shell-')).map((k) => caches.delete(k))))
        .then(() => {
          if (event.ports && event.ports[0]) event.ports[0].postMessage({ ok: true, clearedRuntime: false });
        })
    );
  } else if (data.type === 'CLEAR_SHELL_CACHE' || data.type === 'CLEAR_ALL_CACHES') {
    const clearRuntime = data.clearRuntime !== false;
    event.waitUntil(
      caches.keys()
        .then((keys) => Promise.all(
          keys
            .filter((k) => k.startsWith('dtdl-shell-') || (clearRuntime && k.startsWith('dtdl-runtime-')))
            .map((k) => caches.delete(k))
        ))
        .then(() => {
          if (event.ports && event.ports[0]) event.ports[0].postMessage({ ok: true, clearedRuntime: clearRuntime });
        })
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // NEVER cache version.json or live-release.json so OTA updater always sees newest release immediately
  if (
    url.pathname.endsWith('/version.json') ||
    url.pathname.endsWith('version.json') ||
    url.pathname.endsWith('/live-release.json')
  ) {
    event.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }

  // Streamed sprites: cache-first to save mobile 4G data & keep map transitions instant
  if (url.pathname.includes('/assets/sprites/')) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && res.status === 200) cache.put(req, res.clone());
            return res;
          }).catch(() => cached);
        })
      )
    );
    return;
  }

  // App shell (HTML / JS / CSS): network-first so OTA updates arrive reliably
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./game.html') || caches.match('./index.html')))
  );
});
