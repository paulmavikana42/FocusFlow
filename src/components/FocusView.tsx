/**
 * @file src/components/FocusView.tsx
 * @description Vue principale du minuteur Pomodoro et des tâches de la session.
 *
 * Design de précision inspiré des instruments horlogers et outils desktop :
 * - Sélecteur de mode segmenté 1 clic (`Pomodoro`, `Pause courte`, `Pause longue`).
 * - Cadran SVG calibré avec 60 graduations radiales et progression exacte (sans halo flou
 *   ni arc décoratif fictif au repos).
 * - Liste de tâches plate structurée par séparateurs fins (`divide-y`), sans imbrication
 *   de cartes ni émojis décoratifs.
 */
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Headphones,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { NextSessionPreview } from '../hooks/usePomodoroTimer';
import {
  AMBIENT_OPTIONS,
  AmbientPlaybackStatus,
  AmbientSoundType,
} from '../services/ambientSoundService';
import { SessionType, Task, ThemeName } from '../services/metricsService';
import { THEME_PALETTES } from '../utils/themes';
import { HelpTooltip } from './HelpTooltip';

interface FocusViewProps {
  mode: SessionType;
  remainingSeconds: number;
  totalSeconds: number;
  isRunning: boolean;
  hasStarted: boolean;
  nextPreview: NextSessionPreview;
  themeName: ThemeName;
  tasks: Task[];
  activeTaskId: string | null;
  onTogglePlayPause: () => void;
  onReset: () => void;
  onSkip: () => void;
  onSelectMode: (mode: SessionType) => void;
  onCreateTask: (title: string, estimatedPomodoros: number) => Promise<void>;
  onSelectTask: (id: string) => void;
  onCompleteTask: (id: string) => void;
  onAbandonTask: (id: string) => void;
  ambientSound: AmbientSoundType;
  ambientVolume: number;
  ambientStatus: AmbientPlaybackStatus;
  isPreviewingAmbient: boolean;
  onChangeAmbientSound: (sound: AmbientSoundType) => void;
  onChangeAmbientVolume: (volume: number) => void;
  onToggleAmbientPreview: () => void;
}

const MODE_LABELS: Record<SessionType, string> = {
  focus: 'Pomodoro',
  short_break: 'Pause courte',
  long_break: 'Pause longue',
};

const NEXT_LABEL_MAP: Record<string, string> = {
  'Short Break': 'Pause courte',
  'Long Break': 'Pause longue',
  Pomodoro: 'Pomodoro',
  Focus: 'Pomodoro',
};

function isSameLocalDay(isoString?: string | null): boolean {
  if (!isoString) return false;
  const d = new Date(isoString);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

const DIAL_TICKS = Array.from({ length: 60 }, (_, i) => i);

export const FocusView: React.FC<FocusViewProps> = ({
  mode,
  remainingSeconds,
  totalSeconds,
  isRunning,
  hasStarted,
  nextPreview,
  themeName,
  tasks,
  activeTaskId,
  onTogglePlayPause,
  onReset,
  onSkip,
  onSelectMode,
  onCreateTask,
  onSelectTask,
  onCompleteTask,
  onAbandonTask,
  ambientSound,
  ambientVolume,
  ambientStatus,
  isPreviewingAmbient,
  onChangeAmbientSound,
  onChangeAmbientVolume,
  onToggleAmbientPreview,
}) => {
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskEstimateInput, setNewTaskEstimateInput] = useState<string>('1');
  const [isCreating, setIsCreating] = useState(false);
  const [ambientOpen, setAmbientOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [ambientCoords, setAmbientCoords] = useState<{
    top: number;
    left: number;
    width: number;
    placement: 'top' | 'bottom';
    originX: number;
  } | null>(null);
  const ambientButtonRef = useRef<HTMLButtonElement | null>(null);
  const ambientPortalRef = useRef<HTMLDivElement | null>(null);
  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const handleChange = () => setIsMobileViewport(mq.matches);
    handleChange();
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const updateAmbientPosition = useCallback(() => {
    if (isMobileViewport) return;
    const btn = ambientButtonRef.current;
    if (!btn) return;

    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 8;
    const width = Math.min(284, vw - margin * 2);

    const idealLeft = rect.left + rect.width / 2 - width / 2;
    const left = Math.max(margin, Math.min(idealLeft, vw - width - margin));
    const measuredHeight = ambientPortalRef.current?.offsetHeight ?? 320;

    const spaceBelow = vh - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;

    let placement: 'top' | 'bottom' = 'bottom';
    let top = rect.bottom + gap;

    if (spaceBelow < measuredHeight && spaceAbove > spaceBelow) {
      placement = 'top';
      top = rect.top - measuredHeight - gap;
    }

    top = Math.max(margin, Math.min(top, vh - measuredHeight - margin));
    const triggerCenterX = rect.left + rect.width / 2;
    const originX = Math.max(20, Math.min(width - 20, triggerCenterX - left));

    setAmbientCoords((prev) => {
      if (
        prev &&
        Math.abs(prev.top - top) < 0.5 &&
        Math.abs(prev.left - left) < 0.5 &&
        Math.abs(prev.width - width) < 0.5 &&
        prev.placement === placement &&
        Math.abs(prev.originX - originX) < 0.5
      ) {
        return prev;
      }
      return { top, left, width, placement, originX };
    });
  }, [isMobileViewport]);

  useLayoutEffect(() => {
    if (!ambientOpen || isMobileViewport) {
      setAmbientCoords(null);
      return;
    }
    updateAmbientPosition();
  }, [ambientOpen, isMobileViewport, updateAmbientPosition]);

  useEffect(() => {
    if (!ambientOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        ambientButtonRef.current?.contains(target) ||
        ambientPortalRef.current?.contains(target)
      ) {
        return;
      }
      setAmbientOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAmbientOpen(false);
      }
    };

    const rafId = !isMobileViewport
      ? window.requestAnimationFrame(() => updateAmbientPosition())
      : null;

    let resizeObserver: ResizeObserver | null = null;
    if (
      !isMobileViewport &&
      typeof ResizeObserver !== 'undefined' &&
      ambientPortalRef.current
    ) {
      resizeObserver = new ResizeObserver(() => updateAmbientPosition());
      resizeObserver.observe(ambientPortalRef.current);
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    if (!isMobileViewport) {
      window.addEventListener('resize', updateAmbientPosition);
      window.addEventListener('scroll', updateAmbientPosition, true);
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updateAmbientPosition);
      window.removeEventListener('scroll', updateAmbientPosition, true);
    };
  }, [ambientOpen, isMobileViewport, updateAmbientPosition]);

  const activeAmbientOption = useMemo(
    () => AMBIENT_OPTIONS.find((opt) => opt.id === ambientSound) ?? AMBIENT_OPTIONS[0],
    [ambientSound]
  );
  const isFocusRunning = mode === 'focus' && isRunning;
  const isAmbientPlayingNow =
    ambientSound !== 'none' && (isFocusRunning || isPreviewingAmbient);

  const pendingTasks = useMemo(
    () => tasks.filter((t) => t.status === 'pending'),
    [tasks]
  );

  const activeTask = useMemo(
    () => pendingTasks.find((t) => t.id === activeTaskId) ?? null,
    [pendingTasks, activeTaskId]
  );

  const { todayCompleted, todayAbandoned } = useMemo(() => {
    let completed = 0;
    let abandoned = 0;
    for (const t of tasks) {
      if (t.status === 'completed' && isSameLocalDay(t.completed_at)) {
        completed += 1;
      } else if (t.status === 'abandoned' && isSameLocalDay(t.completed_at)) {
        abandoned += 1;
      }
    }
    return { todayCompleted: completed, todayAbandoned: abandoned };
  }, [tasks]);

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTaskTitle.trim();
    if (!trimmed || isCreating) return;
    const parsedEstimate = parseInt(newTaskEstimateInput, 10);
    const clampedEstimate = Number.isFinite(parsedEstimate)
      ? Math.max(1, Math.min(99, parsedEstimate))
      : 1;
    setIsCreating(true);
    try {
      await onCreateTask(trimmed, clampedEstimate);
      setNewTaskTitle('');
      setNewTaskEstimateInput('1');
    } finally {
      setIsCreating(false);
    }
  };

  const minutes = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
  const seconds = String(remainingSeconds % 60).padStart(2, '0');

  const statusLine = isRunning
    ? mode === 'focus'
      ? 'Concentration en cours'
      : 'Pause en cours'
    : hasStarted
    ? 'En pause'
    : mode === 'focus'
    ? 'Prêt pour une session'
    : 'Prêt pour une pause';

  const nextLabel = NEXT_LABEL_MAP[nextPreview.label] ?? nextPreview.label;

  const size = 292;
  const center = size / 2;
  const strokeWidth = 5;
  const radius = (size - strokeWidth) / 2 - 4;
  const circumference = 2 * Math.PI * radius;

  const progressRatio =
    totalSeconds > 0
      ? Math.min(1, Math.max(0, (totalSeconds - remainingSeconds) / totalSeconds))
      : 0;

  const dashOffset = circumference * (1 - progressRatio);

  return (
    <div className="relative flex flex-1 w-full flex-col items-center justify-between gap-6 px-4 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:gap-7 sm:py-6 md:px-8 md:py-9">
      {/* Segmented mode selector */}
      <div
        role="tablist"
        aria-label="Mode du minuteur"
        className="ff-section-enter inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border p-1"
        style={{
          backgroundColor: 'var(--ff-input)',
          borderColor: 'var(--ff-border)',
        }}
      >
        {(['focus', 'short_break', 'long_break'] as SessionType[]).map((item) => {
          const active = item === mode;
          return (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectMode(item)}
              className="ff-press rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 sm:px-3.5"
              style={
                active
                  ? {
                      backgroundColor: 'var(--ff-elevated)',
                      color: 'var(--ff-text)',
                      boxShadow: 'var(--ff-shadow-segment)',
                    }
                  : {
                      color: 'var(--ff-text-muted)',
                    }
              }
            >
              {MODE_LABELS[item]}
            </button>
          );
        })}
      </div>

      {/* Center calibrated chronograph dial & controls */}
      <div className="ff-section-enter ff-d1 flex flex-col items-center justify-center gap-6 sm:gap-7">
        <div className="relative flex aspect-square w-[min(292px,76vw)] items-center justify-center sm:w-[292px]">
          <svg
            viewBox={`0 0 ${size} ${size}`}
            className="h-full w-full overflow-visible"
            aria-hidden="true"
          >
            {/* Outer subtle bezel ring */}
            <circle
              cx={center}
              cy={center}
              r={radius + 6}
              fill="none"
              stroke="var(--ff-border-subtle)"
              strokeWidth={1}
            />

            {/* Main track */}
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke="var(--ff-track)"
              strokeWidth={strokeWidth}
            />

            {/* 60 hairline radial dial ticks */}
            {DIAL_TICKS.map((tick) => {
              const isMajor = tick % 5 === 0;
              const angleRad = ((tick * 6 - 90) * Math.PI) / 180;
              const outerR = radius - 12;
              const innerR = outerR - (isMajor ? 7 : 3.5);
              const x1 = center + innerR * Math.cos(angleRad);
              const y1 = center + innerR * Math.sin(angleRad);
              const x2 = center + outerR * Math.cos(angleRad);
              const y2 = center + outerR * Math.sin(angleRad);
              return (
                <line
                  key={tick}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={isMajor ? 'var(--ff-text-muted)' : 'var(--ff-border-strong)'}
                  strokeOpacity={isMajor ? 0.45 : 0.35}
                  strokeWidth={isMajor ? 1.25 : 1}
                  strokeLinecap="round"
                />
              );
            })}

            {/* Exact elapsed progress arc */}
            {progressRatio > 0 && (
              <circle
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={palette.accent}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                transform={`rotate(-90 ${center} ${center})`}
                className="transition-[stroke-dashoffset] duration-300 ease-out"
              />
            )}
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center sm:px-10">
            <span
              className="font-mono-tabular text-[clamp(44px,12.5vw,60px)] font-semibold leading-none tracking-[-0.03em]"
              style={{ color: 'var(--ff-text)' }}
            >
              {minutes}:{seconds}
            </span>
            <span
              className="mt-2 text-xs font-medium sm:mt-2.5"
              style={{ color: 'var(--ff-text-muted)' }}
            >
              {statusLine}
            </span>
            {activeTask && (
              <span
                className="mt-2 max-w-[74%] truncate text-xs font-medium"
                style={{ color: 'var(--ff-accent-light)' }}
                title={`Tâche active : ${activeTask.title}`}
              >
                {activeTask.title}
              </span>
            )}
          </div>
        </div>

        {/* Transport controls: Reset / Play-Pause / Skip */}
        <div className="flex flex-col items-center gap-4">
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={onReset}
              title="Réinitialiser (R)"
              aria-label="Réinitialiser le minuteur"
              className="ff-press flex h-11 w-11 items-center justify-center rounded-full border hover:bg-[var(--ff-card-hover)]"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border-strong)',
                color: 'var(--ff-text-secondary)',
              }}
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onTogglePlayPause}
              title={isRunning ? 'Pause (Espace)' : 'Démarrer (Espace)'}
              aria-label={isRunning ? 'Mettre en pause' : 'Démarrer le minuteur'}
              className="ff-press flex h-14 w-14 items-center justify-center rounded-full text-white hover:brightness-105"
              style={{
                backgroundColor: palette.accent,
                boxShadow: 'var(--ff-btn-shadow)',
              }}
            >
              {isRunning ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={onSkip}
              title="Passer à la session suivante"
              aria-label="Passer la session"
              className="ff-press flex h-11 w-11 items-center justify-center rounded-full border hover:bg-[var(--ff-card-hover)]"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border-strong)',
                color: 'var(--ff-text-secondary)',
              }}
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>

          {/* Unboxed next session metadata + ambient sound trigger */}
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs tabular-nums">
            <div
              className="flex items-center gap-2"
              style={{ color: 'var(--ff-text-muted)' }}
            >
              <span>Suivant</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium" style={{ color: 'var(--ff-text-secondary)' }}>
                {nextLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span>{nextPreview.minutes} min</span>
            </div>

            <span
              aria-hidden="true"
              className="hidden sm:inline"
              style={{ color: 'var(--ff-border-strong)' }}
            >
              |
            </span>

            <div className="relative">
              <button
                ref={ambientButtonRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={ambientOpen}
                onClick={() => setAmbientOpen((prev) => !prev)}
                className="ff-press inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-[var(--ff-card-hover)]"
                style={{
                  backgroundColor: ambientOpen
                    ? 'var(--ff-card-hover)'
                    : 'var(--ff-card)',
                  borderColor: isAmbientPlayingNow
                    ? palette.accent
                    : 'var(--ff-border)',
                  color:
                    ambientSound === 'none'
                      ? 'var(--ff-text-muted)'
                      : 'var(--ff-text-secondary)',
                }}
              >
                {ambientSound === 'none' ? (
                  <VolumeX className="h-3.5 w-3.5 shrink-0" />
                ) : isAmbientPlayingNow ? (
                  <Volume2
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: palette.accent }}
                  />
                ) : (
                  <Headphones className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {ambientSound === 'none' ? 'Ambiance' : activeAmbientOption.label}
                </span>
              </button>

              {ambientOpen &&
                typeof document !== 'undefined' &&
                createPortal(
                  isMobileViewport ? (
                    <div
                      className="fixed inset-0 z-50 flex items-end justify-center"
                      role="dialog"
                      aria-modal="true"
                      aria-label="Son d'ambiance Pomodoro"
                    >
                      <div
                        className="ff-backdrop-enter fixed inset-0 bg-black/55 backdrop-blur-[2px]"
                        onClick={() => setAmbientOpen(false)}
                        aria-hidden="true"
                      />
                      <div
                        ref={ambientPortalRef}
                        className="ff-sheet-enter relative z-10 w-full max-w-md max-h-[82dvh] overflow-y-auto rounded-t-2xl border-t border-x px-4 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-left"
                        style={{
                          backgroundColor: 'var(--ff-elevated)',
                          borderColor: 'var(--ff-border-strong)',
                          boxShadow: 'var(--ff-shadow-popover)',
                        }}
                      >
                        <div
                          className="mx-auto mb-3 h-1 w-9 rounded-full"
                          style={{ backgroundColor: 'var(--ff-border-strong)' }}
                          aria-hidden="true"
                        />
                        <div className="mb-2.5 flex items-center justify-between">
                          <div>
                            <div
                              className="text-sm font-semibold tracking-tight"
                              style={{ color: 'var(--ff-text)' }}
                            >
                              Ambiance sonore infinie
                            </div>
                            <div
                              className="text-[11px]"
                              style={{ color: 'var(--ff-text-muted)' }}
                            >
                              Disponible hors-ligne après première écoute
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setAmbientOpen(false)}
                            aria-label="Fermer"
                            className="ff-press flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--ff-subtle-surface)]"
                            style={{ color: 'var(--ff-text-muted)' }}
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        <div
                          className="divide-y rounded-xl border overflow-hidden"
                          style={{
                            borderColor: 'var(--ff-border)',
                            backgroundColor: 'var(--ff-card)',
                          }}
                        >
                          {AMBIENT_OPTIONS.map((opt) => {
                            const selected = opt.id === ambientSound;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={selected}
                                onClick={() => onChangeAmbientSound(opt.id)}
                                className="ff-press flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-[var(--ff-card-hover)]"
                                style={{
                                  borderColor: 'var(--ff-border-subtle)',
                                  backgroundColor: selected
                                    ? 'var(--ff-accent-soft)'
                                    : 'transparent',
                                }}
                              >
                                <div className="min-w-0">
                                  <div
                                    className="text-xs font-medium"
                                    style={{
                                      color: selected
                                        ? 'var(--ff-text)'
                                        : 'var(--ff-text-secondary)',
                                    }}
                                  >
                                    {opt.label}
                                  </div>
                                  <div
                                    className="text-[11px]"
                                    style={{ color: 'var(--ff-text-muted)' }}
                                  >
                                    {opt.description}
                                  </div>
                                </div>
                                {selected && (
                                  <Check
                                    className="h-4 w-4 shrink-0"
                                    style={{ color: palette.accent }}
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        <div
                          className="mt-3 pt-3 border-t"
                          style={{ borderColor: 'var(--ff-border)' }}
                        >
                          <div className="mb-1.5 flex items-center justify-between">
                            <label
                              htmlFor="ff-ambient-volume-mobile"
                              className="text-xs font-medium"
                              style={{ color: 'var(--ff-text-secondary)' }}
                            >
                              Volume
                            </label>
                            <span
                              className="font-kbd text-[11px]"
                              style={{ color: 'var(--ff-text-muted)' }}
                            >
                              {Math.round(ambientVolume * 100)}%
                            </span>
                          </div>
                          <input
                            id="ff-ambient-volume-mobile"
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={Math.round(ambientVolume * 100)}
                            onChange={(e) =>
                              onChangeAmbientVolume(Number(e.target.value) / 100)
                            }
                            className="h-2 w-full cursor-pointer rounded-full"
                            style={{ accentColor: palette.accent }}
                          />

                          {ambientSound !== 'none' && (
                            <div className="mt-3 flex flex-col gap-2">
                              {ambientStatus === 'error' && (
                                <span
                                  className="text-[11px]"
                                  style={{ color: 'var(--ff-danger)' }}
                                >
                                  Impossible de charger l’audio. Vérifiez votre connexion puis réessayez.
                                </span>
                              )}
                              {isFocusRunning ? (
                                <span
                                  className="text-[11px]"
                                  style={{ color: 'var(--ff-text-muted)' }}
                                >
                                  {ambientStatus === 'loading'
                                    ? 'Chargement de l’ambiance…'
                                    : 'Actif pendant le Pomodoro'}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={onToggleAmbientPreview}
                                  className="ff-press inline-flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium hover:bg-[var(--ff-card-hover)]"
                                  style={{
                                    backgroundColor: isPreviewingAmbient
                                      ? 'var(--ff-accent-soft)'
                                      : 'var(--ff-input)',
                                    borderColor: isPreviewingAmbient
                                      ? palette.accent
                                      : 'var(--ff-border-strong)',
                                    color: isPreviewingAmbient
                                      ? 'var(--ff-text)'
                                      : 'var(--ff-text-secondary)',
                                  }}
                                >
                                  {ambientStatus === 'loading' ? (
                                    <span>Chargement…</span>
                                  ) : isPreviewingAmbient ? (
                                    <>
                                      <Pause className="h-3.5 w-3.5" />
                                      <span>Arrêter l’aperçu</span>
                                    </>
                                  ) : (
                                    <>
                                      <Play className="h-3.5 w-3.5" />
                                      <span>Écouter l’aperçu</span>
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      ref={ambientPortalRef}
                      role="menu"
                      aria-label="Son d'ambiance Pomodoro"
                      className={`fixed z-50 max-h-[calc(100dvh-24px)] overflow-y-auto rounded-xl border p-2 text-left ${
                        ambientCoords ? 'ff-popover-enter' : ''
                      }`}
                      style={{
                        top: ambientCoords ? `${ambientCoords.top}px` : '-9999px',
                        left: ambientCoords ? `${ambientCoords.left}px` : '-9999px',
                        width: ambientCoords ? `${ambientCoords.width}px` : '284px',
                        visibility: ambientCoords ? 'visible' : 'hidden',
                        transformOrigin: ambientCoords
                          ? `${ambientCoords.originX}px ${
                              ambientCoords.placement === 'top' ? 'bottom' : 'top'
                            }`
                          : 'center top',
                        backgroundColor: 'var(--ff-elevated)',
                        borderColor: 'var(--ff-border-strong)',
                        boxShadow: 'var(--ff-shadow-popover)',
                        ['--ff-pop-y' as string]:
                          ambientCoords?.placement === 'top' ? '5px' : '-5px',
                      }}
                    >
                      <div
                        className="flex items-center justify-between px-2 pb-1.5 pt-0.5"
                        style={{ color: 'var(--ff-text-muted)' }}
                      >
                        <span className="text-[11px] font-medium">
                          Ambiance sonore infinie
                        </span>
                        <span className="text-[10px]">Hors-ligne</span>
                      </div>

                      <div
                        className="divide-y rounded-lg border overflow-hidden"
                        style={{
                          borderColor: 'var(--ff-border)',
                          backgroundColor: 'var(--ff-card)',
                        }}
                      >
                        {AMBIENT_OPTIONS.map((opt) => {
                          const selected = opt.id === ambientSound;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={selected}
                              onClick={() => onChangeAmbientSound(opt.id)}
                              className="ff-press flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[var(--ff-card-hover)]"
                              style={{
                                borderColor: 'var(--ff-border-subtle)',
                                backgroundColor: selected
                                  ? 'var(--ff-accent-soft)'
                                  : 'transparent',
                              }}
                            >
                              <div className="min-w-0">
                                <div
                                  className="text-xs font-medium"
                                  style={{
                                    color: selected
                                      ? 'var(--ff-text)'
                                      : 'var(--ff-text-secondary)',
                                  }}
                                >
                                  {opt.label}
                                </div>
                                <div
                                  className="truncate text-[11px]"
                                  style={{ color: 'var(--ff-text-muted)' }}
                                >
                                  {opt.description}
                                </div>
                              </div>
                              {selected && (
                                <Check
                                  className="h-3.5 w-3.5 shrink-0"
                                  style={{ color: palette.accent }}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <div
                        className="mt-2.5 px-2 pt-2 border-t"
                        style={{ borderColor: 'var(--ff-border)' }}
                      >
                        <div className="mb-1.5 flex items-center justify-between">
                          <label
                            htmlFor="ff-ambient-volume"
                            className="text-[11px] font-medium"
                            style={{ color: 'var(--ff-text-secondary)' }}
                          >
                            Volume
                          </label>
                          <span
                            className="font-kbd text-[11px]"
                            style={{ color: 'var(--ff-text-muted)' }}
                          >
                            {Math.round(ambientVolume * 100)}%
                          </span>
                        </div>
                        <input
                          id="ff-ambient-volume"
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={Math.round(ambientVolume * 100)}
                          onChange={(e) =>
                            onChangeAmbientVolume(Number(e.target.value) / 100)
                          }
                          className="h-1.5 w-full cursor-pointer rounded-full"
                          style={{ accentColor: palette.accent }}
                        />

                        {ambientSound !== 'none' && (
                          <div className="mt-2.5 flex flex-col gap-1.5">
                            {ambientStatus === 'error' && (
                              <span
                                className="text-[11px]"
                                style={{ color: 'var(--ff-danger)' }}
                              >
                                Impossible de charger l’audio. Vérifiez votre connexion puis réessayez.
                              </span>
                            )}
                            {isFocusRunning ? (
                              <span
                                className="text-[11px]"
                                style={{ color: 'var(--ff-text-muted)' }}
                              >
                                {ambientStatus === 'loading'
                                  ? 'Chargement de l’ambiance…'
                                  : 'Actif pendant le Pomodoro'}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={onToggleAmbientPreview}
                                className="ff-press inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--ff-card-hover)]"
                                style={{
                                  backgroundColor: isPreviewingAmbient
                                    ? 'var(--ff-accent-soft)'
                                    : 'var(--ff-input)',
                                  borderColor: isPreviewingAmbient
                                    ? palette.accent
                                    : 'var(--ff-border-strong)',
                                  color: isPreviewingAmbient
                                    ? 'var(--ff-text)'
                                    : 'var(--ff-text-secondary)',
                                }}
                              >
                                {ambientStatus === 'loading' ? (
                                  <span>Chargement…</span>
                                ) : isPreviewingAmbient ? (
                                  <>
                                    <Pause className="h-3 w-3" />
                                    <span>Arrêter l’aperçu</span>
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-3 w-3" />
                                    <span>Écouter l’aperçu</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ),
                  document.body
                )}
            </div>
          </div>
        </div>
      </div>

      {/* Session tasks flat surface with hairline row dividers */}
      <section
        aria-label="Tâches de la session"
        className="ff-section-enter ff-d2 w-full max-w-[540px] rounded-xl border p-4 sm:p-5"
        style={{
          backgroundColor: 'var(--ff-card)',
          borderColor: 'var(--ff-border)',
          boxShadow: 'var(--ff-shadow-card)',
        }}
      >
        <div className="mb-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2
              className="text-sm font-semibold tracking-tight"
              style={{ color: 'var(--ff-text)' }}
            >
              Tâches de la session
            </h2>
            <HelpTooltip label="Aide sur les tâches de la session" align="left">
              <p className="font-semibold">Gestion des tâches</p>
              <ul className="mt-1.5 space-y-1 text-[11px] opacity-85">
                <li>
                  <strong>Estimations :</strong> indiquez le nombre de blocs Pomodoro prévus.
                </li>
                <li>
                  <strong>Tâche active :</strong> cliquez sur une ligne pour l’associer au minuteur.
                </li>
                <li>
                  <strong>Actions :</strong> validez une tâche achevée ou abandonnez-la pour affiner votre suivi.
                </li>
              </ul>
            </HelpTooltip>
          </div>
          <span
            className="text-xs tabular-nums"
            style={{ color: 'var(--ff-text-muted)' }}
          >
            {pendingTasks.length} en attente
          </span>
        </div>

        {/* Add task form */}
        <form onSubmit={(e) => void handleAddTask(e)} className="mb-3 flex items-center gap-2">
          <input
            type="text"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder="Ajouter une tâche…"
            maxLength={80}
            className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm outline-none transition-colors focus:border-[var(--ff-accent)]"
            style={{
              backgroundColor: 'var(--ff-input)',
              borderColor: 'var(--ff-border-strong)',
              color: 'var(--ff-text)',
            }}
          />

          <div
            className="flex shrink-0 items-center gap-1 rounded-lg border px-2 py-2 transition-colors focus-within:border-[var(--ff-accent)] sm:px-2.5"
            style={{
              backgroundColor: 'var(--ff-input)',
              borderColor: 'var(--ff-border-strong)',
            }}
            title="Nombre de Pomodoros estimés"
          >
            <input
              type="number"
              min={1}
              max={99}
              step={1}
              inputMode="numeric"
              aria-label="Nombre de Pomodoros estimés"
              value={newTaskEstimateInput}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 2);
                setNewTaskEstimateInput(raw);
              }}
              onBlur={() => {
                const n = parseInt(newTaskEstimateInput, 10);
                if (!Number.isFinite(n) || n < 1) {
                  setNewTaskEstimateInput('1');
                } else if (n > 99) {
                  setNewTaskEstimateInput('99');
                }
              }}
              className="w-6 bg-transparent text-center text-xs font-medium tabular-nums outline-none sm:w-7 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              style={{ color: 'var(--ff-text)' }}
            />
            <span
              className="hidden text-xs select-none min-[380px]:inline"
              style={{ color: 'var(--ff-text-muted)' }}
            >
              blocs
            </span>
          </div>

          <button
            type="submit"
            disabled={!newTaskTitle.trim() || isCreating}
            title="Ajouter la tâche"
            aria-label="Ajouter la tâche"
            className="ff-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white hover:brightness-105 disabled:opacity-40"
            style={{
              backgroundColor: palette.accent,
              boxShadow: 'var(--ff-btn-shadow)',
            }}
          >
            <Plus className="h-4 w-4" />
          </button>
        </form>

        {/* Hairline-divided task rows */}
        {pendingTasks.length > 0 ? (
          <div
            className="max-h-56 divide-y overflow-y-auto -mx-2 px-2"
            style={{ borderColor: 'var(--ff-border-subtle)' }}
          >
            {pendingTasks.map((task) => {
              const isSelected = task.id === activeTaskId;
              return (
                <div
                  key={task.id}
                  onClick={() => onSelectTask(task.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectTask(task.id);
                    }
                  }}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2.5 transition-colors duration-150 hover:bg-[var(--ff-subtle-surface)]"
                  style={{
                    backgroundColor: isSelected ? 'var(--ff-accent-soft)' : 'transparent',
                    borderColor: 'var(--ff-border-subtle)',
                  }}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full transition-colors"
                      style={{
                        backgroundColor: isSelected
                          ? palette.accent
                          : 'var(--ff-border-strong)',
                      }}
                    />
                    <span
                      className="truncate text-sm font-medium"
                      style={{ color: isSelected ? 'var(--ff-text)' : 'var(--ff-text-secondary)' }}
                    >
                      {task.title}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <span
                      className="font-kbd mr-1.5 text-xs whitespace-nowrap"
                      style={{
                        color: isSelected
                          ? 'var(--ff-accent-light)'
                          : 'var(--ff-text-muted)',
                      }}
                      title="Pomodoros réalisés / estimés"
                    >
                      {task.completed_pomodoros}/{task.estimated_pomodoros}
                    </span>

                    <button
                      type="button"
                      title="Compléter"
                      aria-label={`Compléter ${task.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCompleteTask(task.id);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--ff-positive-soft)]"
                      style={{ color: 'var(--ff-positive)' }}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      title="Abandonner"
                      aria-label={`Abandonner ${task.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onAbandonTask(task.id);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--ff-danger-soft)]"
                      style={{ color: 'var(--ff-text-muted)' }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            className="py-5 text-center text-xs"
            style={{ color: 'var(--ff-text-muted)' }}
          >
            Aucune tâche en attente. Ajoutez-en une pour lier vos sessions.
          </div>
        )}

        {/* Quiet unboxed summary footer */}
        <div
          className="mt-3 flex items-center justify-between border-t pt-3 text-xs tabular-nums"
          style={{
            borderColor: 'var(--ff-border)',
            color: 'var(--ff-text-muted)',
          }}
        >
          <span>Bilan du jour</span>
          <span>
            <span className="font-medium" style={{ color: 'var(--ff-positive)' }}>
              {todayCompleted}
            </span>{' '}
            complétée{todayCompleted > 1 ? 's' : ''}
            <span aria-hidden="true" className="mx-1.5">
              ·
            </span>
            <span className="font-medium" style={{ color: 'var(--ff-text-secondary)' }}>
              {todayAbandoned}
            </span>{' '}
            abandonnée{todayAbandoned > 1 ? 's' : ''}
          </span>
        </div>
      </section>
    </div>
  );
};
