const CACHE_NAME = 'kpr-match-hub-v2.54';
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './assets/kpr-logo.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
  './assets/icon.svg',
  './js/main.js',
  './js/config.js',
  './js/utils.js',
  './js/customSelect.js',
  './js/state.js',
  './js/rating.js',
  './js/backend.js',
  './js/auth.js',
  './js/whatsappShare.js',
  './js/playerProfile.js',
  './js/canvasExport.js',
  './js/sponsors.js',
  './js/tabs/news.js',
  './js/tabs/match.js',
  './js/tabs/infografis.js',
  './js/tabs/transfer.js',
  './js/tabs/players.js',
  './js/tabs/recap.js',
  './js/tabs/finance.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Jangan pernah mencegat request lintas-origin (Tailwind CDN, Fonts, FontAwesome, Google Apps Script, Drive, dll.)
  // Di Safari, mencegat request redirect/no-cors lintas-origin di Service Worker dapat menggagalkan pemuatan Tailwind CSS.
  if (url.origin !== self.location.origin) {
    return;
  }

  // On localhost, always bypass cache so local edits appear immediately
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
    event.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }

  // Network-first aman Safari untuk aset same-origin dengan fallback cache offline
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const cloned = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, cloned)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || Response.error()))
  );
});
