/* Keeps the whole app on the device. Change V whenever any file changes. */
const V = 'notes-2', FILES = ['./', 'index.html', 'vendor.js', 'engine.js', 'page.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'LICENSE-Apache-2.0.txt', 'LICENSE-MPL-2.0.txt'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('notes-') && n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method !== 'GET') return; e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).then(n => { if (/fonts\.(googleapis|gstatic)\.com/.test(e.request.url)) { const k = n.clone(); caches.open(V).then(c => c.put(e.request, k)); } return n; }))); });
