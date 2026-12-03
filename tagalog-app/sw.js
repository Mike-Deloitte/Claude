// Offline support. Precaches the app shell and lessons on install, then serves
// same-origin GET requests from cache while refreshing them in the background.
// Bump VERSION when you change the precache list or the shell files.

const VERSION = 'tagalog-v1';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './css/styles.css',
  './js/app.js',
  './js/views.js',
  './js/db.js',
  './js/util.js',
  './js/content.js',
  './js/assessment.js',
  './js/audio.js',
  './js/session.js',
  './js/export.js',
  './content/meta.json',
  './content/units/unit-01.json',
  './content/units/unit-02.json',
  './content/units/unit-03.json',
  './content/units/unit-04.json',
  './content/units/unit-05.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req, { ignoreSearch: true });
    const network = fetch(req)
      .then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
      .catch(() => null);

    if (cached) {
      network; // refresh in the background
      return cached;
    }
    const res = await network;
    if (res) return res;
    if (req.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
    return Response.error();
  })());
});
