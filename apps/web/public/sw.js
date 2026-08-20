/*
 * Service worker for buyer push notifications.
 *
 * Deliberately minimal: it only shows notifications and opens links. No
 * caching or offline behaviour, so it can never serve a stale price — the
 * one thing a storefront must always get right.
 */

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'F-commerce', body: event.data.text() };
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || 'F-commerce', {
      body: payload.body || '',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: payload.url || '/' },
      tag: payload.tag || undefined,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';

  // Focus an already-open tab for this site rather than opening a duplicate.
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes(self.location.origin) && 'focus' in client) {
            client.navigate(url);
            return client.focus();
          }
        }
        return self.clients.openWindow(url);
      }),
  );
});
