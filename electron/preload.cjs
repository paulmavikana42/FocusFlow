const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('focusflowDesktop', {
  isDesktop: true,
  showNotification(payload) {
    ipcRenderer.send('focusflow:show-notification', payload);
  },
  scheduleNotification(payload) {
    ipcRenderer.send('focusflow:schedule-notification', payload);
  },
  cancelNotification(tag) {
    ipcRenderer.send('focusflow:cancel-notification', { tag });
  },
});
