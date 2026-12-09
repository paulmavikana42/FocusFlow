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
import { authService, AuthSession } from './services/authService';
import {
  DEFAULT_SETTINGS,
  metricsService,
  Task,
  UserSettings,
} from './services/metricsService';
import { notificationService } from './services/notificationService';
import { applyThemeVariables } from './utils/themes';

export function App() {
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('focus');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [statsRefreshTick, setStatsRefreshTick] = useState(0);
  const loadedIdentityRef = useRef<string | null>(null);

  const loadUserData = useCallback(async (showLoader = true) => {
    if (showLoader) {
      setIsReady(false);
    }
    const [loadedSettings, , loadedTasks] = await Promise.all([
      metricsService.getSettings(),
      metricsService.getSessions(),
      metricsService.getTasks(),
    ]);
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
      setAuthSession(existingSession);
      setIsAuthChecking(false);
    })();

    const unsubscribe = authService.onAuthStateChange((nextSession) => {
      if (!mounted) return;
      setAuthSession((prev) => {
        if (!nextSession) {
          loadedIdentityRef.current = null;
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

  useEffect(() => {
    if (!sessionIdentity) return;
    if (loadedIdentityRef.current === sessionIdentity) return;
    loadedIdentityRef.current = sessionIdentity;
    void loadUserData(true);
  }, [sessionIdentity, loadUserData]);

  // Silently flush queue and refresh metrics when connectivity returns
  useEffect(() => {
    if (!sessionIdentity) return;
    const handleOnline = () => {
      void metricsService.flushSyncQueue().then(async () => {
        const latestTasks = await metricsService.getTasks();
        setTasks(latestTasks);
        setStatsRefreshTick((t) => t + 1);
      });
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [sessionIdentity]);

  useEffect(() => {
    applyThemeVariables(settings.theme_name, settings.dark_mode);
  }, [settings.theme_name, settings.dark_mode]);

  const refreshTasks = useCallback(async () => {
    const latest = await metricsService.getTasks();
    setTasks(latest);
  }, []);

  const handleSessionRecorded = useCallback(() => {
    setStatsRefreshTick((t) => t + 1);
    void refreshTasks();
  }, [refreshTasks]);

  const handleCreateTask = useCallback(
    async (title: string, estimatedPomodoros: number) => {
      const created = await metricsService.createTask(title, estimatedPomodoros);
      await refreshTasks();
      setActiveTaskId(created.id);
    },
    [refreshTasks]
  );

  const handleCompleteTask = useCallback(async (id: string) => {
    const targetTask = tasks.find((t) => t.id === id);
    await metricsService.updateTaskStatus(id, 'completed');
    const latest = await metricsService.getTasks();
    setTasks(latest);
    setActiveTaskId((current) => {
      if (current !== id) return current;
      const nextPending = latest.find((t) => t.status === 'pending');
      return nextPending ? nextPending.id : null;
    });
    if (targetTask) {
      void notificationService.notifyTaskCompleted(targetTask.title);
    }
  }, [tasks]);

  const handleAbandonTask = useCallback(async (id: string) => {
    const targetTask = tasks.find((t) => t.id === id);
    await metricsService.updateTaskStatus(id, 'abandoned');
    const latest = await metricsService.getTasks();
    setTasks(latest);
    setActiveTaskId((current) => {
      if (current !== id) return current;
      const nextPending = latest.find((t) => t.status === 'pending');
      return nextPending ? nextPending.id : null;
    });
    if (targetTask) {
      void notificationService.notifyTaskAbandoned(targetTask.title);
    }
  }, [tasks]);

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
  }, [authSession, timer]);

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
    loadedIdentityRef.current = null;
    await authService.logout();
    setAuthSession(null);
    setTasks([]);
    setActiveTaskId(null);
    setSettings(DEFAULT_SETTINGS);
    setIsReady(false);
  }, []);

  if (isAuthChecking) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#09070F] text-sm text-[#9892AB]">
        Chargement de FocusFlow...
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
      <div className="flex min-h-screen w-full items-center justify-center bg-[#09070F] text-sm text-[#9892AB]">
        Chargement de FocusFlow...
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
          opacity={activeTab === 'focus' ? 0.58 : 0.25}
        />

        <div className="relative z-10 flex flex-1 flex-col w-full">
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
              onTogglePlayPause={timer.togglePlayPause}
              onReset={() => void timer.resetTimer()}
              onSkip={() => void timer.skipSession()}
              onSelectMode={timer.selectMode}
              onCreateTask={handleCreateTask}
              onSelectTask={handleSelectTask}
              onCompleteTask={(id) => void handleCompleteTask(id)}
              onAbandonTask={(id) => void handleAbandonTask(id)}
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
              onSettingsSaved={(updated) => setSettings(updated)}
            />
          )}

          {activeTab === 'about' && <AboutView themeName={settings.theme_name} />}
        </div>
      </main>
      <OfflineIndicator />
    </div>
  );
}

export default App;