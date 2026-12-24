// Service worker: makes the app open offline.
// Network first, so people always get the newest version when they are online;
// the saved copy is only used when the network fails.
const CACHE = 'pto-planner-v1';
const FILES = [
  './',
  'style.css',
  'theme.js',
  'pto-core.js',
  'app.js',
  'manifest.webmanifest',
  'images/icon.svg',
  'images/icon-192.png',
];

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', (ev) => {
  // Remove this app's older caches. Other apps on the same address are left alone.
  const isOld = (key) => key.startsWith('pto-planner-') && key !== CACHE;
  ev.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter(isOld).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (ev) => {
  const { request } = ev;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  ev.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          ev.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
        }
        return response;
      })
      .catch(async () => (await caches.match(request, { ignoreSearch: true })) || Response.error()),
  );
});
