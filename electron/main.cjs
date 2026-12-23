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

/** Nettoie et borne une chaîne IPC destinée à une notification système. */
function sanitizeNotificationText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

/** Valide le format d'un tag de notification transmis via IPC. */
function sanitizeNotificationTag(value) {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().slice(0, 120);
  return /^[a-zA-Z0-9._:-]+$/.test(trimmed) ? trimmed : undefined;
}

/**
 * Résout une URL `app://focusflow/...` vers un fichier sûr strictement confiné dans `dist/`.
 * Rejette les encodages invalides, octets nuls et tentatives de path traversal via la
 * frontière `DIST_DIR + path.sep`, et retombe sur `index.html` pour les routes SPA.
 */
function resolveDistFile(requestUrl) {
  const indexFallback = path.join(DIST_DIR, 'index.html');
  let parsed;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return indexFallback;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return indexFallback;
  }

  if (pathname.includes('\0') || pathname.includes('\\')) {
    return indexFallback;
  }
  if (pathname === '/' || pathname === '') {
    pathname = '/index.html';
  }

  const relativePath = pathname.replace(/^\/+/, '');
  const candidate = path.resolve(DIST_DIR, relativePath);
  const insideDist = candidate.startsWith(DIST_DIR + path.sep);

  if (insideDist && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }
  return indexFallback;
}

/** Vérifie qu'une URL de navigation interne reste confinée à `app://focusflow` (ou `ELECTRON_START_URL` en dev). */
function isAllowedNavigationUrl(targetUrl, devUrl) {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol === 'app:' && parsed.host === 'focusflow') {
      return true;
    }
    if (devUrl) {
      const parsedDev = new URL(devUrl);
      if (parsed.origin === parsedDev.origin) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

/** Crée la fenêtre principale sandboxée (`contextIsolation: true`, `nodeIntegration: false`). */
function createMainWindow() {
  const devUrl = process.env.ELECTRON_START_URL;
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

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedNavigationUrl(targetUrl, devUrl)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(targetUrl)) {
        void shell.openExternal(targetUrl);
      }
    }
  });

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
    if (!payload || typeof payload !== 'object') return;
    const title = sanitizeNotificationText(payload.title, 120);
    const body = sanitizeNotificationText(payload.body, 300);
    const tag = sanitizeNotificationTag(payload.tag);
    if (!title) return;
    showDesktopNotification({ title, body, tag });
  });

  ipcMain.on('focusflow:schedule-notification', (_event, payload) => {
    if (!payload || typeof payload !== 'object') return;
    const tag = sanitizeNotificationTag(payload.tag);
    const title = sanitizeNotificationText(payload.title, 120);
    const body = sanitizeNotificationText(payload.body, 300);
    const fireAt = payload.fireAt;
    if (!tag || !title || typeof fireAt !== 'number' || !Number.isFinite(fireAt)) return;
    const maxFutureMs = 24 * 60 * 60 * 1000;
    const delay = Math.min(maxFutureMs, Math.max(0, fireAt - Date.now()));
    clearDesktopNotificationTimer();
    const timerId = setTimeout(() => {
      scheduledNotifications.delete(tag);
      showDesktopNotification({ title, body, tag });
    }, delay);
    scheduledNotifications.set(tag, timerId);
  });

  ipcMain.on('focusflow:cancel-notification', (_event, payload) => {
    const tag =
      payload && typeof payload === 'object' ? sanitizeNotificationTag(payload.tag) : undefined;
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

  // Notifie le renderer via IPC sécurisé plutôt qu'executeJavaScript
  const notifyRendererWake = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('focusflow:wake');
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
