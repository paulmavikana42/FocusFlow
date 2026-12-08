import { useCallback, useEffect, useRef, useState } from 'react';
import {
  metricsService,
  SessionType,
  UserSettings,
} from '../services/metricsService';
import { playNotificationChime } from '../utils/sound';

export interface NextSessionPreview {
  type: SessionType;
  label: string;
  minutes: number;
}

export function usePomodoroTimer(
  settings: UserSettings,
  activeTaskId: string | null,
  onSessionRecorded: () => void
) {
  const [mode, setMode] = useState<SessionType>('focus');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    settings.focus_minutes * 60
  );
  const [isRunning, setIsRunning] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [completedFocusInCycle, setCompletedFocusInCycle] = useState(0);

  const endTimeRef = useRef<number | null>(null);
  const completingRef = useRef(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const activeTaskIdRef = useRef<string | null>(activeTaskId);
  activeTaskIdRef.current = activeTaskId;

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
    if (!isRunning && !hasStarted) {
      setRemainingSeconds(getPlannedMinutes(mode, settings) * 60);
    }
  }, [settings, mode, isRunning, hasStarted, getPlannedMinutes]);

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
    (wasCompletedFocus: boolean) => {
      if (mode === 'focus') {
        const nextCount = wasCompletedFocus
          ? completedFocusInCycle + 1
          : completedFocusInCycle;
        const shouldLongBreak = wasCompletedFocus && nextCount % 4 === 0;
        const nextMode: SessionType = shouldLongBreak ? 'long_break' : 'short_break';
        if (wasCompletedFocus) {
          setCompletedFocusInCycle(nextCount);
        }
        setMode(nextMode);
        setRemainingSeconds(getPlannedMinutes(nextMode) * 60);
      } else {
        setMode('focus');
        setRemainingSeconds(getPlannedMinutes('focus') * 60);
      }
      setIsRunning(false);
      setHasStarted(false);
      endTimeRef.current = null;
      completingRef.current = false;
    },
    [mode, completedFocusInCycle, getPlannedMinutes]
  );

  const completeNaturally = useCallback(async () => {
    if (completingRef.current) return;
    completingRef.current = true;
    setIsRunning(false);
    endTimeRef.current = null;

    if (settingsRef.current.sound_enabled) {
      playNotificationChime();
    }

    const plannedMinutes = getPlannedMinutes(mode);
    const linkedTaskId = mode === 'focus' ? activeTaskIdRef.current : null;
    await metricsService.recordSession({
      session_type: mode,
      planned_minutes: plannedMinutes,
      actual_seconds: plannedMinutes * 60,
      status: 'completed',
      task_id: linkedTaskId,
    });

    if (linkedTaskId) {
      await metricsService.incrementTaskPomodoro(linkedTaskId);
    }

    onSessionRecorded();
    advanceToNextMode(mode === 'focus');
  }, [mode, getPlannedMinutes, onSessionRecorded, advanceToNextMode]);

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
      if (!document.hidden) tick();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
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
      if (endTimeRef.current !== null) {
        const left = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
        setRemainingSeconds(left);
      }
      endTimeRef.current = null;
      setIsRunning(false);
    } else {
      const baseSeconds =
        remainingSeconds > 0 ? remainingSeconds : getPlannedMinutes(mode) * 60;
      endTimeRef.current = Date.now() + baseSeconds * 1000;
      completingRef.current = false;
      setHasStarted(true);
      setIsRunning(true);
    }
  }, [isRunning, remainingSeconds, mode, getPlannedMinutes]);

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
    setHasStarted(false);
  }, [mode, isRunning, remainingSeconds, hasStarted, getPlannedMinutes, onSessionRecorded]);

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
      setIsRunning(false);
      setHasStarted(false);
      endTimeRef.current = null;
      completingRef.current = false;
      setMode(nextMode);
      setRemainingSeconds(getPlannedMinutes(nextMode) * 60);
    },
    [getPlannedMinutes]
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
