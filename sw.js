// Service Worker for Đấu Tu Đại Lục (Mobile PWA + Streaming-Friendly Auto-Update)
// - Respects GTA VI-style lazy sprite streaming: NEVER eagerly precaches all 906 PNGs.
// - version.json is ALWAYS fetched from network (no cache) for instant update detection.
// - HTML/JS/CSS use network-first so updates arrive reliably; sprites use cache-first after streaming.

const SHELL_CACHE = 'dtdl-shell-v3';
const RUNTIME_CACHE = 'dtdl-runtime-v2';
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
  } else if (data.type === 'CLEAR_SHELL_CACHE') {
    event.waitUntil(
      Promise.all([caches.delete(SHELL_CACHE), caches.delete(RUNTIME_CACHE)])
        .then(() => {
          if (event.ports && event.ports[0]) {
            event.ports[0].postMessage({ ok: true });
          }
        })
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // NEVER cache version.json so auto-updater always sees the newest build immediately
  if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('version.json')) {
    event.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }

  // Streamed sprites: cache-first to save mobile data & make revisiting maps instant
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

  // App shell (HTML / JS / CSS): network-first so players always get updates smoothly
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});

