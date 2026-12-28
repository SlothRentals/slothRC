// Service worker of the owners' panel: only shows the push notifications and
// opens the panel when one is tapped. It does not cache or intercept anything.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let n = {};
  try {
    n = event.data ? event.data.json() : {};
  } catch {
    // show the generic text
  }
  event.waitUntil(
    self.registration.showNotification(n.title || 'Sloth Rent a Car', {
      body: n.body || 'Hay un movimiento nuevo en el panel.',
      icon: '/images/panel/icon-192.png',
      badge: '/images/panel/badge.png',
      tag: n.id,
      data: { url: n.url || '/panel' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/panel';
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const panel = open.find((c) => new URL(c.url).pathname === '/panel');
      if (!panel) return self.clients.openWindow(url);
      await panel.focus();
      panel.postMessage({ type: 'open', url });
    })(),
  );
});
