import { useCallback, useEffect, useRef, useState } from 'react';
import {
  metricsService,
  SessionType,
  UserSettings,
} from '../services/metricsService';
import { notificationService } from '../services/notificationService';
import { playNotificationChime } from '../utils/sound';

const TIMER_STORAGE_KEY = 'focusflow_timer_state_v1';

interface PersistedTimerState {
  mode: SessionType;
  isRunning: boolean;
  hasStarted: boolean;
  endTimestamp: number | null;
  pausedRemainingSeconds: number;
  activeTaskId: string | null;
  completedFocusInCycle: number;
}

export interface NextSessionPreview {
  type: SessionType;
  label: string;
  minutes: number;
}

function readPersistedTimerState(): PersistedTimerState | null {
  if (typeof localStorage === 'undefined') return null;
  const raw = localStorage.getItem(TIMER_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedTimerState>;
    if (
      parsed.mode !== 'focus' &&
      parsed.mode !== 'short_break' &&
      parsed.mode !== 'long_break'
    ) {
      return null;
    }
    return {
      mode: parsed.mode,
      isRunning: Boolean(parsed.isRunning),
      hasStarted: Boolean(parsed.hasStarted),
      endTimestamp:
        typeof parsed.endTimestamp === 'number' ? parsed.endTimestamp : null,
      pausedRemainingSeconds:
        typeof parsed.pausedRemainingSeconds === 'number'
          ? Math.max(0, parsed.pausedRemainingSeconds)
          : 0,
      activeTaskId:
        typeof parsed.activeTaskId === 'string' ? parsed.activeTaskId : null,
      completedFocusInCycle:
        typeof parsed.completedFocusInCycle === 'number'
          ? Math.max(0, parsed.completedFocusInCycle)
          : 0,
    };
  } catch {
    return null;
  }
}

function writePersistedTimerState(state: PersistedTimerState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function getPersistedActiveTaskId(): string | null {
  const persisted = readPersistedTimerState();
  if (!persisted || (!persisted.isRunning && !persisted.hasStarted)) {
    return null;
  }
  return persisted.activeTaskId;
}

export function usePomodoroTimer(
  settings: UserSettings,
  activeTaskId: string | null,
  onSessionRecorded: () => void,
  activeTaskTitle?: string | null,
  canProcessCompletion = true
) {
  const initialPersistedRef = useRef<PersistedTimerState | null>(
    readPersistedTimerState()
  );

  const [mode, setMode] = useState<SessionType>(() => {
    return initialPersistedRef.current?.mode ?? 'focus';
  });

  const [completedFocusInCycle, setCompletedFocusInCycle] = useState<number>(() => {
    return initialPersistedRef.current?.completedFocusInCycle ?? 0;
  });

  const [hasStarted, setHasStarted] = useState<boolean>(() => {
    const p = initialPersistedRef.current;
    if (!p) return false;
    return p.hasStarted || p.isRunning;
  });

  const [isRunning, setIsRunning] = useState<boolean>(() => {
    const p = initialPersistedRef.current;
    if (!p || !p.isRunning || p.endTimestamp === null) return false;
    return p.endTimestamp > Date.now();
  });

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    const p = initialPersistedRef.current;
    if (p) {
      if (p.isRunning && p.endTimestamp !== null) {
        return Math.max(0, Math.ceil((p.endTimestamp - Date.now()) / 1000));
      }
      if (p.hasStarted) {
        return Math.max(0, p.pausedRemainingSeconds);
      }
      if (p.mode === 'short_break') return settings.short_break_minutes * 60;
      if (p.mode === 'long_break') return settings.long_break_minutes * 60;
    }
    return settings.focus_minutes * 60;
  });

  const endTimeRef = useRef<number | null>(
    initialPersistedRef.current?.isRunning &&
      initialPersistedRef.current.endTimestamp !== null
      ? initialPersistedRef.current.endTimestamp
      : null
  );
  const pendingExpiredCompletionRef = useRef<{
    mode: SessionType;
    endTimestamp: number;
    activeTaskId: string | null;
    completedFocusInCycle: number;
  } | null>(
    initialPersistedRef.current &&
      initialPersistedRef.current.isRunning &&
      initialPersistedRef.current.endTimestamp !== null &&
      initialPersistedRef.current.endTimestamp <= Date.now()
      ? {
          mode: initialPersistedRef.current.mode,
          endTimestamp: initialPersistedRef.current.endTimestamp,
          activeTaskId: initialPersistedRef.current.activeTaskId,
          completedFocusInCycle: initialPersistedRef.current.completedFocusInCycle,
        }
      : null
  );

  const completingRef = useRef(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const activeTaskIdRef = useRef<string | null>(activeTaskId);
  activeTaskIdRef.current = activeTaskId;
  const activeTaskTitleRef = useRef<string | null>(activeTaskTitle ?? null);
  activeTaskTitleRef.current = activeTaskTitle ?? null;

  const getPlannedMinutes = useCallback(
    (targetMode: SessionType, cfg: UserSettings = settingsRef.current): number => {
      if (targetMode === 'focus') return cfg.focus_minutes;
      if (targetMode === 'short_break') return cfg.short_break_minutes;
      return cfg.long_break_minutes;
    },
    []
  );

  const totalSeconds = getPlannedMinutes(mode) * 60;

  useEffect(() => {
    if (!isRunning && !hasStarted && !pendingExpiredCompletionRef.current) {
      setRemainingSeconds(getPlannedMinutes(mode, settings) * 60);
    }
  }, [settings, mode, isRunning, hasStarted, getPlannedMinutes]);

  // Keep persisted activeTaskId in sync while running or paused
  useEffect(() => {
    if (!isRunning && !hasStarted) return;
    const current = readPersistedTimerState();
    if (current && current.activeTaskId !== activeTaskId) {
      writePersistedTimerState({ ...current, activeTaskId });
    }
  }, [activeTaskId, isRunning, hasStarted]);

  const getNextPreview = useCallback((): NextSessionPreview => {
    if (mode === 'focus') {
      const willBeLong = (completedFocusInCycle + 1) % 4 === 0;
      return willBeLong
        ? {
            type: 'long_break',
            label: 'Long Break',
            minutes: settings.long_break_minutes,
          }
        : {
            type: 'short_break',
            label: 'Short Break',
            minutes: settings.short_break_minutes,
          };
    }
    return {
      type: 'focus',
      label: 'Pomodoro',
      minutes: settings.focus_minutes,
    };
  }, [mode, completedFocusInCycle, settings]);

  const advanceToNextMode = useCallback(
    (
      wasCompletedFocus: boolean,
      sourceMode: SessionType = mode,
      sourceCycleCount: number = completedFocusInCycle
    ) => {
      let nextMode: SessionType = 'focus';
      let nextCycle = sourceCycleCount;

      if (sourceMode === 'focus') {
        nextCycle = wasCompletedFocus ? sourceCycleCount + 1 : sourceCycleCount;
        const shouldLongBreak = wasCompletedFocus && nextCycle % 4 === 0;
        nextMode = shouldLongBreak ? 'long_break' : 'short_break';
        if (wasCompletedFocus) {
          setCompletedFocusInCycle(nextCycle);
        }
      }

      const nextSeconds = getPlannedMinutes(nextMode) * 60;
      setMode(nextMode);
      setRemainingSeconds(nextSeconds);
      setIsRunning(false);
      setHasStarted(false);
      endTimeRef.current = null;
      completingRef.current = false;

      writePersistedTimerState({
        mode: nextMode,
        isRunning: false,
        hasStarted: false,
        endTimestamp: null,
        pausedRemainingSeconds: nextSeconds,
        activeTaskId: activeTaskIdRef.current,
        completedFocusInCycle: nextCycle,
      });
    },
    [mode, completedFocusInCycle, getPlannedMinutes]
  );

  const completeNaturally = useCallback(
    async (override?: {
      mode: SessionType;
      endTimestamp: number;
      activeTaskId: string | null;
      completedFocusInCycle: number;
    }) => {
      if (completingRef.current) return;
      completingRef.current = true;
      setIsRunning(false);
      endTimeRef.current = null;

      const targetMode = override?.mode ?? mode;
      const targetCycle = override?.completedFocusInCycle ?? completedFocusInCycle;
      const targetTaskId =
        targetMode === 'focus'
          ? override?.activeTaskId ?? activeTaskIdRef.current
          : null;
      const completedAtIso = override?.endTimestamp
        ? new Date(override.endTimestamp).toISOString()
        : new Date().toISOString();

      if (settingsRef.current.sound_enabled) {
        playNotificationChime();
      }

      const plannedMinutes = getPlannedMinutes(targetMode);
      if (targetMode === 'focus') {
        void notificationService.notifyPomodoroCompleted(
          plannedMinutes,
          activeTaskTitleRef.current
        );
      }

      await metricsService.recordSession({
        session_type: targetMode,
        planned_minutes: plannedMinutes,
        actual_seconds: plannedMinutes * 60,
        status: 'completed',
        completed_at: completedAtIso,
        task_id: targetTaskId,
      });

      if (targetTaskId) {
        await metricsService.incrementTaskPomodoro(targetTaskId);
      }

      onSessionRecorded();
      advanceToNextMode(targetMode === 'focus', targetMode, targetCycle);
    },
    [mode, completedFocusInCycle, getPlannedMinutes, onSessionRecorded, advanceToNextMode]
  );

  // If the timer expired while the app/device was closed or sleeping, complete it once ready
  useEffect(() => {
    if (!canProcessCompletion) return;
    const pending = pendingExpiredCompletionRef.current;
    if (!pending) return;
    pendingExpiredCompletionRef.current = null;
    void completeNaturally(pending);
  }, [canProcessCompletion, completeNaturally]);

  useEffect(() => {
    if (!isRunning) return;

    const tick = () => {
      if (endTimeRef.current === null) return;
      const diffMs = endTimeRef.current - Date.now();
      const nextSeconds = Math.max(0, Math.ceil(diffMs / 1000));
      setRemainingSeconds(nextSeconds);

      if (diffMs <= 0) {
        void completeNaturally();
      }
    };

    tick();
    const intervalId = window.setInterval(tick, 250);
    const handleVisibility = () => {
      if (!document.hidden) {
        tick();
      }
    };
    const handleWindowFocus = () => {
      tick();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [isRunning, completeNaturally]);

  useEffect(() => {
    if (isRunning) {
      const m = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
      const s = String(remainingSeconds % 60).padStart(2, '0');
      const prefix = mode === 'focus' ? 'Focus' : 'Pause';
      document.title = `${m}:${s} · ${prefix} — FocusFlow`;
    } else {
      document.title = 'FocusFlow — Concentration & Pomodoro';
    }
  }, [isRunning, remainingSeconds, mode]);

  const togglePlayPause = useCallback(() => {
    if (isRunning) {
      const left =
        endTimeRef.current !== null
          ? Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000))
          : remainingSeconds;
      setRemainingSeconds(left);
      endTimeRef.current = null;
      setIsRunning(false);
      writePersistedTimerState({
        mode,
        isRunning: false,
        hasStarted: true,
        endTimestamp: null,
        pausedRemainingSeconds: left,
        activeTaskId: activeTaskIdRef.current,
        completedFocusInCycle,
      });
    } else {
      const baseSeconds =
        remainingSeconds > 0 ? remainingSeconds : getPlannedMinutes(mode) * 60;
      const nextEndTimestamp = Date.now() + baseSeconds * 1000;
      const isFreshStart = !hasStarted;

      endTimeRef.current = nextEndTimestamp;
      completingRef.current = false;
      setHasStarted(true);
      setIsRunning(true);

      writePersistedTimerState({
        mode,
        isRunning: true,
        hasStarted: true,
        endTimestamp: nextEndTimestamp,
        pausedRemainingSeconds: baseSeconds,
        activeTaskId: activeTaskIdRef.current,
        completedFocusInCycle,
      });

      if (isFreshStart && mode === 'focus') {
        const plannedMinutes = getPlannedMinutes('focus');
        const taskLabel = activeTaskTitleRef.current;
        void (async () => {
          if (notificationService.getPermission() === 'default') {
            await notificationService.requestPermission();
          }
          await notificationService.notifyPomodoroStarted(plannedMinutes, taskLabel);
        })();
      }
    }
  }, [
    isRunning,
    hasStarted,
    remainingSeconds,
    mode,
    completedFocusInCycle,
    getPlannedMinutes,
  ]);

  const resetTimer = useCallback(async () => {
    const plannedMinutes = getPlannedMinutes(mode);
    const plannedSeconds = plannedMinutes * 60;
    const currentLeft =
      isRunning && endTimeRef.current !== null
        ? Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000))
        : remainingSeconds;
    const elapsedSeconds = Math.max(0, plannedSeconds - currentLeft);

    setIsRunning(false);
    endTimeRef.current = null;
    completingRef.current = false;
    setRemainingSeconds(plannedSeconds);
    setHasStarted(false);

    writePersistedTimerState({
      mode,
      isRunning: false,
      hasStarted: false,
      endTimestamp: null,
      pausedRemainingSeconds: plannedSeconds,
      activeTaskId: activeTaskIdRef.current,
      completedFocusInCycle,
    });

    if (hasStarted && elapsedSeconds > 0) {
      if (settingsRef.current.sound_enabled) {
        playNotificationChime();
      }
      await metricsService.recordSession({
        session_type: mode,
        planned_minutes: plannedMinutes,
        actual_seconds: elapsedSeconds,
        status: 'reset',
        task_id: mode === 'focus' ? activeTaskIdRef.current : null,
      });
      onSessionRecorded();
    }
  }, [
    mode,
    isRunning,
    remainingSeconds,
    hasStarted,
    completedFocusInCycle,
    getPlannedMinutes,
    onSessionRecorded,
  ]);

  const skipSession = useCallback(async () => {
    const plannedMinutes = getPlannedMinutes(mode);
    const plannedSeconds = plannedMinutes * 60;
    const currentLeft =
      isRunning && endTimeRef.current !== null
        ? Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000))
        : remainingSeconds;
    const elapsedSeconds = hasStarted ? Math.max(0, plannedSeconds - currentLeft) : 0;

    if (settingsRef.current.sound_enabled) {
      playNotificationChime();
    }

    await metricsService.recordSession({
      session_type: mode,
      planned_minutes: plannedMinutes,
      actual_seconds: elapsedSeconds,
      status: 'skipped',
      task_id: mode === 'focus' ? activeTaskIdRef.current : null,
    });
    onSessionRecorded();

    advanceToNextMode(false);
  }, [
    mode,
    isRunning,
    remainingSeconds,
    hasStarted,
    getPlannedMinutes,
    onSessionRecorded,
    advanceToNextMode,
  ]);

  const selectMode = useCallback(
    (nextMode: SessionType) => {
      const nextSeconds = getPlannedMinutes(nextMode) * 60;
      setIsRunning(false);
      setHasStarted(false);
      endTimeRef.current = null;
      completingRef.current = false;
      setMode(nextMode);
      setRemainingSeconds(nextSeconds);

      writePersistedTimerState({
        mode: nextMode,
        isRunning: false,
        hasStarted: false,
        endTimestamp: null,
        pausedRemainingSeconds: nextSeconds,
        activeTaskId: activeTaskIdRef.current,
        completedFocusInCycle,
      });
    },
    [getPlannedMinutes, completedFocusInCycle]
  );

  return {
    mode,
    remainingSeconds,
    totalSeconds,
    isRunning,
    hasStarted,
    nextPreview: getNextPreview(),
    togglePlayPause,
    resetTimer,
    skipSession,
    selectMode,
  };
}
