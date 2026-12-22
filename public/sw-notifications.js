/**
 * @file public/sw-notifications.js
 * @description Script importé dans le Service Worker Workbox généré par `vite-plugin-pwa`
 * (`workbox.importScripts: ['/sw-notifications.js']`).
 *
 * Permet de recevoir la notification de fin de Pomodoro ou de pause même lorsque l'onglet
 * ou la PWA mobile est en arrière-plan :
 * - Reçoit `SCHEDULE_TIMER_NOTIFICATION` depuis `notificationService.ts`.
 * - Utilise l'API `TimestampTrigger` (Notification Triggers) si le navigateur la supporte,
 *   sinon retombe sur un `setTimeout` dans le cycle de vie du Service Worker.
 * - Reçoit `CANCEL_TIMER_NOTIFICATION` lors d'une pause, d'un reset ou d'un skip.
 * - Au clic sur une notification, focalise une fenêtre existante ou ouvre `/`.
 */
const scheduledTimers = new Map();

/** Annule le timer fallback du Service Worker pour un tag donné (ou tous). */
function clearScheduledTimer(tag) {
  if (!tag) {
    for (const timerId of scheduledTimers.values()) {
      clearTimeout(timerId);
    }
    scheduledTimers.clear();
    return;
  }
  const existing = scheduledTimers.get(tag);
  if (existing !== undefined) {
    clearTimeout(existing);
    scheduledTimers.delete(tag);
  }
}

/** Ferme ou annule les notifications déjà affichées ou planifiées via `TimestampTrigger`. */
async function cancelTriggeredNotification(tag) {
  try {
    const query = tag ? { tag, includeTriggered: true } : { includeTriggered: true };
    const list = await self.registration.getNotifications(query);
    for (const n of list) {
      if (!tag || n.tag === tag || (n.tag && n.tag.startsWith('focusflow-complete-'))) {
        n.close();
      }
    }
  } catch {
    // Some browsers do not support includeTriggered option; ignore safely
  }
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SCHEDULE_TIMER_NOTIFICATION') {
    const payload = data.payload || {};
    const { tag, fireAt, title, body, icon, badge } = payload;
    if (!tag || typeof fireAt !== 'number' || !title) return;

    clearScheduledTimer();

    const notifOptions = {
      body: body || '',
      icon: icon || '/pwa-192x192.png',
      badge: badge || '/pwa-192x192.png',
      tag,
    };

    const scheduleFallbackTimeout = () => {
      const delay = Math.max(0, fireAt - Date.now());
      const timerId = setTimeout(() => {
        scheduledTimers.delete(tag);
        void self.registration
          .showNotification(title, notifOptions)
          .catch(() => {});
      }, delay);
      scheduledTimers.set(tag, timerId);
    };

    if ('TimestampTrigger' in self && typeof self.TimestampTrigger === 'function') {
      event.waitUntil(
        (async () => {
          await cancelTriggeredNotification();
          try {
            await self.registration.showNotification(title, {
              ...notifOptions,
              showTrigger: new self.TimestampTrigger(fireAt),
            });
          } catch {
            scheduleFallbackTimeout();
          }
        })()
      );
      return;
    }

    scheduleFallbackTimeout();
    return;
  }

  if (data.type === 'CANCEL_TIMER_NOTIFICATION') {
    const tag = data.payload && data.payload.tag ? data.payload.tag : undefined;
    clearScheduledTimer(tag);
    event.waitUntil(cancelTriggeredNotification(tag));
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow('/');
        }
        return undefined;
      })
  );
});
