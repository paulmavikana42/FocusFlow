/**
 * @file electron/preload.cjs
 * @description Pont sécurisé (`contextBridge`) exposé sur `window.focusflowDesktop`
 * lorsque l'application tourne dans Electron.
 *
 * Consommé par `src/services/notificationService.ts` pour router les notifications
 * immédiates et planifiées vers le processus principal (`electron/main.cjs`) sans jamais
 * exposer `ipcRenderer` ou Node.js au code frontend.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('focusflowDesktop', {
  isDesktop: true,
  /** Envoie une notification native immédiate. */
  showNotification(payload) {
    ipcRenderer.send('focusflow:show-notification', payload);
  },
  /** Programme une notification native à l'horodatage exact `payload.fireAt` (ms). */
  scheduleNotification(payload) {
    ipcRenderer.send('focusflow:schedule-notification', payload);
  },
  /** Annule une notification planifiée (ou toutes si `tag` est omis). */
  cancelNotification(tag) {
    ipcRenderer.send('focusflow:cancel-notification', { tag });
  },
});

// Relaie le signal de réveil système depuis le processus principal sans executeJavaScript
ipcRenderer.on('focusflow:wake', () => {
  window.dispatchEvent(new Event('focusflow:wake'));
});
