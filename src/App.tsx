/**
 * @file src/App.tsx
 * @description Composant racine orchestrant l'authentification, le bootstrap local-first,
 * la synchronisation multi-appareils en arrière-plan, le minuteur global et la navigation.
 *
 * Décisions d'architecture majeures :
 * - **Bootstrap instantané depuis le cache** (`getInitialBootstrapState`) : évite tout
 *   écran blanc si une session en cache existe, y compris hors-ligne.
 * - **Minuteur global** : `usePomodoroTimer` est monté ici (et non dans `FocusView`) afin
 *   que le décompte, la sonnerie et la complétion de session continuent même si l'utilisateur
 *   consulte `Stats`, `Settings` ou `About`.
 * - **Synchronisation fluide non bloquante** (`syncAllInBackground`) : déclenchée au démarrage,
 *   au retour réseau (`online`), au réveil OS (`focusflow:wake`), au focus/visibilité,
 *   via Supabase Realtime (debounce 350 ms), toutes les 20 s en polling léger, et sur
 *   changement d'onglet — en comparant les snapshots JSON pour limiter les re-renders inutiles.
 * - **Raccourcis clavier globaux** : `Espace` (Start/Pause) et `R` (Reset), ignorés lorsque
 *   le focus se trouve dans un champ de saisie (`INPUT`, `TEXTAREA`, `SELECT`, `contentEditable`).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AboutView } from './components/AboutView';
import { BackgroundWaves } from './components/BackgroundWaves';
import { FocusView } from './components/FocusView';
import { LoginScreen } from './components/LoginScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SettingsView } from './components/SettingsView';
import {
  MobileHeaderAndDrawer,
  NavTab,
  Sidebar,
} from './components/Sidebar';
import { StatsView } from './components/StatsView';
import {
  getPersistedActiveTaskId,
  usePomodoroTimer,
} from './hooks/usePomodoroTimer';
import {
  AmbientPlaybackStatus,
  AmbientPreferences,
  ambientSoundService,
  AmbientSoundType,
  readAmbientPreferences,
  writeAmbientPreferences,
} from './services/ambientSoundService';
import { authService, AuthSession } from './services/authService';
import {
  DEFAULT_SETTINGS,
  metricsService,
  Task,
  UserSettings,
} from './services/metricsService';
import { notificationService } from './services/notificationService';
import { applyThemeVariables } from './utils/themes';

/** Charge de manière synchrone l'état initial depuis `localStorage` pour un démarrage instantané. */
function getInitialBootstrapState() {
  const cachedSession = authService.getCachedSession();
  if (!cachedSession) {
    return {
      session: null as AuthSession | null,
      settings: DEFAULT_SETTINGS,
      sessions: [] as ReturnType<typeof metricsService.getCachedSessions>,
      tasks: [] as Task[],
      activeTaskId: null as string | null,
      ready: false,
    };
  }

  const cachedSettings = metricsService.getCachedSettings();
  const cachedSessions = metricsService.getCachedSessions();
  const cachedTasks = metricsService.getCachedTasks();
  const persistedTaskId = getPersistedActiveTaskId();
  const persistedPending = persistedTaskId
    ? cachedTasks.find((t) => t.id === persistedTaskId && t.status === 'pending')
    : undefined;
  const firstPending = cachedTasks.find((t) => t.status === 'pending');

  return {
    session: cachedSession,
    settings: cachedSettings,
    sessions: cachedSessions,
    tasks: cachedTasks,
    activeTaskId: persistedPending ? persistedPending.id : firstPending ? firstPending.id : null,
    ready: true,
  };
}

/** Coquille applicative principale de FocusFlow. */
export function App() {
  const [bootstrap] = useState(getInitialBootstrapState);
  const [authSession, setAuthSession] = useState<AuthSession | null>(bootstrap.session);
  const [isAuthChecking, setIsAuthChecking] = useState(!bootstrap.session);
  const [activeTab, setActiveTab] = useState<NavTab>('focus');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settings, setSettings] = useState<UserSettings>(bootstrap.settings);
  const [tasks, setTasks] = useState<Task[]>(bootstrap.tasks);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(bootstrap.activeTaskId);
  const [isReady, setIsReady] = useState(bootstrap.ready);
  const [statsRefreshTick, setStatsRefreshTick] = useState(0);
  const [ambientPrefs, setAmbientPrefs] = useState<AmbientPreferences>(() =>
    readAmbientPreferences()
  );
  const [isPreviewingAmbient, setIsPreviewingAmbient] = useState(false);
  const [ambientStatus, setAmbientStatus] = useState<AmbientPlaybackStatus>(() =>
    ambientSoundService.getStatus()
  );
  const loadedIdentityRef = useRef<string | null>(
    bootstrap.session ? bootstrap.session.userId ?? bootstrap.session.email : null
  );
  const inFlightBgSyncRef = useRef(false);
  const lastBgSyncAtRef = useRef(0);
  const settingsSnapshotRef = useRef(
    bootstrap.ready ? JSON.stringify(bootstrap.settings) : ''
  );
  const sessionsSnapshotRef = useRef(
    bootstrap.ready ? JSON.stringify(bootstrap.sessions) : ''
  );
  const tasksSnapshotRef = useRef(
    bootstrap.ready ? JSON.stringify(bootstrap.tasks) : ''
  );

  const loadUserData = useCallback(async (showLoader = true) => {
    if (showLoader) {
      setIsReady(false);
    }
    const [loadedSettings, loadedSessions, loadedTasks] = await Promise.all([
      metricsService.getSettings(),
      metricsService.getSessions(),
      metricsService.getTasks(),
    ]);
    settingsSnapshotRef.current = JSON.stringify(loadedSettings);
    sessionsSnapshotRef.current = JSON.stringify(loadedSessions);
    tasksSnapshotRef.current = JSON.stringify(loadedTasks);

    setSettings(loadedSettings);
    setTasks(loadedTasks);
    const persistedTaskId = getPersistedActiveTaskId();
    const persistedPending = persistedTaskId
      ? loadedTasks.find((t) => t.id === persistedTaskId && t.status === 'pending')
      : undefined;
    const firstPending = loadedTasks.find((t) => t.status === 'pending');
    setActiveTaskId(persistedPending ? persistedPending.id : firstPending ? firstPending.id : null);
    setStatsRefreshTick((t) => t + 1);
    applyThemeVariables(loadedSettings.theme_name, loadedSettings.dark_mode);
    setIsReady(true);
  }, []);

  useEffect(() => {
    let mounted = true;

    void (async () => {
      const existingSession = await authService.getSession();
      if (!mounted) return;
      setAuthSession((prev) => {
        if (!existingSession) return null;
        const prevIdentity = prev ? prev.userId ?? prev.email : null;
        const nextIdentity = existingSession.userId ?? existingSession.email;
        if (prev && prevIdentity === nextIdentity) {
          return prev;
        }
        return existingSession;
      });
      setIsAuthChecking(false);
    })();

    const unsubscribe = authService.onAuthStateChange((nextSession) => {
      if (!mounted) return;
      setAuthSession((prev) => {
        if (!nextSession) {
          ambientSoundService.stop(0.25);
          setIsPreviewingAmbient(false);
          void notificationService.cancelScheduledSessionNotification();
          loadedIdentityRef.current = null;
          settingsSnapshotRef.current = '';
          sessionsSnapshotRef.current = '';
          tasksSnapshotRef.current = '';
          setTasks([]);
          setActiveTaskId(null);
          setSettings(DEFAULT_SETTINGS);
          setIsReady(false);
          return null;
        }
        const prevIdentity = prev ? prev.userId ?? prev.email : null;
        const nextIdentity = nextSession.userId ?? nextSession.email;
        // Preserve existing state reference when token refreshes in background for the same user
        if (prev && prevIdentity === nextIdentity) {
          return prev;
        }
        return nextSession;
      });
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const sessionIdentity = authSession
    ? authSession.userId ?? authSession.email
    : null;
  const authUserId = authSession?.userId ?? null;

  const syncAllInBackground = useCallback(
    async (force = false) => {
      if (!sessionIdentity || inFlightBgSyncRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const now = Date.now();
      if (!force && now - lastBgSyncAtRef.current < 2500) return;

      inFlightBgSyncRef.current = true;
      lastBgSyncAtRef.current = now;
      try {
        await metricsService.flushSyncQueue();
        const [latestSettings, latestSessions, latestTasks] = await Promise.all([
          metricsService.getSettings(),
          metricsService.getSessions(),
          metricsService.getTasks(),
        ]);

        const nextSettingsJson = JSON.stringify(latestSettings);
        const nextSessionsJson = JSON.stringify(latestSessions);
        const nextTasksJson = JSON.stringify(latestTasks);

        if (nextSettingsJson !== settingsSnapshotRef.current) {
          settingsSnapshotRef.current = nextSettingsJson;
          setSettings(latestSettings);
          applyThemeVariables(latestSettings.theme_name, latestSettings.dark_mode);
        }

        const tasksChanged = nextTasksJson !== tasksSnapshotRef.current;
        if (tasksChanged) {
          tasksSnapshotRef.current = nextTasksJson;
          setTasks(latestTasks);
          setActiveTaskId((current) => {
            if (
              current &&
              latestTasks.some((t) => t.id === current && t.status === 'pending')
            ) {
              return current;
            }
            const persistedId = getPersistedActiveTaskId();
            const persistedPending = persistedId
              ? latestTasks.find((t) => t.id === persistedId && t.status === 'pending')
              : undefined;
            if (persistedPending) return persistedPending.id;
            const firstPending = latestTasks.find((t) => t.status === 'pending');
            return firstPending ? firstPending.id : null;
          });
        }

        const sessionsChanged = nextSessionsJson !== sessionsSnapshotRef.current;
        if (sessionsChanged || tasksChanged) {
          sessionsSnapshotRef.current = nextSessionsJson;
          setStatsRefreshTick((t) => t + 1);
        }
      } finally {
        inFlightBgSyncRef.current = false;
      }
    },
    [sessionIdentity]
  );

  useEffect(() => {
    if (!sessionIdentity) return;
    if (loadedIdentityRef.current === sessionIdentity) return;
    loadedIdentityRef.current = sessionIdentity;
    void loadUserData(true);
  }, [sessionIdentity, loadUserData]);

  // Automatic fluid sync on startup (when booted from cache), reconnect, OS wake, focus, visibility, Realtime & light polling
  useEffect(() => {
    if (!sessionIdentity) return;

    void syncAllInBackground(true);

    let realtimeTimer: ReturnType<typeof setTimeout> | null = null;
    const handleOnline = () => void syncAllInBackground(true);
    const handleWake = () => void syncAllInBackground(true);
    const handleFocus = () => void syncAllInBackground(false);
    const handleRemoteSynced = () => void syncAllInBackground(true);
    const handleVisibility = () => {
      if (!document.hidden) {
        void syncAllInBackground(false);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('focusflow:wake', handleWake);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('focusflow:remote-synced', handleRemoteSynced);
    document.addEventListener('visibilitychange', handleVisibility);

    const pollInterval = setInterval(() => {
      if (!document.hidden && navigator.onLine !== false) {
        void syncAllInBackground(false);
      }
    }, 20_000);

    const unsubscribeRealtime = authUserId
      ? metricsService.subscribeToRemoteChanges(authUserId, () => {
          if (realtimeTimer !== null) {
            clearTimeout(realtimeTimer);
          }
          realtimeTimer = setTimeout(() => {
            realtimeTimer = null;
            void syncAllInBackground(true);
          }, 350);
        })
      : () => {};

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focusflow:wake', handleWake);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('focusflow:remote-synced', handleRemoteSynced);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(pollInterval);
      if (realtimeTimer !== null) {
        clearTimeout(realtimeTimer);
      }
      unsubscribeRealtime();
    };
  }, [sessionIdentity, authUserId, syncAllInBackground]);

  useEffect(() => {
    if (!sessionIdentity || !isReady) return;
    void syncAllInBackground(false);
  }, [activeTab, sessionIdentity, isReady, syncAllInBackground]);

  useEffect(() => {
    applyThemeVariables(settings.theme_name, settings.dark_mode);
  }, [settings.theme_name, settings.dark_mode]);

  const syncTasksFromCache = useCallback(() => {
    const cached = metricsService.getCachedTasks();
    tasksSnapshotRef.current = JSON.stringify(cached);
    setTasks(cached);
    return cached;
  }, []);

  const handleSessionRecorded = useCallback(() => {
    sessionsSnapshotRef.current = JSON.stringify(metricsService.getCachedSessions());
    setStatsRefreshTick((t) => t + 1);
    syncTasksFromCache();
  }, [syncTasksFromCache]);

  const handleCreateTask = useCallback(
    async (title: string, estimatedPomodoros: number) => {
      const pending = metricsService.createTask(title, estimatedPomodoros);
      const cached = syncTasksFromCache();
      if (cached.length > 0) {
        setActiveTaskId(cached[0].id);
      }
      const created = await pending;
      syncTasksFromCache();
      setActiveTaskId(created.id);
    },
    [syncTasksFromCache]
  );

  const handleCompleteTask = useCallback(async (id: string) => {
    const targetTask = tasks.find((t) => t.id === id);
    const pending = metricsService.updateTaskStatus(id, 'completed');
    const latest = syncTasksFromCache();
    setActiveTaskId((current) => {
      if (current !== id) return current;
      const nextPending = latest.find((t) => t.status === 'pending');
      return nextPending ? nextPending.id : null;
    });
    if (targetTask) {
      void notificationService.notifyTaskCompleted(targetTask.title);
    }
    await pending;
    syncTasksFromCache();
    setStatsRefreshTick((t) => t + 1);
  }, [tasks, syncTasksFromCache]);

  const handleAbandonTask = useCallback(async (id: string) => {
    const targetTask = tasks.find((t) => t.id === id);
    const pending = metricsService.updateTaskStatus(id, 'abandoned');
    const latest = syncTasksFromCache();
    setActiveTaskId((current) => {
      if (current !== id) return current;
      const nextPending = latest.find((t) => t.status === 'pending');
      return nextPending ? nextPending.id : null;
    });
    if (targetTask) {
      void notificationService.notifyTaskAbandoned(targetTask.title);
    }
    await pending;
    syncTasksFromCache();
    setStatsRefreshTick((t) => t + 1);
  }, [tasks, syncTasksFromCache]);

  const handleSelectTask = useCallback((id: string) => {
    setActiveTaskId((current) => (current === id ? null : id));
  }, []);

  const activeTaskTitle = useMemo(
    () => tasks.find((t) => t.id === activeTaskId)?.title ?? null,
    [tasks, activeTaskId]
  );

  const timer = usePomodoroTimer(
    settings,
    activeTaskId,
    handleSessionRecorded,
    activeTaskTitle,
    Boolean(authSession && isReady)
  );

  const shouldPlayAmbientForFocus = Boolean(
    authSession && isReady && timer.mode === 'focus' && timer.isRunning
  );

  useEffect(() => {
    ambientSoundService.setVolume(ambientPrefs.volume);
  }, [ambientPrefs.volume]);

  useEffect(() => {
    if (shouldPlayAmbientForFocus) {
      setIsPreviewingAmbient(false);
    }
  }, [shouldPlayAmbientForFocus]);

  useEffect(() => {
    if (!authSession) {
      ambientSoundService.stop(0.25);
      return;
    }
    if (ambientPrefs.sound === 'none') {
      ambientSoundService.stop(0.45);
      return;
    }
    if (shouldPlayAmbientForFocus || isPreviewingAmbient) {
      ambientSoundService.start(ambientPrefs.sound);
    } else {
      ambientSoundService.stop(0.65);
    }
  }, [authSession, ambientPrefs.sound, shouldPlayAmbientForFocus, isPreviewingAmbient]);

  useEffect(() => {
    return ambientSoundService.subscribeStatus(setAmbientStatus);
  }, []);

  useEffect(() => {
    ambientSoundService.setRemoteHandlers({
      onPlay: () => {
        if (ambientPrefs.sound === 'none') return;
        if (timer.mode === 'focus' && !timer.isRunning && timer.hasStarted) {
          timer.togglePlayPause();
        } else {
          setIsPreviewingAmbient(true);
        }
      },
      onPause: () => {
        if (shouldPlayAmbientForFocus) {
          timer.togglePlayPause();
        } else {
          setIsPreviewingAmbient(false);
        }
      },
    });
  }, [ambientPrefs.sound, shouldPlayAmbientForFocus, timer]);

  useEffect(() => {
    return () => {
      ambientSoundService.stop(0.2);
    };
  }, []);

  const handleChangeAmbientSound = useCallback(
    (sound: AmbientSoundType) => {
      setAmbientPrefs((prev) => {
        const next: AmbientPreferences = { ...prev, sound };
        writeAmbientPreferences(next);
        return next;
      });
      if (sound === 'none') {
        setIsPreviewingAmbient(false);
        ambientSoundService.stop(0.35);
      } else {
        // Appel synchrone dans le clic utilisateur pour autoriser <audio>.play() sur iOS Safari
        ambientSoundService.unlock();
        ambientSoundService.start(sound);
        if (!shouldPlayAmbientForFocus) {
          setIsPreviewingAmbient(true);
        }
      }
    },
    [shouldPlayAmbientForFocus]
  );

  const handleChangeAmbientVolume = useCallback((volume: number) => {
    const clamped = Math.max(0, Math.min(1, volume));
    setAmbientPrefs((prev) => {
      const next: AmbientPreferences = { ...prev, volume: clamped };
      writeAmbientPreferences(next);
      return next;
    });
    ambientSoundService.setVolume(clamped);
  }, []);

  const handleToggleAmbientPreview = useCallback(() => {
    if (ambientPrefs.sound === 'none') return;
    if (isPreviewingAmbient) {
      setIsPreviewingAmbient(false);
      ambientSoundService.stop(0.45);
    } else {
      ambientSoundService.unlock();
      ambientSoundService.start(ambientPrefs.sound);
      setIsPreviewingAmbient(true);
    }
  }, [ambientPrefs.sound, isPreviewingAmbient]);

  const handleTogglePlayPauseWithAudio = useCallback(() => {
    ambientSoundService.unlock();
    if (
      ambientPrefs.sound !== 'none' &&
      timer.mode === 'focus' &&
      !timer.isRunning
    ) {
      ambientSoundService.start(ambientPrefs.sound);
    }
    timer.togglePlayPause();
  }, [ambientPrefs.sound, timer]);

  useEffect(() => {
    if (!authSession) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        ambientSoundService.unlock();
        if (
          ambientPrefs.sound !== 'none' &&
          timer.mode === 'focus' &&
          !timer.isRunning
        ) {
          ambientSoundService.start(ambientPrefs.sound);
        }
        timer.togglePlayPause();
      } else if (e.key === 'r' || e.key === 'R') {
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          void timer.resetTimer();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [authSession, ambientPrefs.sound, timer]);

  const handleAuthSuccess = useCallback(
    async (session: AuthSession) => {
      const nextIdentity = session.userId ?? session.email;
      loadedIdentityRef.current = nextIdentity;
      setAuthSession(session);
      await loadUserData(true);
    },
    [loadUserData]
  );

  const handleLogout = useCallback(async () => {
    setMobileMenuOpen(false);
    ambientSoundService.stop(0.25);
    setIsPreviewingAmbient(false);
    loadedIdentityRef.current = null;
    await notificationService.cancelScheduledSessionNotification();
    await authService.logout();
    setAuthSession(null);
    setTasks([]);
    setActiveTaskId(null);
    setSettings(DEFAULT_SETTINGS);
    setIsReady(false);
  }, []);

  if (isAuthChecking) {
    return (
      <div
        className="flex min-h-screen w-full items-center justify-center text-xs font-medium"
        style={{ backgroundColor: 'var(--ff-bg)', color: 'var(--ff-text-muted)' }}
      >
        Chargement…
      </div>
    );
  }

  if (!authSession) {
    return (
      <LoginScreen
        onSuccess={(session) => void handleAuthSuccess(session)}
        themeName={settings.theme_name}
      />
    );
  }

  if (!isReady) {
    return (
      <div
        className="flex min-h-screen w-full items-center justify-center text-xs font-medium"
        style={{ backgroundColor: 'var(--ff-bg)', color: 'var(--ff-text-muted)' }}
      >
        Chargement…
      </div>
    );
  }

  return (
    <div
      className="relative flex min-h-screen w-full flex-col md:flex-row md:pl-[88px] overflow-x-clip"
      style={{ backgroundColor: 'var(--ff-bg)', color: 'var(--ff-text)' }}
    >
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onLogout={() => void handleLogout()}
        themeName={settings.theme_name}
        userEmail={authSession.email}
      />

      <MobileHeaderAndDrawer
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onLogout={() => void handleLogout()}
        themeName={settings.theme_name}
        userEmail={authSession.email}
        isOpen={mobileMenuOpen}
        onOpen={() => setMobileMenuOpen(true)}
        onClose={() => setMobileMenuOpen(false)}
      />

      <main className="relative flex-1 min-w-0 flex flex-col overflow-y-auto overflow-x-hidden">
        <BackgroundWaves
          themeName={settings.theme_name}
          opacity={activeTab === 'focus' ? 0.6 : 0.35}
        />

        <div
          key={activeTab}
          className="ff-view-enter relative z-10 flex flex-1 flex-col w-full"
        >
          {activeTab === 'focus' && (
            <FocusView
              mode={timer.mode}
              remainingSeconds={timer.remainingSeconds}
              totalSeconds={timer.totalSeconds}
              isRunning={timer.isRunning}
              hasStarted={timer.hasStarted}
              nextPreview={timer.nextPreview}
              themeName={settings.theme_name}
              tasks={tasks}
              activeTaskId={activeTaskId}
              onTogglePlayPause={handleTogglePlayPauseWithAudio}
              onReset={() => void timer.resetTimer()}
              onSkip={() => void timer.skipSession()}
              onSelectMode={timer.selectMode}
              onCreateTask={handleCreateTask}
              onSelectTask={handleSelectTask}
              onCompleteTask={(id) => void handleCompleteTask(id)}
              onAbandonTask={(id) => void handleAbandonTask(id)}
              ambientSound={ambientPrefs.sound}
              ambientVolume={ambientPrefs.volume}
              ambientStatus={ambientStatus}
              isPreviewingAmbient={isPreviewingAmbient}
              onChangeAmbientSound={handleChangeAmbientSound}
              onChangeAmbientVolume={handleChangeAmbientVolume}
              onToggleAmbientPreview={handleToggleAmbientPreview}
            />
          )}

          {activeTab === 'stats' && (
            <StatsView
              themeName={settings.theme_name}
              refreshTrigger={statsRefreshTick}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              onSettingsSaved={(updated) => {
                settingsSnapshotRef.current = JSON.stringify(updated);
                setSettings(updated);
              }}
            />
          )}

          {activeTab === 'about' && (
            <AboutView
              themeName={settings.theme_name}
              settings={settings}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          )}
        </div>
      </main>
      <OfflineIndicator />
    </div>
  );
}

export default App;