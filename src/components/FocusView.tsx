/**
 * @file src/components/FocusView.tsx
 * @description Vue principale du minuteur Pomodoro et de gestion des tâches de la session.
 *
 * Détails techniques notables :
 * - L'anneau SVG évite tout filtre `drop-shadow` (source d'artefacts de banding/pixellisation)
 *   au profit d'un halo radial multi-paliers (`hexToRgba`) et d'un double tracé translucide.
 * - À l'arrêt avant le premier démarrage (`!hasStarted && progressRatio === 0`), affiche un
 *   arc décoratif discret de 25 % ; dès le lancement, reflète la progression exacte.
 * - Le champ d'estimation de tâche est un input numérique libre borné entre `1` et `99` blocs.
 * - Toute la logique métier (ticks, notifications, persistance) vit dans `App` / `usePomodoroTimer`.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Coffee,
  ListTodo,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  X,
} from 'lucide-react';
import { NextSessionPreview } from '../hooks/usePomodoroTimer';
import { SessionType, Task, ThemeName } from '../services/metricsService';
import { hexToRgba, THEME_PALETTES } from '../utils/themes';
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
}

const MODE_LABELS: Record<SessionType, string> = {
  focus: 'Pomodoro',
  short_break: 'Short Break',
  long_break: 'Long Break',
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
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskEstimateInput, setNewTaskEstimateInput] = useState<string>('1');
  const [isCreating, setIsCreating] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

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
  const subtitle = mode === 'focus' ? 'Focus. You got this.' : 'Take a breather.';

  const size = 296;
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const progressRatio =
    totalSeconds > 0
      ? Math.min(1, Math.max(0, (totalSeconds - remainingSeconds) / totalSeconds))
      : 0;

  // At rest before starting, show a subtle 25% arc accent matching the design aesthetic; once started, reflect exact elapsed progress
  const displayRatio = !hasStarted && progressRatio === 0 ? 0.25 : progressRatio;
  const dashOffset = circumference * (1 - displayRatio);

  const gradId = `focus-ring-${themeName.replace(/\s+/g, '')}`;

  return (
    <div className="relative flex flex-1 w-full flex-col items-center justify-between gap-6 px-4 py-6 md:px-6 md:py-9">
      {/* Mode selector pill dropdown */}
      <div className="relative z-20" ref={dropdownRef}>
        <button
          type="button"
          onClick={() => setDropdownOpen((o) => !o)}
          aria-expanded={dropdownOpen}
          className="flex items-center gap-3 rounded-full border px-5 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-violet-400"
          style={{
            backgroundColor: 'var(--ff-card)',
            borderColor: 'var(--ff-border)',
            color: 'var(--ff-text)',
          }}
        >
          <span>{MODE_LABELS[mode]}</span>
          <ChevronDown
            className={`h-4 w-4 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
            style={{ color: 'var(--ff-text-muted)' }}
          />
        </button>

        {dropdownOpen && (
          <div
            className="absolute left-1/2 mt-2 w-44 -translate-x-1/2 overflow-hidden rounded-2xl border p-1.5 shadow-2xl backdrop-blur-xl"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
            }}
          >
            {(['focus', 'short_break', 'long_break'] as SessionType[]).map((item) => {
              const active = item === mode;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    onSelectMode(item);
                    setDropdownOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-left text-sm whitespace-nowrap transition"
                  style={{
                    backgroundColor: active ? palette.accentSoft : 'transparent',
                    color: active ? palette.accentLight : 'var(--ff-text)',
                  }}
                >
                  <span>{MODE_LABELS[item]}</span>
                  {active && (
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: palette.accentLight }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Center Circular Ring & Controls */}
      <div className="flex flex-col items-center justify-center gap-7">
        <div className="relative flex items-center justify-center">
          <div
            className="pointer-events-none absolute h-[380px] w-[380px] rounded-full transition-opacity duration-500"
            style={{
              background: `radial-gradient(circle at center, ${hexToRgba(
                palette.accent,
                0.22
              )} 0%, ${hexToRgba(palette.accent, 0.12)} 28%, ${hexToRgba(
                palette.accent,
                0.045
              )} 54%, ${hexToRgba(palette.accent, 0)} 74%)`,
              opacity: isRunning ? 1 : 0.5,
            }}
          />

          <svg width={size} height={size} className="-rotate-90 transform overflow-visible">
            <defs>
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={palette.ringEnd} />
                <stop offset="50%" stopColor={palette.accentLight} />
                <stop offset="100%" stopColor={palette.ringStart} />
              </linearGradient>
            </defs>
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="var(--ff-track)"
              strokeWidth={strokeWidth}
            />
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={palette.accentLight}
              strokeOpacity="0.16"
              strokeWidth={strokeWidth + 8}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-[stroke-dashoffset] duration-300 ease-out"
            />
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-[stroke-dashoffset] duration-300 ease-out"
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
            <span
              className="font-mono-tabular text-[60px] font-bold leading-none tracking-tight"
              style={{ color: 'var(--ff-text)' }}
            >
              {minutes}:{seconds}
            </span>
            <span
              className="mt-2.5 text-sm font-medium"
              style={{ color: 'var(--ff-text-muted)' }}
            >
              {subtitle}
            </span>
            {activeTask && (
              <span
                className="mt-1.5 max-w-[205px] truncate text-xs font-medium"
                style={{ color: palette.accentLight }}
                title={`Focus sur : ${activeTask.title}`}
              >
                Focus sur : {activeTask.title}
              </span>
            )}
          </div>
        </div>

        {/* Reset / Play-Pause / Skip */}
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={onReset}
            title="Réinitialiser (R)"
            aria-label="Réinitialiser le minuteur"
            className="flex h-12 w-12 items-center justify-center rounded-full border transition hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-violet-400"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
              color: 'var(--ff-text-muted)',
            }}
          >
            <RotateCcw className="h-[18px] w-[18px]" />
          </button>

          <button
            type="button"
            onClick={onTogglePlayPause}
            title={isRunning ? 'Pause (Espace)' : 'Démarrer (Espace)'}
            aria-label={isRunning ? 'Mettre en pause' : 'Démarrer le minuteur'}
            className="flex h-16 w-16 items-center justify-center rounded-full text-white transition hover:scale-105 hover:brightness-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400"
            style={{
              background: `linear-gradient(135deg, ${palette.accentLight} 0%, ${palette.accent} 100%)`,
              boxShadow: `0 10px 30px -4px ${palette.accentGlow}`,
            }}
          >
            {isRunning ? (
              <Pause className="h-6 w-6 fill-current" />
            ) : (
              <Play className="ml-0.5 h-6 w-6 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={onSkip}
            title="Passer à la session suivante"
            aria-label="Passer la session"
            className="flex h-12 w-12 items-center justify-center rounded-full border transition hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-violet-400"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
              color: 'var(--ff-text-muted)',
            }}
          >
            <SkipForward className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>

      {/* Next session preview pill + Compact session tasks block */}
      <div className="flex w-full max-w-lg flex-col items-center gap-4">
        <div
          className="flex items-center gap-2.5 rounded-full border px-5 py-2.5 text-xs font-medium whitespace-nowrap"
          style={{
            backgroundColor: 'var(--ff-card)',
            borderColor: 'var(--ff-border)',
            color: 'var(--ff-text-muted)',
          }}
        >
          <Coffee className="h-4 w-4 shrink-0" style={{ color: palette.accentLight }} />
          <span>
            Next: <strong style={{ color: 'var(--ff-text)' }}>{nextPreview.label}</strong> (
            {nextPreview.minutes} min)
          </span>
        </div>

        {/* Tâches de la session */}
        <section
          aria-label="Tâches de la session"
          className="w-full rounded-2xl border p-4 backdrop-blur-md"
          style={{
            backgroundColor: 'var(--ff-card)',
            borderColor: 'var(--ff-border)',
          }}
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ListTodo
                className="h-4 w-4 shrink-0"
                style={{ color: palette.accentLight }}
              />
              <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--ff-text)' }}>
                Tâches de la session
              </h2>
              <HelpTooltip label="Aide sur les tâches de la session" align="left">
                <p className="font-semibold text-white">Comment gérer vos tâches ?</p>
                <ul className="mt-1.5 space-y-1 text-[11px] text-[#B8B2CC]">
                  <li>
                    <strong className="text-white">Estimations :</strong> saisissez le nombre de blocs Pomodoro prévus pour chaque tâche.
                  </li>
                  <li>
                    <strong className="text-white">Tâche active :</strong> cliquez sur une ligne pour la lier au minuteur en cours.
                  </li>
                  <li>
                    <strong className="text-emerald-400">Compléter ✓</strong> valide une tâche achevée ;{' '}
                    <strong className="text-rose-400">Abandonner ✕</strong> la met de côté pour affiner votre suivi IA.
                  </li>
                </ul>
              </HelpTooltip>
            </div>
            <span
              className="text-[11px] font-medium tabular-nums"
              style={{ color: 'var(--ff-text-muted)' }}
            >
              {pendingTasks.length} en attente
            </span>
          </div>

          {/* Mini-formulaire d'ajout */}
          <form onSubmit={(e) => void handleAddTask(e)} className="mb-3 flex items-center gap-2">
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Ajouter une tâche..."
              maxLength={80}
              className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs outline-none transition focus:border-violet-500"
              style={{
                backgroundColor: 'var(--ff-subtle-surface)',
                borderColor: 'var(--ff-border)',
                color: 'var(--ff-text)',
              }}
            />

            <div
              className="flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 transition focus-within:border-violet-500"
              style={{
                backgroundColor: 'var(--ff-subtle-surface)',
                borderColor: 'var(--ff-border)',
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
                className="w-8 bg-transparent text-center text-xs font-semibold tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                style={{ color: 'var(--ff-text)' }}
              />
              <span
                className="text-[11px] font-medium select-none"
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
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white transition hover:brightness-110 disabled:opacity-45"
              style={{ backgroundColor: palette.accent }}
            >
              <Plus className="h-4 w-4" />
            </button>
          </form>

          {/* Liste des tâches en attente */}
          <div className="space-y-2 max-h-52 overflow-y-auto pr-0.5">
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
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 transition hover:brightness-110"
                  style={{
                    backgroundColor: isSelected
                      ? palette.accentSoft
                      : 'var(--ff-subtle-surface)',
                    borderColor: isSelected ? palette.accent : 'var(--ff-border)',
                  }}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{
                        backgroundColor: isSelected
                          ? palette.accentLight
                          : 'var(--ff-text-muted)',
                        opacity: isSelected ? 1 : 0.4,
                      }}
                    />
                    <span
                      className="truncate text-xs font-medium sm:text-sm"
                      style={{ color: 'var(--ff-text)' }}
                    >
                      {task.title}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className="mr-1 text-xs font-semibold tabular-nums whitespace-nowrap"
                      style={{
                        color: isSelected
                          ? palette.accentLight
                          : 'var(--ff-text-muted)',
                      }}
                    >
                      {task.completed_pomodoros}/{task.estimated_pomodoros} 🍅
                    </span>

                    <button
                      type="button"
                      title="Compléter"
                      aria-label={`Compléter ${task.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCompleteTask(task.id);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-emerald-400 transition hover:bg-emerald-500/15"
                    >
                      <Check className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      title="Abandonner"
                      aria-label={`Abandonner ${task.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onAbandonTask(task.id);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-rose-400/75 transition hover:bg-rose-500/15 hover:text-rose-400"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}

            {pendingTasks.length === 0 && (
              <div
                className="rounded-xl border border-dashed px-3 py-3 text-center text-xs"
                style={{
                  borderColor: 'var(--ff-border)',
                  color: 'var(--ff-text-muted)',
                }}
              >
                Aucune tâche en attente. Ajoutez-en une ci-dessus pour lier vos Pomodoros.
              </div>
            )}
          </div>

          {/* Compteur discret du jour */}
          <div
            className="mt-3 flex items-center justify-between border-t pt-2.5 text-[11px] tabular-nums"
            style={{
              borderColor: 'var(--ff-border)',
              color: 'var(--ff-text-muted)',
            }}
          >
            <span>Bilan du jour</span>
            <span>
              <strong className="text-emerald-400">{todayCompleted}</strong> complétée
              {todayCompleted > 1 ? 's' : ''} ·{' '}
              <strong className="text-rose-400/85">{todayAbandoned}</strong> abandonnée
              {todayAbandoned > 1 ? 's' : ''}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};
