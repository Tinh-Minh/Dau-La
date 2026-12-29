// Service Worker for Đấu Tu Đại Lục (Pure Network-First Code + Immutable Sprite Cache)
// - HTML / JS / CSS / JSON are ALWAYS fetched Network-First (cache: 'no-cache' / 'no-store') so any
//   Cloudflare Pages deploy takes effect IMMEDIATELY upon opening the Web / APK / EXE thin shell!
// - Only static sprite images under /assets/sprites/* use Cache-First in RUNTIME_CACHE to save 4G data.

const SHELL_CACHE = 'dtdl-shell-v96';
const RUNTIME_CACHE = 'dtdl-runtime-v23';
const SHELL_PRECACHE_URLS = [
  'css/popupDesignSystem.css',
  'js/services/sessionGuard.js',
  'js/ui/realtimeStatusBadge.js',
  'js/config/promoMedia.js',
  'js/core/appOnlyGate.js',
  'js/ui/promoBackdrop.js',
  'js/services/liveOpsService.js',
  'js/systems/liveOpsUI.js',
  'js/systems/pkKarmaSystem.js',
  'js/systems/pkKarmaUI.js',
  'js/systems/tradePermissionMatrix.js',
  'js/systems/tradeHubShell.js',
  'js/data/bountyQuests50.js',
  'js/systems/dailyResetClock.js',
  'js/systems/dailyAndBountySystem.js',
  'js/world/worldSceneryLayouts.js',
  'js/render/worldParadiseArtPass.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_PRECACHE_URLS).catch(() => {}))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== RUNTIME_CACHE)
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
  const url = new URL(req.url);

  // 0. STRICT BYPASS: Never intercept, cache, or proxy any Supabase API / RPC / Realtime traffic!
  // Prevents Android WebView / Mobile Chrome Service Worker interference causing false network errors.
  if (
    url.hostname.endsWith('.supabase.co') ||
    url.hostname.endsWith('.supabase.in') ||
    url.origin !== self.location.origin
  ) {
    return;
  }

  if (req.method !== 'GET') return;

  // 1. Metadata & Service Worker: strictly no-store
  if (
    url.pathname.endsWith('/version.json') ||
    url.pathname.endsWith('version.json') ||
    url.pathname.endsWith('/live-release.json') ||
    url.pathname.endsWith('/ota-config.json') ||
    url.pathname.endsWith('/ota-manifest.json') ||
    url.pathname.endsWith('/sw.js')
  ) {
    event.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }

  // 2. Static sprites (/assets/sprites/*): Cache-First to save mobile 4G data & keep maps smooth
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

  // 3. All HTML navigations, JS modules, and CSS stylesheets: pure Network-First (ZERO stale code caching!)
  const isCodeOrHtml =
    req.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.mjs') ||
    url.pathname.endsWith('.css');

  if (isCodeOrHtml) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .catch(() => caches.match(req))
    );
    return;
  }

  // 4. Other static assets (icons, audio, manifest): Network-First with cache fallback
  event.respondWith(fetch(req).catch(() => caches.match(req)));
});
