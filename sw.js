const CACHE_NAME = 'kpr-match-hub-v3.19';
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
  './assets/icon-ball.png',
  './assets/icon-boot.png',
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

  // Navigasi HTML (index.html): Network-First agar versi terbaru langsung terdeteksi, fallback ke cache saat offline
  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) {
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
    return;
  }

  // Aset JS/CSS same-origin: Network-First agar update kode langsung aktif tanpa bentrok versi modul lama
  if (url.pathname.endsWith('.js') || url.pathname.endsWith('.css')) {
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
    return;
  }

  // Aset statis lainnya (gambar/ikon/manifest): Stale-While-Revalidate agar buka instan dari cache sambil update di background
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const cloned = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, cloned)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached || Response.error());

      return cached || networkFetch;
    })
  );
});
