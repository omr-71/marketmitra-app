// MarketMitra Firebase Cloud Messaging (FCM) & Web Push Service Worker
/* eslint-disable no-undef */

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Listen for incoming background push events
self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data = { body: event.data.text() };
    }
  }

  // Handle both standard FCM nested notification object and direct data payload
  const notification = data.notification || {};
  const customData = data.data || {};

  const title =
    notification.title ||
    customData.title ||
    'MarketMitra Update';

  const body =
    notification.body ||
    customData.body ||
    'New market or weather update for your farm.';

  const icon =
    notification.icon ||
    customData.icon ||
    '/icon-192.png';

  const badge =
    notification.badge ||
    customData.badge ||
    '/favicon.png';

  const url =
    customData.url ||
    notification.click_action ||
    data.fcmOptions?.link ||
    '/home';

  const tag =
    notification.tag ||
    customData.dedupeKey ||
    customData.notification_id ||
    'marketmitra-alert';

  const actionLabel = url.includes('/link')
    ? 'Open Mitra Link'
    : url.includes('/weather')
      ? 'View Weather'
      : url.includes('/markets') || url.includes('/market/')
        ? 'View Mandi Rates'
        : 'Open MarketMitra';

  const options = {
    body,
    icon,
    badge,
    tag,
    data: {
      url,
      timestamp: Date.now(),
      ...customData,
    },
    vibrate: [150, 60, 150],
    requireInteraction: false,
    actions: [
      {
        action: 'open_update',
        title: actionLabel,
      },
      {
        action: 'dismiss',
        title: 'Dismiss',
      },
    ],
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

// Handle user clicking the push notification or its actions
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'dismiss') {
    return;
  }

  const targetUrl = event.notification.data?.url || '/home';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // If a tab with MarketMitra is already open, focus it and navigate
      for (const client of clientList) {
        if ('focus' in client) {
          if (
            client.url.includes(self.location.origin) ||
            client.url.includes('/home') ||
            client.url.includes('/markets') ||
            client.url.includes('/weather') ||
            client.url.includes('/link')
          ) {
            client.focus();
            if ('navigate' in client && targetUrl) {
              return client.navigate(targetUrl);
            }
            return client;
          }
        }
      }
      // Otherwise open a new window
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
