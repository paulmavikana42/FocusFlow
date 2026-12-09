export type NotificationPermissionState = NotificationPermission | 'unsupported';

const DEFAULT_ICON = '/pwa-192x192.png';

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

export const notificationService = {
  isSupported(): boolean {
    return isNotificationApiAvailable();
  },

  getPermission(): NotificationPermissionState {
    if (!isNotificationApiAvailable()) return 'unsupported';
    return Notification.permission;
  },

  async requestPermission(): Promise<NotificationPermissionState> {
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
    taskTitle?: string | null
  ): Promise<void> {
    const body = taskTitle
      ? `Bravo ! ${durationMinutes} min terminées sur « ${taskTitle} ».`
      : `Session de ${durationMinutes} min terminée. Prenez une pause !`;
    await this.showNotification('Pomodoro terminé', {
      body,
      tag: 'focusflow-pomodoro-completed',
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
