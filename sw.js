// Rango Fit service worker: caché para uso sin conexión (stale-while-revalidate).
const CACHE = 'rangofit-v10';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
// Sin skipWaiting automático: la app muestra "Nueva versión disponible" y envía el mensaje.
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => {
  if (e.data === 'skipWaiting' || (e.data && e.data.type === 'SKIP_WAITING')) self.skipWaiting();
});
// Responde al instante desde caché si existe y actualiza en segundo plano; si no hay caché, red.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith('http')) return;
  e.respondWith(caches.open(CACHE).then(cache => cache.match(req).then(cached => {
    const net = fetch(req).then(r => {
      if (r && r.ok) cache.put(req, r.clone());
      return r;
    });
    if (cached) { e.waitUntil(net.catch(() => {})); return cached; }
    return net.catch(() => cache.match('./index.html'));
  })));
});
// Al tocar la notificación de descanso, vuelve a la app abierta (o la abre).
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
