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

/** Vérifie qu'une icône de notification est un chemin relatif same-origin sûr. */
function sanitizeIconPath(value) {
  if (typeof value !== 'string') return '/pwa-192x192.png';
  const trimmed = value.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.includes('\\')) {
    return trimmed;
  }
  return '/pwa-192x192.png';
}

function sanitizeTag(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().slice(0, 120);
  return /^[a-zA-Z0-9._:-]+$/.test(trimmed) ? trimmed : null;
}

function sanitizeText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SCHEDULE_TIMER_NOTIFICATION') {
    const payload = data.payload && typeof data.payload === 'object' ? data.payload : {};
    const tag = sanitizeTag(payload.tag);
    const title = sanitizeText(payload.title, 120);
    const body = sanitizeText(payload.body, 300);
    const fireAt = payload.fireAt;
    if (!tag || typeof fireAt !== 'number' || !Number.isFinite(fireAt) || !title) return;

    const maxFutureMs = 24 * 60 * 60 * 1000;
    const boundedFireAt = Math.min(Date.now() + maxFutureMs, fireAt);

    clearScheduledTimer();

    const notifOptions = {
      body,
      icon: sanitizeIconPath(payload.icon),
      badge: sanitizeIconPath(payload.badge),
      tag,
    };

    const scheduleFallbackTimeout = () => {
      const delay = Math.max(0, boundedFireAt - Date.now());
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
              showTrigger: new self.TimestampTrigger(boundedFireAt),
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
    const tag =
      data.payload && typeof data.payload === 'object'
        ? sanitizeTag(data.payload.tag) || undefined
        : undefined;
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
