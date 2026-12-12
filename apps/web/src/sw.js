/* Plot Passport service worker: keeps the whole app on the phone so it opens
 * and works with no network. Map tiles are not stored. */
const VERSION = '__VERSION__';
const FILES = __FILES__;
const BASE = '__BASE__';
const CACHE = 'plot-passport-' + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('plot-passport-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match(BASE)));
    return;
  }
  event.respondWith(caches.match(req).then(hit => hit || fetch(req)));
});
