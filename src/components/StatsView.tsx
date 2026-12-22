/**
 * @file src/components/StatsView.tsx
 * @description Tableau de bord analytique regroupant deux sous-vues :
 * 1. **Mes statistiques** (`Jour`, `Semaine`, `Mois`, `Année`) : 4 KPI, graphique en barres
 *    interactif (scrubbing tactile/souris), anneau de répartition Focus/Pause et barre d'objectif.
 * 2. **Historique** (`7 jours`, `30 jours`, `12 mois`, `Tout`) : deltas comparatifs réels
 *    face à la période précédente équivalente, courbe lissée Catmull-Rom/Bézier adaptative
 *    mesurée par `ResizeObserver`, top 3 jours, historique des tâches filtrable, bannière
 *    dynamique et module **Analyse & Coach IA** (`AICoachCard`).
 *
 * Lit immédiatement les caches synchrones de `metricsService` (zéro spinner) et se réactualise
 * dès que `refreshTrigger` est incrémenté par `App.tsx`.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  Lightbulb,
  Loader2,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  AIInsights,
  HistoryOverview,
  HistoryPeriod,
  metricsService,
  StatsOverview,
  StatsPeriod,
  Task,
  ThemeName,
} from '../services/metricsService';
import { THEME_PALETTES } from '../utils/themes';
import { HelpTooltip } from './HelpTooltip';

interface StatsViewProps {
  themeName: ThemeName;
  refreshTrigger: number;
}

type StatsSubView = 'overview' | 'history';

function formatDurationShort(totalSeconds: number): string {
  const totalMinutes = Math.round(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}`;
}

function formatDurationWithUnit(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins}m`;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

export const StatsView: React.FC<StatsViewProps> = ({
  themeName,
  refreshTrigger,
}) => {
  const [subView, setSubView] = useState<StatsSubView>('overview');
  const [statsPeriod, setStatsPeriod] = useState<StatsPeriod>('day');
  const [historyPeriod, setHistoryPeriod] = useState<HistoryPeriod>('30d');

  const [overview, setOverview] = useState<StatsOverview>(() =>
    metricsService.getCachedStatsOverview('day')
  );
  const [history, setHistory] = useState<HistoryOverview>(() =>
    metricsService.getCachedHistoryOverview('30d')
  );
  const [taskHistory, setTaskHistory] = useState<Task[]>(() =>
    metricsService.getCachedTaskHistory('30d')
  );
  const [taskFilter, setTaskFilter] = useState<'all' | 'completed' | 'abandoned'>('all');
  const [activeBarIdx, setActiveBarIdx] = useState<number | null>(null);
  const [activeCurveIdx, setActiveCurveIdx] = useState<number | null>(null);
  const prevStatsPeriodRef = useRef<StatsPeriod>(statsPeriod);
  const prevHistoryPeriodRef = useRef<HistoryPeriod>(historyPeriod);

  const [aiInsights, setAiInsights] = useState<AIInsights | null>(() =>
    metricsService.getCachedAIInsights()
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;

  const handleAnalyzeHabits = async () => {
    if (aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const result = await metricsService.generateAIInsights();
      setAiInsights(result);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : "Impossible de générer l'analyse pour le moment."
      );
    } finally {
      setAiLoading(false);
    }
  };

  useEffect(() => {
    setOverview(metricsService.getCachedStatsOverview(statsPeriod));
    if (prevStatsPeriodRef.current !== statsPeriod) {
      prevStatsPeriodRef.current = statsPeriod;
      setActiveBarIdx(null);
    }
  }, [statsPeriod, refreshTrigger]);

  useEffect(() => {
    setHistory(metricsService.getCachedHistoryOverview(historyPeriod));
    setTaskHistory(metricsService.getCachedTaskHistory(historyPeriod));
    if (prevHistoryPeriodRef.current !== historyPeriod) {
      prevHistoryPeriodRef.current = historyPeriod;
      setActiveCurveIdx(null);
    }
  }, [historyPeriod, refreshTrigger]);

  const maxBarMinutes = useMemo(() => {
    if (!overview) return 90;
    const maxVal = Math.max(...overview.progressionBars.map((b) => b.minutes), 0);
    return Math.max(90, Math.ceil(maxVal / 30) * 30);
  }, [overview]);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-5 sm:px-6 md:gap-6 md:py-8 lg:px-10">
      {/* Header + SubView Toggle + Period Filters */}
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          <h1
            className="text-xl font-bold tracking-tight md:text-2xl"
            style={{ color: 'var(--ff-text)' }}
          >
            {subView === 'overview' ? 'Mes statistiques' : 'Historique'}
          </h1>

          {/* Dual view switcher */}
          <div
            className="grid w-full grid-cols-2 items-center rounded-full border p-1 sm:flex sm:w-auto"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
            }}
          >
            <button
              type="button"
              onClick={() => setSubView('overview')}
              className="rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition"
              style={
                subView === 'overview'
                  ? { backgroundColor: palette.accent, color: '#FFFFFF' }
                  : { color: 'var(--ff-text-muted)' }
              }
            >
              Mes statistiques
            </button>
            <button
              type="button"
              onClick={() => setSubView('history')}
              className="rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition"
              style={
                subView === 'history'
                  ? { backgroundColor: palette.accent, color: '#FFFFFF' }
                  : { color: 'var(--ff-text-muted)' }
              }
            >
              Historique
            </button>
          </div>
        </div>

        {/* Temporal filters (trading-style full-width segmented strip on mobile) */}
        {subView === 'overview' ? (
          <div
            className="grid w-full grid-cols-4 items-center rounded-full border p-1 md:flex md:w-auto"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
            }}
          >
            {(
              [
                { id: 'day', label: 'Jour' },
                { id: 'week', label: 'Semaine' },
                { id: 'month', label: 'Mois' },
                { id: 'year', label: 'Année' },
              ] as Array<{ id: StatsPeriod; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatsPeriod(f.id)}
                className="rounded-full px-2 py-1.5 text-center text-xs font-medium whitespace-nowrap shrink-0 transition md:px-4"
                style={
                  statsPeriod === f.id
                    ? { backgroundColor: palette.accent, color: '#FFFFFF' }
                    : { color: 'var(--ff-text-muted)' }
                }
              >
                {f.label}
              </button>
            ))}
          </div>
        ) : (
          <div
            className="grid w-full grid-cols-4 items-center rounded-full border p-1 md:flex md:w-auto"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
            }}
          >
            {(
              [
                { id: '7d', label: '7 jours' },
                { id: '30d', label: '30 jours' },
                { id: '12m', label: '12 mois' },
                { id: 'all', label: 'Tout' },
              ] as Array<{ id: HistoryPeriod; label: string }>
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setHistoryPeriod(f.id)}
                className="rounded-full px-2 py-1.5 text-center text-xs font-medium whitespace-nowrap shrink-0 transition md:px-4"
                style={
                  historyPeriod === f.id
                    ? { backgroundColor: palette.accent, color: '#FFFFFF' }
                    : { color: 'var(--ff-text-muted)' }
                }
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* VIEW 1: MES STATISTIQUES */}
      {subView === 'overview' && overview && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
            <div
              className="rounded-2xl border p-4 md:p-5"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
              }}
            >
              <div
                className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-full md:mb-3 md:h-9 md:w-9"
                style={{ backgroundColor: palette.accentSoft }}
              >
                <Check className="h-4 w-4" style={{ color: palette.accentLight }} />
              </div>
              <div
                className="text-xl font-bold tabular-nums md:text-2xl"
                style={{ color: 'var(--ff-text)' }}
              >
                {overview.completedSessions}
              </div>
              <div className="mt-1 text-xs" style={{ color: 'var(--ff-text-muted)' }}>
                Sessions réalisées
              </div>
            </div>

            <div
              className="rounded-2xl border p-4 md:p-5"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
              }}
            >
              <div
                className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-full md:mb-3 md:h-9 md:w-9"
                style={{ backgroundColor: palette.accentSoft }}
              >
                <Clock className="h-4 w-4" style={{ color: palette.accentLight }} />
              </div>
              <div
                className="text-xl font-bold tabular-nums md:text-2xl"
                style={{ color: 'var(--ff-text)' }}
              >
                {formatDurationShort(overview.focusedSeconds)}
              </div>
              <div className="mt-1 text-xs" style={{ color: 'var(--ff-text-muted)' }}>
                Temps concentré
              </div>
            </div>

            <div
              className="rounded-2xl border p-4 md:p-5"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
              }}
            >
              <div className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/15 md:mb-3 md:h-9 md:w-9">
                <TrendingUp className="h-4 w-4 text-emerald-400" />
              </div>
              <div
                className="text-xl font-bold tabular-nums md:text-2xl"
                style={{ color: 'var(--ff-text)' }}
              >
                {overview.successRate}%
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-xs" style={{ color: 'var(--ff-text-muted)' }}>
                <span>Taux de réussite</span>
                <HelpTooltip label="Aide sur le taux de réussite" align="left">
                  <p className="font-semibold text-white">Calcul du taux de réussite</p>
                  <p className="mt-1 text-[11px] text-[#B8B2CC]">
                    Pourcentage de sessions Focus menées jusqu’à leur terme sans être passées ni réinitialisées sur la période sélectionnée.
                  </p>
                </HelpTooltip>
              </div>
            </div>

            <div
              className="rounded-2xl border p-4 md:p-5"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
              }}
            >
              <div className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-amber-500/15 md:mb-3 md:h-9 md:w-9">
                <Flame className="h-4 w-4 text-amber-400" />
              </div>
              <div
                className="text-xl font-bold tabular-nums md:text-2xl"
                style={{ color: 'var(--ff-text)' }}
              >
                +{overview.currentStreak}
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-xs" style={{ color: 'var(--ff-text-muted)' }}>
                <span>Série actuelle</span>
                <HelpTooltip label="Aide sur la série actuelle" align="right">
                  <p className="font-semibold text-white">Calcul de la série actuelle</p>
                  <p className="mt-1 text-[11px] text-[#B8B2CC]">
                    Nombre de jours consécutifs (incluant aujourd’hui ou hier) comportant au moins une session Focus complétée.
                  </p>
                </HelpTooltip>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Left Bar Chart: Mobile Trading Interactive Bar Scrubbing */}
            <InteractiveBarChartCard
              title={
                statsPeriod === 'day'
                  ? "Progression aujourd'hui"
                  : statsPeriod === 'week'
                  ? 'Progression cette semaine'
                  : statsPeriod === 'month'
                  ? 'Progression sur 30 jours'
                  : 'Progression annuelle'
              }
              bars={overview.progressionBars}
              maxBarMinutes={maxBarMinutes}
              activeBarIdx={activeBarIdx}
              onActiveBarIdx={setActiveBarIdx}
              palette={palette}
            />

            {/* Right Donut Chart: Répartition */}
            <div
              className="flex flex-col justify-between rounded-2xl border p-4 sm:p-5 md:p-6"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
              }}
            >
              <h2 className="text-sm font-semibold" style={{ color: 'var(--ff-text)' }}>
                Répartition
              </h2>

              <div className="my-3 flex items-center justify-around gap-4 sm:justify-center sm:gap-6 md:my-4">
                <DonutChart
                  focusPercentage={overview.focusPercentage}
                  palette={palette}
                />

                <div className="space-y-3 text-sm">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: palette.accentLight }}
                    />
                    <span style={{ color: 'var(--ff-text-muted)' }}>Focus</span>
                    <span
                      className="ml-2 font-semibold tabular-nums"
                      style={{ color: 'var(--ff-text)' }}
                    >
                      {overview.focusPercentage}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#736D8B]" />
                    <span style={{ color: 'var(--ff-text-muted)' }}>Pause</span>
                    <span
                      className="ml-2 font-semibold tabular-nums"
                      style={{ color: 'var(--ff-text)' }}
                    >
                      {overview.breakPercentage}%
                    </span>
                  </div>
                </div>
              </div>

              <div className="text-center text-[11px]" style={{ color: 'var(--ff-text-muted)' }}>
                Ratio temps de concentration vs pauses
              </div>
            </div>
          </div>

          {/* Bottom Bar: Objectif du jour */}
          <div
            className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border px-4 py-4 sm:px-6"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
            }}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15">
                <Trophy className="h-4 w-4 text-amber-400" />
              </div>
              <span className="text-sm font-medium" style={{ color: 'var(--ff-text)' }}>
                Objectif du jour
              </span>
            </div>

            <div className="flex flex-1 items-center justify-end gap-4 sm:max-w-md">
              <span
                className="whitespace-nowrap text-sm font-semibold tabular-nums"
                style={{ color: 'var(--ff-text)' }}
              >
                {overview.todayCompletedSessions} / {overview.dailyGoalSessions} sessions
              </span>
              <div
                className="h-2.5 flex-1 overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--ff-track)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (overview.todayCompletedSessions /
                          Math.max(1, overview.dailyGoalSessions)) *
                          100
                      )
                    )}%`,
                    background: `linear-gradient(90deg, ${palette.accent} 0%, ${palette.accentLight} 100%)`,
                    boxShadow: `0 0 10px ${palette.accentGlow}`,
                  }}
                />
              </div>
            </div>
          </div>
        </>
      )}

      {/* VIEW 2: HISTORIQUE */}
      {subView === 'history' && history && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            <div
              className="flex items-start justify-between rounded-2xl border p-4 md:p-5"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
              }}
            >
              <div>
                <div className="text-xs" style={{ color: 'var(--ff-text-muted)' }}>
                  Sessions totales
                </div>
                <div
                  className="mt-1.5 text-2xl font-bold tabular-nums md:mt-2 md:text-3xl"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {history.totalSessions}
                </div>
                <DeltaBadge
                  delta={history.sessionsDeltaPercent}
                  hasPreviousData={history.hasPreviousData}
                />
              </div>
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: palette.accentSoft }}
              >
                <BarChart3 className="h-5 w-5" style={{ color: palette.accentLight }} />
              </div>
            </div>

            <div
              className="flex items-start justify-between rounded-2xl border p-4 md:p-5"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
              }}
            >
              <div>
                <div className="text-xs" style={{ color: 'var(--ff-text-muted)' }}>
                  Temps concentré
                </div>
                <div
                  className="mt-1.5 text-2xl font-bold tabular-nums md:mt-2 md:text-3xl"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {formatDurationWithUnit(Math.round(history.totalFocusedSeconds / 60))}
                </div>
                <DeltaBadge
                  delta={history.focusedDeltaPercent}
                  hasPreviousData={history.hasPreviousData}
                />
              </div>
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: palette.accentSoft }}
              >
                <Clock className="h-5 w-5" style={{ color: palette.accentLight }} />
              </div>
            </div>

            <div
              className="flex items-start justify-between rounded-2xl border p-4 md:p-5"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
              }}
            >
              <div>
                <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--ff-text-muted)' }}>
                  <span>Taux de réussite</span>
                  <HelpTooltip label="Aide sur le taux de réussite" align="left">
                    <p className="font-semibold text-white">Calcul du taux de réussite</p>
                    <p className="mt-1 text-[11px] text-[#B8B2CC]">
                      Part des sessions Focus complétées jusqu’au bout par rapport à l’ensemble des sessions lancées sur la période.
                    </p>
                  </HelpTooltip>
                </div>
                <div
                  className="mt-1.5 text-2xl font-bold tabular-nums md:mt-2 md:text-3xl"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {history.successRate}%
                </div>
                <DeltaBadge
                  delta={history.successRateDeltaPercent}
                  hasPreviousData={history.hasPreviousData}
                  unit=" pts"
                />
              </div>
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: palette.accentSoft }}
              >
                <Target className="h-5 w-5" style={{ color: palette.accentLight }} />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div
              className="rounded-2xl border p-4 sm:p-5 md:col-span-2 md:p-6"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
              }}
            >
              <SmoothHistoryChart
                points={history.chartPoints}
                activeIdx={activeCurveIdx}
                onActiveIdx={setActiveCurveIdx}
                palette={palette}
              />
            </div>

            <div
              className="flex flex-col justify-between rounded-2xl border p-4 sm:p-5 md:p-6"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
              }}
            >
              <div>
                <h2 className="mb-4 text-sm font-semibold md:mb-5" style={{ color: 'var(--ff-text)' }}>
                  Top jours
                </h2>
                <div className="space-y-3">
                  {history.topDays.map((day, idx) => (
                    <div
                      key={`${day.dateLabel}-${idx}`}
                      className="flex items-center justify-between rounded-xl border px-3.5 py-2.5"
                      style={{
                        backgroundColor: 'var(--ff-subtle-surface)',
                        borderColor: 'var(--ff-border)',
                      }}
                    >
                      <span className="text-sm" style={{ color: 'var(--ff-text-muted)' }}>
                        {day.dateLabel}
                      </span>
                      <span
                        className="text-sm font-semibold tabular-nums"
                        style={{ color: 'var(--ff-text)' }}
                      >
                        {formatDurationWithUnit(day.minutes)}
                      </span>
                    </div>
                  ))}
                  {history.topDays.length === 0 && (
                    <p className="text-sm" style={{ color: 'var(--ff-text-muted)' }}>
                      Aucune session enregistrée sur cette période.
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-4 text-[11px]" style={{ color: 'var(--ff-text-muted)' }}>
                Classement basé sur votre temps de concentration cumulé
              </div>
            </div>
          </div>

          <TaskHistoryCard
            tasks={taskHistory}
            filter={taskFilter}
            onFilterChange={setTaskFilter}
            palette={palette}
          />

          <HistoryBanner
            history={history}
            period={historyPeriod}
            palette={palette}
            onClick={() => setSubView('overview')}
          />

          <AICoachCard
            insights={aiInsights}
            isLoading={aiLoading}
            error={aiError}
            palette={palette}
            onAnalyze={() => void handleAnalyzeHabits()}
          />
        </>
      )}
    </div>
  );
};

/* ---------- Interactive Trading-Grade Bar Chart ---------- */

const InteractiveBarChartCard: React.FC<{
  title: string;
  bars: StatsOverview['progressionBars'];
  maxBarMinutes: number;
  activeBarIdx: number | null;
  onActiveBarIdx: (idx: number | null) => void;
  palette: (typeof THEME_PALETTES)[ThemeName];
}> = ({ title, bars, maxBarMinutes, activeBarIdx, onActiveBarIdx, palette }) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const peakIdx = useMemo(
    () =>
      bars.reduce((best, cur, idx) => (cur.minutes > bars[best].minutes ? idx : best), 0),
    [bars]
  );

  const displayIdx =
    activeBarIdx !== null ? activeBarIdx : bars.length > 0 ? peakIdx : null;
  const displayBar = displayIdx !== null ? bars[displayIdx] : null;

  const updateFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el || bars.length === 0) return;
    const rect = el.getBoundingClientRect();
    const relX = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const idx = Math.min(
      bars.length - 1,
      Math.max(0, Math.floor((relX / Math.max(1, rect.width)) * bars.length))
    );
    onActiveBarIdx(idx);
  };

  return (
    <div
      className="flex flex-col justify-between rounded-2xl border p-4 sm:p-5 md:col-span-2 md:p-6"
      style={{
        backgroundColor: 'var(--ff-card)',
        borderColor: 'var(--ff-border)',
      }}
    >
      {/* Trading-style Header + Live Scrub Readout */}
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold" style={{ color: 'var(--ff-text)' }}>
            {title}
          </h2>
          <p className="mt-0.5 text-[11px] md:hidden" style={{ color: 'var(--ff-text-muted)' }}>
            Glissez sur les barres pour inspecter
          </p>
        </div>

        {displayBar && (
          <div className="flex items-baseline gap-2 tabular-nums">
            <span
              className="text-base font-bold md:text-sm"
              style={{ color: activeBarIdx !== null ? palette.accentLight : 'var(--ff-text)' }}
            >
              {formatDurationWithUnit(displayBar.minutes)}
            </span>
            <span className="text-xs" style={{ color: 'var(--ff-text-muted)' }}>
              {displayBar.label}
              {activeBarIdx === null && displayBar.minutes > 0 ? ' · Pic' : ''}
            </span>
          </div>
        )}
      </div>

      <div className="flex items-end gap-2 sm:gap-3 pt-1">
        {/* Desktop Y-axis (hidden on mobile so bars get edge-to-edge space like trading apps) */}
        <div
          className="hidden sm:flex h-44 flex-col justify-between pb-6 text-[11px] tabular-nums"
          style={{ color: 'var(--ff-text-muted)' }}
        >
          <span>{(maxBarMinutes / 60).toFixed(1).replace('.0', '')}h</span>
          <span>{((maxBarMinutes * 2) / 3 / 60).toFixed(1).replace('.0', '')}h</span>
          <span>{(maxBarMinutes / 3 / 60).toFixed(1).replace('.0', '')}h</span>
          <span>0h</span>
        </div>

        {/* Interactive Scrubbing Plot Area */}
        <div className="relative flex flex-1 flex-col">
          {/* Reference gridlines + inline mobile max watermark */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex h-44 sm:h-40 flex-col justify-between">
            {[0, 1, 2, 3].map((line) => (
              <div
                key={line}
                className="relative w-full border-b border-dashed"
                style={{ borderColor: 'rgba(152, 146, 171, 0.14)' }}
              >
                {line === 0 && (
                  <span
                    className="sm:hidden absolute right-0 -top-4 text-[10px] tabular-nums"
                    style={{ color: 'var(--ff-text-muted)' }}
                  >
                    {(maxBarMinutes / 60).toFixed(1).replace('.0', '')}h
                  </span>
                )}
              </div>
            ))}
          </div>

          <div
            ref={trackRef}
            onPointerDown={(e) => {
              setIsScrubbing(true);
              e.currentTarget.setPointerCapture(e.pointerId);
              updateFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse' || isScrubbing) {
                updateFromClientX(e.clientX);
              }
            }}
            onPointerUp={() => setIsScrubbing(false)}
            onPointerCancel={() => setIsScrubbing(false)}
            onPointerLeave={() => {
              setIsScrubbing(false);
              onActiveBarIdx(null);
            }}
            className="relative z-10 flex h-44 sm:h-40 items-end justify-between gap-1.5 sm:gap-2 px-0.5 sm:px-1 touch-none select-none cursor-crosshair"
          >
            {bars.map((bar, idx) => {
              const pct = Math.min(100, (bar.minutes / maxBarMinutes) * 100);
              const isSelected = activeBarIdx === idx;
              const isDimmed = activeBarIdx !== null && !isSelected;

              return (
                <div
                  key={bar.label}
                  className="relative flex h-full flex-1 flex-col items-center justify-end"
                >
                  {/* Subtle crosshair column guide while scrubbing/hovering */}
                  {isSelected && (
                    <div
                      className="pointer-events-none absolute inset-y-0 w-[1px]"
                      style={{ backgroundColor: palette.accentLight, opacity: 0.4 }}
                    />
                  )}
                  <div
                    className="relative z-10 w-full max-w-[20px] rounded-t-md transition-all duration-150"
                    style={{
                      height: bar.minutes > 0 ? `${Math.max(8, pct)}%` : '3px',
                      background:
                        bar.minutes > 0
                          ? `linear-gradient(180deg, ${palette.accentLight} 0%, ${palette.accentDark} 100%)`
                          : 'var(--ff-track)',
                      opacity: isDimmed ? 0.35 : 1,
                      boxShadow: isSelected ? `0 0 16px ${palette.accentGlow}` : 'none',
                    }}
                  />
                </div>
              );
            })}
          </div>

          {/* Sparse X-axis labels so mobile never overlaps */}
          <div
            className="mt-2.5 flex justify-between px-0.5 text-[10px] sm:text-[11px] tabular-nums"
            style={{ color: 'var(--ff-text-muted)' }}
          >
            {bars.map((bar, idx) => {
              const step = bars.length > 10 ? 4 : bars.length > 7 ? 2 : 1;
              const showLabel = idx % step === 0 || idx === bars.length - 1;
              return (
                <span key={bar.label} className="flex-1 text-center whitespace-nowrap">
                  {showLabel ? bar.label : ''}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------- Delta Badge & Dynamic Banner ---------- */

const DeltaBadge: React.FC<{
  delta: number;
  hasPreviousData: boolean;
  unit?: string;
}> = ({ delta, hasPreviousData, unit = '%' }) => {
  if (!hasPreviousData) {
    return (
      <div
        className="mt-2 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium"
        style={{
          backgroundColor: 'var(--ff-subtle-surface)',
          color: 'var(--ff-text-muted)',
        }}
      >
        <span>Première période</span>
      </div>
    );
  }

  const isPositive = delta > 0;
  const isNegative = delta < 0;
  const arrow = isPositive ? '↑' : isNegative ? '↓' : '→';
  const sign = isPositive ? '+' : '';
  const colorClass = isPositive
    ? 'bg-emerald-500/10 text-emerald-400'
    : isNegative
    ? 'bg-amber-500/10 text-amber-400'
    : 'bg-slate-500/10 text-[#9892AB]';

  return (
    <div
      className={`mt-2 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${colorClass}`}
    >
      <span>{arrow}</span>
      <span>
        {sign}
        {delta}
        {unit}
      </span>
    </div>
  );
};

const HistoryBanner: React.FC<{
  history: HistoryOverview;
  period: HistoryPeriod;
  palette: (typeof THEME_PALETTES)[ThemeName];
  onClick: () => void;
}> = ({ history, period, palette, onClick }) => {
  const comparisonLabel =
    period === '7d'
      ? 'par rapport aux 7 jours précédents'
      : period === '30d'
      ? 'par rapport aux 30 jours précédents'
      : period === '12m'
      ? 'par rapport aux 12 mois précédents'
      : 'entre la 2e et la 1re moitié de votre historique';

  const focusDelta = history.focusedDeltaPercent;
  const sessionsDelta = history.sessionsDeltaPercent;
  const sessionsDeltaFormatted = `${sessionsDelta > 0 ? '+' : ''}${sessionsDelta}% de sessions`;

  let title = '';
  let subtitle = '';
  let iconBg = palette.accentSoft;
  let iconColor = palette.accentLight;
  let IconComponent = BarChart3;

  if (history.totalSessions === 0 && history.totalFocusedSeconds === 0) {
    title = 'Prêt pour une nouvelle session ?';
    subtitle =
      'Aucune session enregistrée sur cette période. Lancez un bloc Pomodoro pour démarrer votre suivi.';
  } else if (!history.hasPreviousData) {
    title = 'Solide point de départ sur cette période !';
    subtitle = `Vous avez cumulé ${formatDurationWithUnit(
      Math.round(history.totalFocusedSeconds / 60)
    )} (${history.totalSessions} sessions). Continuez pour comparer avec la période suivante.`;
    IconComponent = TrendingUp;
  } else if (focusDelta >= 10) {
    title = 'Tu es sur une excellente lancée !';
    subtitle = `+${focusDelta}% de temps concentré (${sessionsDeltaFormatted}) ${comparisonLabel}.`;
    iconBg = 'rgba(16, 185, 129, 0.14)';
    iconColor = '#34D399';
    IconComponent = TrendingUp;
  } else if (focusDelta > 0) {
    title = 'Progression régulière !';
    subtitle = `+${focusDelta}% de temps concentré (${sessionsDeltaFormatted}) ${comparisonLabel}.`;
    IconComponent = TrendingUp;
  } else if (focusDelta === 0) {
    title = 'Rythme stable et constant';
    subtitle = `Temps concentré identique (0%, ${sessionsDeltaFormatted}) ${comparisonLabel}.`;
  } else {
    title = 'Léger ralentissement sur cette période';
    subtitle = `${focusDelta}% de temps concentré (${sessionsDeltaFormatted}) ${comparisonLabel}. Une session suffit pour relancer la dynamique !`;
    iconBg = 'rgba(245, 158, 11, 0.14)';
    iconColor = '#FBBF24';
    IconComponent = TrendingDown;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between gap-4 rounded-2xl border px-4 py-4 text-left transition hover:brightness-110 sm:px-6"
      style={{
        backgroundColor: 'var(--ff-card)',
        borderColor: 'var(--ff-border)',
      }}
    >
      <div className="flex items-center gap-3.5 sm:gap-4">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: iconBg }}
        >
          <IconComponent className="h-5 w-5" style={{ color: iconColor }} />
        </div>
        <div>
          <div className="text-sm font-semibold" style={{ color: 'var(--ff-text)' }}>
            {title}
          </div>
          <div className="mt-0.5 text-xs" style={{ color: 'var(--ff-text-muted)' }}>
            {subtitle}
          </div>
        </div>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--ff-text-muted)' }} />
    </button>
  );
};

/* ---------- Historique des tâches Card ---------- */

function formatTaskHistoryDate(isoString?: string | null): string {
  if (!isoString) return '—';
  const d = new Date(isoString);
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();

  const timeStr = d.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isToday) return `Aujourd’hui · ${timeStr}`;
  if (isYesterday) return `Hier · ${timeStr}`;

  const datePart = d.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
  });
  return `${datePart} · ${timeStr}`;
}

const TaskHistoryCard: React.FC<{
  tasks: Task[];
  filter: 'all' | 'completed' | 'abandoned';
  onFilterChange: (next: 'all' | 'completed' | 'abandoned') => void;
  palette: (typeof THEME_PALETTES)[ThemeName];
}> = ({ tasks, filter, onFilterChange, palette }) => {
  const filteredTasks = useMemo(() => {
    if (filter === 'all') return tasks;
    return tasks.filter((t) => t.status === filter);
  }, [tasks, filter]);

  const filterTabs: Array<{ id: 'all' | 'completed' | 'abandoned'; label: string }> = [
    { id: 'all', label: 'Toutes' },
    { id: 'completed', label: 'Complétées' },
    { id: 'abandoned', label: 'Abandonnées' },
  ];

  return (
    <section
      aria-label="Historique des tâches"
      className="rounded-2xl border p-4 sm:p-5 md:p-6"
      style={{
        backgroundColor: 'var(--ff-card)',
        borderColor: 'var(--ff-border)',
      }}
    >
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-semibold md:text-base" style={{ color: 'var(--ff-text)' }}>
            Historique des tâches
          </h2>
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
            style={{
              backgroundColor: 'var(--ff-subtle-surface)',
              color: 'var(--ff-text-muted)',
            }}
          >
            {filteredTasks.length}
          </span>
        </div>

        <div
          className="grid w-full grid-cols-3 items-center rounded-full border p-1 sm:flex sm:w-auto"
          style={{
            backgroundColor: 'var(--ff-subtle-surface)',
            borderColor: 'var(--ff-border)',
          }}
        >
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onFilterChange(tab.id)}
                className="rounded-full px-3 py-1 text-center text-xs font-medium whitespace-nowrap shrink-0 transition"
                style={
                  active
                    ? { backgroundColor: palette.accent, color: '#FFFFFF' }
                    : { color: 'var(--ff-text-muted)' }
                }
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {filteredTasks.length > 0 ? (
        <div className="space-y-2.5 max-h-80 overflow-y-auto pr-0.5">
          {filteredTasks.map((task) => {
            const isCompleted = task.status === 'completed';
            return (
              <div
                key={task.id}
                className="flex flex-col gap-2 rounded-xl border px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                style={{
                  backgroundColor: 'var(--ff-subtle-surface)',
                  borderColor: 'var(--ff-border)',
                }}
              >
                <div className="min-w-0 flex-1">
                  <div
                    className="truncate text-sm font-medium"
                    style={{ color: 'var(--ff-text)' }}
                    title={task.title}
                  >
                    {task.title}
                  </div>
                  <div
                    className="mt-0.5 text-[11px] tabular-nums"
                    style={{ color: 'var(--ff-text-muted)' }}
                  >
                    {formatTaskHistoryDate(task.completed_at ?? task.created_at)}
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                  <span
                    className="text-xs font-semibold tabular-nums whitespace-nowrap"
                    style={{ color: 'var(--ff-text)' }}
                    title="Pomodoros réalisés / estimés"
                  >
                    {task.completed_pomodoros}/{task.estimated_pomodoros} 🍅
                  </span>

                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                      isCompleted
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-rose-500/12 text-rose-300/90'
                    }`}
                  >
                    {isCompleted ? 'Complétée' : 'Abandonnée'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div
          className="rounded-xl border border-dashed px-4 py-6 text-center text-xs"
          style={{
            borderColor: 'var(--ff-border)',
            color: 'var(--ff-text-muted)',
          }}
        >
          Aucune tâche {filter === 'completed' ? 'complétée' : filter === 'abandoned' ? 'abandonnée' : 'clôturée'} sur cette période.
        </div>
      )}
    </section>
  );
};

/* ---------- Analyse & Coach IA Card ---------- */

const AICoachCard: React.FC<{
  insights: AIInsights | null;
  isLoading: boolean;
  error: string | null;
  palette: (typeof THEME_PALETTES)[ThemeName];
  onAnalyze: () => void;
}> = ({ insights, isLoading, error, palette, onAnalyze }) => {
  return (
    <section
      aria-label="Analyse & Coach IA"
      className="rounded-2xl border p-4 sm:p-5 md:p-6"
      style={{
        backgroundColor: 'var(--ff-card)',
        borderColor: 'var(--ff-border)',
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: palette.accentSoft }}
          >
            <Sparkles className="h-5 w-5" style={{ color: palette.accentLight }} />
          </div>
          <div>
            <h2 className="text-sm font-semibold md:text-base" style={{ color: 'var(--ff-text)' }}>
              Analyse &amp; Coach IA
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--ff-text-muted)' }}>
              Synthèse personnalisée de votre régularité, de vos tâches et de vos créneaux de pic.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onAnalyze}
          disabled={isLoading}
          className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-70"
          style={{
            background: `linear-gradient(135deg, ${palette.accentLight} 0%, ${palette.accent} 100%)`,
            boxShadow: `0 6px 20px -4px ${palette.accentGlow}`,
          }}
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Analyse en cours...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <span>{insights ? 'Actualiser l’analyse' : 'Analyser mes habitudes'}</span>
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {insights && (
        <div className="mt-5 space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-4">
            {/* 1. Régularité & Rythme */}
            <div
              className="rounded-xl border p-4"
              style={{
                backgroundColor: 'var(--ff-subtle-surface)',
                borderColor: 'var(--ff-border)',
              }}
            >
              <div className="mb-2 flex items-center gap-2">
                <CalendarClock
                  className="h-4 w-4 shrink-0"
                  style={{ color: palette.accentLight }}
                />
                <span
                  className="text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: palette.accentLight }}
                >
                  Régularité &amp; Rythme
                </span>
              </div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--ff-text)' }}>
                {insights.regularityTitle}
              </h3>
              <p
                className="mt-1.5 text-xs leading-relaxed"
                style={{ color: 'var(--ff-text-muted)' }}
              >
                {insights.regularityBody}
              </p>
            </div>

            {/* 2. Tâches & Estimation */}
            <div
              className="rounded-xl border p-4"
              style={{
                backgroundColor: 'var(--ff-subtle-surface)',
                borderColor: 'var(--ff-border)',
              }}
            >
              <div className="mb-2 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  Tâches &amp; Estimation
                </span>
              </div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--ff-text)' }}>
                {insights.tasksTitle}
              </h3>
              <p
                className="mt-1.5 text-xs leading-relaxed"
                style={{ color: 'var(--ff-text-muted)' }}
              >
                {insights.tasksBody}
              </p>
            </div>

            {/* 3. Recommandation actionnable */}
            <div
              className="rounded-xl border p-4"
              style={{
                backgroundColor: 'var(--ff-subtle-surface)',
                borderColor: 'var(--ff-border)',
              }}
            >
              <div className="mb-2 flex items-center gap-2">
                <Lightbulb className="h-4 w-4 shrink-0 text-amber-400" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                  Recommandation actionnable
                </span>
              </div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--ff-text)' }}>
                {insights.recommendationTitle}
              </h3>
              <p
                className="mt-1.5 text-xs leading-relaxed"
                style={{ color: 'var(--ff-text-muted)' }}
              >
                {insights.recommendationBody}
              </p>
            </div>
          </div>

          <div
            className="flex items-center justify-between text-[11px]"
            style={{ color: 'var(--ff-text-muted)' }}
          >
            <span>
              {insights.source === 'gemini'
                ? 'Propulsé par Gemini'
                : 'Moteur d’analyse local'}
            </span>
            <span className="tabular-nums">
              Généré à{' '}
              {new Date(insights.generatedAt).toLocaleTimeString('fr-FR', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};

/* ---------- Donut & Mobile-Trading Smooth History Chart ---------- */

const DonutChart: React.FC<{
  focusPercentage: number;
  palette: (typeof THEME_PALETTES)[ThemeName];
}> = ({ focusPercentage, palette }) => {
  const size = 128;
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const focusArc = (focusPercentage / 100) * circumference;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90 shrink-0 overflow-visible">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="#6F6987"
        strokeOpacity="0.45"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={palette.accentLight}
        strokeOpacity="0.16"
        strokeWidth={strokeWidth + 6}
        strokeDasharray={`${focusArc} ${circumference}`}
        strokeLinecap="butt"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={palette.accentLight}
        strokeWidth={strokeWidth}
        strokeDasharray={`${focusArc} ${circumference}`}
        strokeLinecap="butt"
      />
    </svg>
  );
};

const SmoothHistoryChart: React.FC<{
  points: HistoryOverview['chartPoints'];
  activeIdx: number | null;
  onActiveIdx: (idx: number | null) => void;
  palette: (typeof THEME_PALETTES)[ThemeName];
}> = ({ points, activeIdx, onActiveIdx, palette }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [svgWidth, setSvgWidth] = useState(620);
  const [isScrubbing, setIsScrubbing] = useState(false);

  // Mesure réelle du conteneur pour un rendu trading mobile ultra-net sans déformation
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const nextW = Math.round(el.getBoundingClientRect().width);
      if (nextW > 120) setSvgWidth(nextW);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  const isCompact = svgWidth < 500;
  const height = isCompact ? 195 : 215;
  const padLeft = isCompact ? 8 : 38;
  const padRight = isCompact ? 8 : 18;
  const padTop = isCompact ? 14 : 44;
  const padBottom = 26;

  const plotW = Math.max(80, svgWidth - padLeft - padRight);
  const plotH = height - padTop - padBottom;

  const maxMinutes = Math.max(
    180,
    Math.ceil(Math.max(...points.map((p) => p.minutes), 0) / 60) * 60
  );

  const coords = points.map((pt, i) => {
    const x =
      points.length > 1
        ? padLeft + (i / (points.length - 1)) * plotW
        : padLeft + plotW / 2;
    const y = padTop + plotH - (pt.minutes / maxMinutes) * plotH;
    return { x, y, ...pt };
  });

  const buildSmoothPath = (pts: typeof coords): string => {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
    }
    return d;
  };

  const linePath = buildSmoothPath(coords);
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x} ${padTop + plotH} L ${coords[0].x} ${
          padTop + plotH
        } Z`
      : '';

  const peakIdx = coords.reduce(
    (best, cur, idx) => (cur.minutes > coords[best].minutes ? idx : best),
    0
  );
  const resolvedIdx = activeIdx !== null ? activeIdx : coords.length > 0 ? peakIdx : null;
  const activePoint = resolvedIdx !== null ? coords[resolvedIdx] : null;

  const yLabels = [
    Math.round(maxMinutes / 60),
    Math.round((maxMinutes * 2) / 3 / 60),
    Math.round(maxMinutes / 3 / 60),
    0,
  ];

  const desiredXLabels = isCompact ? 4 : 5;
  const xLabelStep = Math.max(1, Math.ceil(coords.length / desiredXLabels));

  const updateFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el || coords.length === 0) return;
    const rect = el.getBoundingClientRect();
    const relX = clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, (relX - padLeft) / Math.max(1, plotW)));
    const idx = Math.round(ratio * (coords.length - 1));
    onActiveIdx(Math.max(0, Math.min(coords.length - 1, idx)));
  };

  return (
    <div className="flex w-full flex-col gap-2">
      {/* Trading-style Live Pinned Scrub Readout Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2.5 tabular-nums">
          <span
            className="text-xl font-bold md:text-lg"
            style={{ color: 'var(--ff-text)' }}
          >
            {activePoint ? formatDurationWithUnit(activePoint.minutes) : '0m'}
          </span>
          {activePoint && (
            <span className="text-xs font-medium" style={{ color: palette.accentLight }}>
              {activePoint.tooltipDate}
              {activeIdx === null ? ' · Pic' : ''}
            </span>
          )}
        </div>

        <span className="text-[11px]" style={{ color: 'var(--ff-text-muted)' }}>
          {isCompact ? 'Glissez sur la courbe' : 'Survolez pour inspecter'}
        </span>
      </div>

      {/* Edge-to-Edge Interactive Chart Container */}
      <div ref={containerRef} className="relative w-full">
        <svg
          width={svgWidth}
          height={height}
          viewBox={`0 0 ${svgWidth} ${height}`}
          onPointerDown={(e) => {
            setIsScrubbing(true);
            e.currentTarget.setPointerCapture(e.pointerId);
            updateFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' || isScrubbing) {
              updateFromClientX(e.clientX);
            }
          }}
          onPointerUp={() => setIsScrubbing(false)}
          onPointerCancel={() => setIsScrubbing(false)}
          onPointerLeave={() => {
            setIsScrubbing(false);
            onActiveIdx(null);
          }}
          className="block w-full overflow-visible touch-none select-none cursor-crosshair"
        >
          <defs>
            <linearGradient id="history-area-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={palette.accentLight} stopOpacity="0.32" />
              <stop offset="35%" stopColor={palette.accentLight} stopOpacity="0.16" />
              <stop offset="70%" stopColor={palette.accentLight} stopOpacity="0.05" />
              <stop offset="100%" stopColor={palette.accentLight} stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {yLabels.map((val, i) => {
            const y = padTop + (i / 3) * plotH;
            return (
              <g key={`${val}-${i}`}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={svgWidth - padRight}
                  y2={y}
                  stroke="rgba(152, 146, 171, 0.14)"
                  strokeDasharray="3 4"
                />
                {!isCompact ? (
                  <text
                    x={padLeft - 10}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="11"
                    fill="#8C86A4"
                  >
                    {val}h
                  </text>
                ) : (
                  (i === 0 || i === 3) && (
                    <text
                      x={svgWidth - padRight}
                      y={i === 0 ? y - 4 : y - 4}
                      textAnchor="end"
                      fontSize="10"
                      fill="#8C86A4"
                    >
                      {val}h
                    </text>
                  )
                )}
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#history-area-grad)" />}

          {linePath && (
            <>
              <path
                d={linePath}
                fill="none"
                stroke={palette.accentLight}
                strokeOpacity="0.16"
                strokeWidth={7}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={linePath}
                fill="none"
                stroke={palette.accentLight}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {/* Crosshair vertical line */}
          {activePoint && (
            <line
              x1={activePoint.x}
              y1={padTop}
              x2={activePoint.x}
              y2={padTop + plotH}
              stroke={palette.accentLight}
              strokeOpacity="0.45"
              strokeDasharray="3 3"
            />
          )}

          {/* Data nodes */}
          {coords.map((pt, idx) => {
            const isImportant = isCompact
              ? idx === resolvedIdx
              : idx % 3 === 0 || idx === resolvedIdx;
            const isSelected = idx === resolvedIdx;
            if (!isImportant) return null;
            return (
              <g key={pt.dateKey} className="pointer-events-none">
                {isSelected && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={10}
                    fill={palette.accentLight}
                    fillOpacity="0.18"
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 5 : 3}
                  fill={isSelected ? '#FFFFFF' : palette.accentLight}
                  stroke={palette.accent}
                  strokeWidth={isSelected ? 2.5 : 0}
                />
              </g>
            );
          })}

          {/* Desktop-only floating SVG tooltip (mobile uses the pinned top trading readout above) */}
          {!isCompact && activePoint && (
            <g
              transform={`translate(${Math.min(
                svgWidth - 134,
                Math.max(padLeft, activePoint.x - 62)
              )}, ${Math.max(2, activePoint.y - 44)})`}
              className="pointer-events-none"
            >
              <rect
                width="124"
                height="34"
                rx="10"
                fill="var(--ff-tooltip-bg)"
                stroke="rgba(139, 92, 246, 0.35)"
              />
              <text
                x="62"
                y="21"
                textAnchor="middle"
                fontSize="11"
                fontWeight="600"
                fill="var(--ff-tooltip-text)"
              >
                {formatDurationWithUnit(activePoint.minutes)} - {activePoint.tooltipDate}
              </text>
            </g>
          )}

          {/* X-axis labels */}
          {coords.map((pt, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === coords.length - 1;
            const show = isCompact
              ? isFirst || isLast || (idx % xLabelStep === 0 && coords.length - 1 - idx >= 2)
              : idx % xLabelStep === 0 || isLast;
            if (!show) return null;

            const anchor = isFirst ? 'start' : isLast ? 'end' : 'middle';
            return (
              <text
                key={`x-${pt.dateKey}`}
                x={pt.x}
                y={height - 6}
                textAnchor={anchor}
                fontSize={isCompact ? '10' : '11'}
                fill="#8C86A4"
              >
                {pt.label}
              </text>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
