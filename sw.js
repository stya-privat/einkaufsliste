// Service Worker: App-Dateien offline verfügbar halten.
const VERSION = 'v10';
const CORE = [
  './', 'index.html', 'styles.css', 'app.js', 'catalog.js', 'store.js', 'config.js', 'manifest.webmanifest',
  'modules.js', 'icons.js', 'keyboard.js', 'fonts/jost.woff2', 'fonts/cormorant-500.woff2', 'fonts/cormorant-600.woff2', 'fonts/cormorant-500i.woff2', 'calendar.js', 'calendar-core.js', 'family.js', 'valentin.js', 'valentin-core.js',
  'recipes.js', 'recipes-core.js', 'notion-import.js', 'cookingchef-start.js',
  'vendor/firebase-app.js', 'vendor/firebase-auth.js', 'vendor/firebase-firestore.js',
  'haushalt.html', 'finance/finance.css', 'finance/app.js', 'finance/store.js', 'finance/data.js', 'finance/categorize.js', 'finance/importers.js', 'finance/logic.js',
  'vertraege.html', 'vertraege/app.js', 'vertraege/logic.js', 'vertraege/store.js', 'vertraege/vertraege.css',
  'dokumente.html', 'docs/app.js', 'docs/docs.css', 'docs/dropbox.js', 'docs/logic.js', 'docs/offline.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Firebase & Bilder direkt
  // Netzwerk zuerst (aktuellster Stand), bei fehlendem Empfang aus dem Cache
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const res = await fetch(e.request, { cache: 'no-store' });
      if (res.ok) cache.put(url.pathname.endsWith('offers.json') ? new Request(url.pathname) : e.request, res.clone());
      return res;
    } catch {
      const hit = await cache.match(url.pathname.endsWith('offers.json') ? new Request(url.pathname) : e.request, { ignoreSearch: true });
      return hit || (e.request.mode === 'navigate' ? cache.match('index.html') : Response.error());
    }
  })());
});
