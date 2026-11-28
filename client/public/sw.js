/* MY FOOD admin alert worker: shows new orders even when the dashboard is closed
   or the admin is signed out, because the subscription lives on the device. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: (event.data && event.data.text && event.data.text()) || '' };
  }

  const isOrder = data.type === 'order.created';
  const total = data.total === null || data.total === undefined ? '' : `${data.total} OMR`;
  const title = isOrder ? `New order ${data.order_number || ''}`.trim() : data.title || 'MY FOOD';
  const body = isOrder
    ? [data.customer_name, total, data.restaurant_name].filter(Boolean).join(' · ')
    : data.body || 'Open the admin panel to see what changed.';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/logo.svg',
      badge: '/logo.svg',
      tag: isOrder && data.order_id ? `myfood-order-${data.order_id}` : 'myfood-alert',
      renotify: true,
      requireInteraction: true,
      vibrate: [400, 150, 400, 150, 600],
      data: { url: data.url || '/admin/orders' },
      actions: [{ action: 'open', title: 'Open order' }],
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/admin/orders';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if ('focus' in client) {
          await client.focus();
          try {
            client.postMessage({ type: 'myfood:open-order', url: target });
          } catch {
            /* focusing is enough */
          }
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
