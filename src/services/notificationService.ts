/**
 * @file src/services/notificationService.ts
 * @description Service unifié de notifications multi-plateformes (Electron Desktop,
 * PWA / Service Worker, et fallback Web Notification API).
 *
 * Stratégie d'acheminement par priorité :
 * 1. **Electron (`window.focusflowDesktop`)** : notifications natives Windows gérées
 *    et planifiées dans `electron/main.cjs` via IPC.
 * 2. **Service Worker (`public/sw-notifications.js`)** : planification en arrière-plan
 *    via `SCHEDULE_TIMER_NOTIFICATION` (`TimestampTrigger` ou fallback `setTimeout`).
 * 3. **Web Notification API standard** : fallback direct si aucun SW actif n'est disponible.
 *
 * Déduplication :
 * Chaque fin de session possède un tag unique `focusflow-complete-${endTimestamp}` mémorisé
 * en mémoire (`firedTagSet`) et dans `localStorage` (`focusflow_fired_notif_tags_v1`, 30 derniers tags)
 * afin d'éviter qu'un même Pomodoro ou pause déclenche deux alertes (ex: SW + onglet réveillé).
 */
import type { SessionType } from './metricsService';

export type NotificationPermissionState = NotificationPermission | 'unsupported';

interface DesktopNotificationBridge {
  isDesktop: boolean;
  showNotification: (payload: {
    title: string;
    body?: string;
    tag?: string;
  }) => void;
  scheduleNotification: (payload: {
    tag: string;
    fireAt: number;
    title: string;
    body?: string;
  }) => void;
  cancelNotification: (tag?: string) => void;
}

declare global {
  interface Window {
    focusflowDesktop?: DesktopNotificationBridge;
  }
}

const DEFAULT_ICON = '/pwa-192x192.png';
const FIRED_TAGS_STORAGE_KEY = 'focusflow_fired_notif_tags_v1';
const firedTagSet = new Set<string>();

function readFiredTags(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(FIRED_TAGS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

function hasFiredTag(tag: string): boolean {
  if (firedTagSet.has(tag)) return true;
  return readFiredTags().includes(tag);
}

function markTagFired(tag: string): void {
  firedTagSet.add(tag);
  if (typeof localStorage === 'undefined') return;
  try {
    const next = [...readFiredTags().filter((t) => t !== tag), tag].slice(-30);
    localStorage.setItem(FIRED_TAGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

function getDesktopBridge(): DesktopNotificationBridge | null {
  if (typeof window === 'undefined') return null;
  return window.focusflowDesktop ?? null;
}

function isNotificationApiAvailable(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration) return registration;

    const readyWithTimeout = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 600)),
    ]);
    return readyWithTimeout;
  } catch {
    return null;
  }
}

function buildCompletionNotificationContent(
  mode: SessionType,
  durationMinutes: number,
  taskTitle?: string | null
): { title: string; body: string } {
  if (mode === 'focus') {
    return {
      title: 'Pomodoro terminé',
      body: taskTitle
        ? `Bravo ! ${durationMinutes} min terminées sur « ${taskTitle} ».`
        : `Session de ${durationMinutes} min terminée. Prenez une pause !`,
    };
  }
  if (mode === 'long_break') {
    return {
      title: 'Pause longue terminée',
      body: `Votre pause longue de ${durationMinutes} min est terminée. Prêt à reprendre ?`,
    };
  }
  return {
    title: 'Pause courte terminée',
    body: `Votre pause de ${durationMinutes} min est terminée. C’est reparti pour un bloc Focus !`,
  };
}

export const notificationService = {
  isSupported(): boolean {
    return Boolean(getDesktopBridge()) || isNotificationApiAvailable();
  },

  getPermission(): NotificationPermissionState {
    if (getDesktopBridge()) return 'granted';
    if (!isNotificationApiAvailable()) return 'unsupported';
    return Notification.permission;
  },

  async requestPermission(): Promise<NotificationPermissionState> {
    if (getDesktopBridge()) return 'granted';
    if (!isNotificationApiAvailable()) return 'unsupported';
    if (Notification.permission === 'granted' || Notification.permission === 'denied') {
      return Notification.permission;
    }
    try {
      return await Notification.requestPermission();
    } catch {
      return Notification.permission;
    }
  },

  async showNotification(
    title: string,
    options?: NotificationOptions
  ): Promise<boolean> {
    const desktop = getDesktopBridge();
    if (desktop) {
      desktop.showNotification({
        title,
        body: options?.body,
        tag: options?.tag,
      });
      return true;
    }

    if (!isNotificationApiAvailable()) return false;
    if (Notification.permission !== 'granted') return false;

    const payload: NotificationOptions = {
      icon: DEFAULT_ICON,
      badge: DEFAULT_ICON,
      ...options,
    };

    const registration = await getActiveServiceWorkerRegistration();
    if (registration && typeof registration.showNotification === 'function') {
      try {
        if (payload.tag && typeof registration.getNotifications === 'function') {
          const existing = await registration.getNotifications({ tag: payload.tag });
          if (existing.length > 0) {
            return true;
          }
        }
        await registration.showNotification(title, payload);
        return true;
      } catch {
        // Fallback to standard Web Notification API below
      }
    }

    try {
      const notif = new Notification(title, payload);
      notif.onclick = () => {
        try {
          window.focus();
          notif.close();
        } catch {
          // Ignore focus errors
        }
      };
      return true;
    } catch {
      return false;
    }
  },

  /**
   * Planifie à l'avance la notification de fin de session (Focus, Pause courte ou Pause longue)
   * à l'horodatage exact `endTimestamp` pour qu'elle arrive même si l'utilisateur quitte l'application.
   */
  async scheduleSessionCompletionNotification(
    mode: SessionType,
    endTimestamp: number,
    durationMinutes: number,
    taskTitle?: string | null
  ): Promise<void> {
    if (endTimestamp <= Date.now()) return;
    const tag = `focusflow-complete-${endTimestamp}`;
    const { title, body } = buildCompletionNotificationContent(
      mode,
      durationMinutes,
      taskTitle
    );

    const desktop = getDesktopBridge();
    if (desktop) {
      desktop.scheduleNotification({
        tag,
        fireAt: endTimestamp,
        title,
        body,
      });
      return;
    }

    if (!isNotificationApiAvailable() || Notification.permission !== 'granted') {
      return;
    }

    const registration = await getActiveServiceWorkerRegistration();
    const targetWorker = registration?.active ?? navigator.serviceWorker?.controller;
    if (targetWorker) {
      targetWorker.postMessage({
        type: 'SCHEDULE_TIMER_NOTIFICATION',
        payload: {
          tag,
          fireAt: endTimestamp,
          title,
          body,
          icon: DEFAULT_ICON,
          badge: DEFAULT_ICON,
        },
      });
    }
  },

  /** Annule la notification de fin de session planifiée (pause, reset, skip ou changement de mode). */
  async cancelScheduledSessionNotification(tag?: string): Promise<void> {
    const desktop = getDesktopBridge();
    if (desktop) {
      desktop.cancelNotification(tag);
    }

    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }
    const registration = await getActiveServiceWorkerRegistration();
    const targetWorker = registration?.active ?? navigator.serviceWorker?.controller;
    if (targetWorker) {
      targetWorker.postMessage({
        type: 'CANCEL_TIMER_NOTIFICATION',
        payload: { tag },
      });
    }
  },

  async notifyPomodoroStarted(
    durationMinutes: number,
    taskTitle?: string | null
  ): Promise<void> {
    const body = taskTitle
      ? `Session de ${durationMinutes} min · Tâche : ${taskTitle}`
      : `Session de concentration de ${durationMinutes} min lancée.`;
    await this.showNotification('Pomodoro démarré', {
      body,
      tag: 'focusflow-pomodoro-started',
    });
  },

  async notifyPomodoroCompleted(
    durationMinutes: number,
    taskTitle?: string | null,
    endTimestamp?: number
  ): Promise<void> {
    const tag = endTimestamp
      ? `focusflow-complete-${endTimestamp}`
      : 'focusflow-pomodoro-completed';
    if (hasFiredTag(tag)) return;
    markTagFired(tag);

    const { title, body } = buildCompletionNotificationContent(
      'focus',
      durationMinutes,
      taskTitle
    );
    await this.showNotification(title, {
      body,
      tag,
    });
  },

  async notifyBreakCompleted(
    breakType: 'short_break' | 'long_break',
    durationMinutes: number,
    endTimestamp?: number
  ): Promise<void> {
    const tag = endTimestamp
      ? `focusflow-complete-${endTimestamp}`
      : `focusflow-break-completed-${breakType}`;
    if (hasFiredTag(tag)) return;
    markTagFired(tag);

    const { title, body } = buildCompletionNotificationContent(
      breakType,
      durationMinutes
    );
    await this.showNotification(title, {
      body,
      tag,
    });
  },

  async notifyTaskCompleted(taskTitle: string): Promise<void> {
    await this.showNotification(`Tâche terminée : ${taskTitle}`, {
      body: 'Félicitations, cette tâche est marquée comme complétée.',
      tag: `focusflow-task-completed-${taskTitle}`,
    });
  },

  async notifyTaskAbandoned(taskTitle: string): Promise<void> {
    await this.showNotification(`Tâche abandonnée : ${taskTitle}`, {
      body: 'La tâche a été déplacée dans votre historique.',
      tag: `focusflow-task-abandoned-${taskTitle}`,
    });
  },
};
