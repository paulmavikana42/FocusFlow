/**
 * @file electron/main.cjs
 * @description Processus principal Electron de l'application desktop FocusFlow (Windows `.exe`).
 *
 * Responsabilités :
 * - Sert le build statique `dist/` via un protocole privilégié sécurisé `app://focusflow/...`
 *   (évite les limitations de `file://` avec `localStorage`, Fetch API et le routage SPA).
 * - Impose un verrou d'instance unique (`requestSingleInstanceLock`).
 * - Gère la planification et la déduplication par `tag` des notifications natives Windows
 *   via IPC (voir `electron/preload.cjs`), garantissant leur déclenchement même si la fenêtre
 *   est réduite ou en arrière-plan.
 * - Écoute `powerMonitor` (`resume` / `unlock-screen`) pour diffuser l'événement personnalisé
 *   `focusflow:wake` dans le renderer afin de recaler immédiatement le minuteur et la sync cloud.
 * - En développement, peut charger un serveur local via `ELECTRON_START_URL`.
 */
const {
  app,
  BrowserWindow,
  ipcMain,
  net,
  Notification,
  powerMonitor,
  protocol,
  session,
  shell,
} = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const DIST_DIR = path.resolve(__dirname, '../dist');
const ICON_PATH = path.resolve(__dirname, 'assets/icon.png');
const PRELOAD_PATH = path.resolve(__dirname, 'preload.cjs');

// Déclare `app://` comme schéma standard sécurisé avant `app.whenReady()`
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  app.quit();
}

let mainWindow = null;
/** Timers `setTimeout` actifs côté processus principal, indexés par `tag` de notification. */
const scheduledNotifications = new Map();
/** Historique borné (50 entrées) des tags déjà affichés pour éviter tout doublon IPC/renderer. */
const firedNotificationTags = new Set();

/** Affiche une notification système native et ramène la fenêtre principale au clic. */
function showDesktopNotification({ title, body, tag }) {
  if (!title || !Notification.isSupported()) return;
  if (tag) {
    clearDesktopNotificationTimer(tag);
    if (firedNotificationTags.has(tag)) return;
    firedNotificationTags.add(tag);
    if (firedNotificationTags.size > 50) {
      const oldest = firedNotificationTags.values().next().value;
      if (oldest) firedNotificationTags.delete(oldest);
    }
  }
  const notification = new Notification({
    title: String(title),
    body: body ? String(body) : '',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
  });
  notification.on('click', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });
  notification.show();
}

/** Annule le timer natif d'un `tag` donné, ou tous les timers si `tag` est omis. */
function clearDesktopNotificationTimer(tag) {
  if (!tag) {
    for (const timerId of scheduledNotifications.values()) {
      clearTimeout(timerId);
    }
    scheduledNotifications.clear();
    return;
  }
  const existing = scheduledNotifications.get(tag);
  if (existing !== undefined) {
    clearTimeout(existing);
    scheduledNotifications.delete(tag);
  }
}

/**
 * Résout une URL `app://focusflow/...` vers un fichier sûr dans `dist/`.
 * Protège contre le path traversal et retombe sur `index.html` pour les routes SPA.
 */
function resolveDistFile(requestUrl) {
  const parsed = new URL(requestUrl);
  let pathname = decodeURIComponent(parsed.pathname);
  if (pathname === '/' || pathname === '') {
    pathname = '/index.html';
  }
  const normalized = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  const candidate = path.resolve(DIST_DIR, `.${normalized}`);

  if (candidate.startsWith(DIST_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }
  return path.join(DIST_DIR, 'index.html');
}

/** Crée la fenêtre principale sandboxée (`contextIsolation: true`, `nodeIntegration: false`). */
function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 900,
    minHeight: 650,
    title: 'FocusFlow',
    backgroundColor: '#09070F',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: fs.existsSync(PRELOAD_PATH) ? PRELOAD_PATH : undefined,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.ELECTRON_START_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadURL('app://focusflow/index.html');
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.focusflow.desktop');
  }

  ipcMain.on('focusflow:show-notification', (_event, payload) => {
    if (payload && typeof payload === 'object') {
      showDesktopNotification(payload);
    }
  });

  ipcMain.on('focusflow:schedule-notification', (_event, payload) => {
    if (!payload || typeof payload !== 'object') return;
    const { tag, fireAt, title, body } = payload;
    if (!tag || typeof fireAt !== 'number' || !title) return;
    clearDesktopNotificationTimer();
    const delay = Math.max(0, fireAt - Date.now());
    const timerId = setTimeout(() => {
      scheduledNotifications.delete(tag);
      showDesktopNotification({ title, body, tag });
    }, delay);
    scheduledNotifications.set(tag, timerId);
  });

  ipcMain.on('focusflow:cancel-notification', (_event, payload) => {
    const tag = payload && typeof payload === 'object' ? payload.tag : undefined;
    clearDesktopNotificationTimer(tag);
  });

  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'notifications') {
      callback(true);
      return;
    }
    callback(false);
  });

  protocol.handle('app', (request) => {
    const filePath = resolveDistFile(request.url);
    return net.fetch(pathToFileURL(filePath).toString());
  });

  createMainWindow();

  const notifyRendererWake = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      void mainWindow.webContents
        .executeJavaScript('window.dispatchEvent(new Event("focusflow:wake"))')
        .catch(() => {});
    }
  };

  powerMonitor.on('resume', notifyRendererWake);
  powerMonitor.on('unlock-screen', notifyRendererWake);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
