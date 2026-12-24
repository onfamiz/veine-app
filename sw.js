// Hors ligne : le réseau d'abord (mises à jour immédiates), le cache en secours.
const CACHE = 'veine';
const FICHIERS = ['./', 'index.html', 'style.css', 'app.js', 'store.js', 'sync.js', 'photos.js', 'amis.js', 'commu.js', 'recap.js', 'trophees.js', 'icones.js', 'trophees.json', 'chrono.js', 'outils.js',
  'exercices.json', 'config.json', 'marbre.svg', 'icone.png', 'icone-192.png', 'manifest.webmanifest'];

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS))); });
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const locale = url.origin === location.origin;
  if (e.request.method !== 'GET' || !(locale || url.hostname.startsWith('fonts.'))) return;
  e.respondWith(fetch(e.request, locale ? { cache: 'no-cache' } : {})
    .then(r => { const copie = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copie)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
