/* Keeps FretXR on the device so it works offline. Change V whenever any file changes. Note finder (/notes) has its own. */
const V = 'fretxr-1', FILES = ['./', 'index.html', 'app.js', 'gfx.js', 'three.module.min.js', 'chakra-petch-latin-600-normal.woff2', 'chakra-petch-latin-700-normal.woff2', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('fretxr-') && n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.url.startsWith(new URL('notes/', self.registration.scope).href)) return;
  e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
