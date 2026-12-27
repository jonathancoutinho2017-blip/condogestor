const CACHE = 'condogestor-v3';
function urlDaNotificacao(url) {
  if (typeof url !== 'string' || !url || url === '/') return '/';
  if (url.startsWith('/') && !url.startsWith('/#')) return '/#' + url;
  return url;
}
self.addEventListener('push', (event) => {
  let data = { title: 'CondoGestor', body: 'Você tem uma nova notificação.', url: '/' };
  try { if (event.data) data = { ...data, ...event.data.json() }; } catch (_) { /* payload inválido */ }
  event.waitUntil(self.registration.showNotification(data.title, {
    body: data.body,
    icon: '/icon.svg',
    badge: '/icon.svg',
    data: { url: data.url },
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = urlDaNotificacao(event.notification.data?.url || '/');
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    const existente = clients.find((c) => new URL(c.url).origin === self.location.origin);
    if (existente) return existente.navigate(url).then(() => existente.focus());
    return self.clients.openWindow(url);
  }));
});
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/index.html', '/manifest.webmanifest', '/icon.svg'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('/index.html'))),
  );
});
