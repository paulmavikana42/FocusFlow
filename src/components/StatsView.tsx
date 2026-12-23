/**
 * @file src/components/StatsView.tsx
 * @description Tableau de bord analytique sobre (Mes statistiques & Historique).
 * Conçu sur un principe d'élévation unique : grilles KPI à séparateurs fins (`divide-x`),
 * listes sans cartes imbriquées, graphiques interactifs épurés (scrubbing souris/tactile)
 * et module d'analyse structuré en 3 colonnes séparées par des filets.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronRight,
  Compass,
  Loader2,
  TrendingDown,
  TrendingUp,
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
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6 md:gap-6 md:py-8 lg:px-10">
      {/* Header + Segmented View & Period Controls */}
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          <h1
            className="text-xl font-semibold tracking-tight md:text-2xl"
            style={{ color: 'var(--ff-text)' }}
          >
            {subView === 'overview' ? 'Mes statistiques' : 'Historique'}
          </h1>

          <div
            role="tablist"
            aria-label="Vue des statistiques"
            className="grid w-full grid-cols-2 items-center gap-0.5 rounded-lg border p-1 sm:flex sm:w-auto"
            style={{
              backgroundColor: 'var(--ff-input)',
              borderColor: 'var(--ff-border)',
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'overview'}
              onClick={() => setSubView('overview')}
              className="ff-press rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
              style={
                subView === 'overview'
                  ? {
                      backgroundColor: 'var(--ff-elevated)',
                      color: 'var(--ff-text)',
                      boxShadow: 'var(--ff-shadow-segment)',
                    }
                  : { color: 'var(--ff-text-muted)' }
              }
            >
              Vue d’ensemble
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'history'}
              onClick={() => setSubView('history')}
              className="ff-press rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
              style={
                subView === 'history'
                  ? {
                      backgroundColor: 'var(--ff-elevated)',
                      color: 'var(--ff-text)',
                      boxShadow: 'var(--ff-shadow-segment)',
                    }
                  : { color: 'var(--ff-text-muted)' }
              }
            >
              Historique
            </button>
          </div>
        </div>

        {subView === 'overview' ? (
          <div
            role="tablist"
            aria-label="Période des statistiques"
            className="grid w-full grid-cols-4 items-center gap-0.5 rounded-lg border p-1 md:flex md:w-auto"
            style={{
              backgroundColor: 'var(--ff-input)',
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
                role="tab"
                aria-selected={statsPeriod === f.id}
                onClick={() => setStatsPeriod(f.id)}
                className="rounded-md px-2 py-1.5 text-center text-xs font-medium whitespace-nowrap shrink-0 transition-all duration-150 md:px-3"
                style={
                  statsPeriod === f.id
                    ? {
                        backgroundColor: 'var(--ff-elevated)',
                        color: 'var(--ff-text)',
                        boxShadow: 'var(--ff-shadow-segment)',
                      }
                    : { color: 'var(--ff-text-muted)' }
                }
              >
                {f.label}
              </button>
            ))}
          </div>
        ) : (
          <div
            role="tablist"
            aria-label="Période d'historique"
            className="grid w-full grid-cols-4 items-center gap-0.5 rounded-lg border p-1 md:flex md:w-auto"
            style={{
              backgroundColor: 'var(--ff-input)',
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
                role="tab"
                aria-selected={historyPeriod === f.id}
                onClick={() => setHistoryPeriod(f.id)}
                className="rounded-md px-2 py-1.5 text-center text-xs font-medium whitespace-nowrap shrink-0 transition-all duration-150 md:px-3"
                style={
                  historyPeriod === f.id
                    ? {
                        backgroundColor: 'var(--ff-elevated)',
                        color: 'var(--ff-text)',
                        boxShadow: 'var(--ff-shadow-segment)',
                      }
                    : { color: 'var(--ff-text-muted)' }
                }
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* VIEW 1: VUE D'ENSEMBLE */}
      {subView === 'overview' && overview && (
        <div key="overview" className="ff-view-enter flex flex-col gap-5 md:gap-6">
          {/* Single hairline-divided KPI strip */}
          <section
            aria-label="Indicateurs clés"
            className="overflow-hidden rounded-xl border"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
              boxShadow: 'var(--ff-shadow-card)',
            }}
          >
            <div className="grid grid-cols-2 md:grid-cols-4">
              <div
                className="p-4 sm:p-5 border-b border-r md:border-b-0"
                style={{ borderColor: 'var(--ff-border)' }}
              >
                <div className="text-xs font-medium" style={{ color: 'var(--ff-text-muted)' }}>
                  Sessions réalisées
                </div>
                <div
                  className="mt-2 text-2xl font-semibold tracking-tight tabular-nums md:text-[28px]"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {overview.completedSessions}
                </div>
              </div>

              <div
                className="p-4 sm:p-5 border-b md:border-b-0 md:border-r"
                style={{ borderColor: 'var(--ff-border)' }}
              >
                <div className="text-xs font-medium" style={{ color: 'var(--ff-text-muted)' }}>
                  Temps concentré
                </div>
                <div
                  className="mt-2 text-2xl font-semibold tracking-tight tabular-nums md:text-[28px]"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {formatDurationShort(overview.focusedSeconds)}
                </div>
              </div>

              <div
                className="p-4 sm:p-5 border-r"
                style={{ borderColor: 'var(--ff-border)' }}
              >
                <div className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--ff-text-muted)' }}>
                  <span>Taux de réussite</span>
                  <HelpTooltip label="Aide sur le taux de réussite" align="left">
                    <p className="font-semibold">Taux de réussite</p>
                    <p className="mt-1 text-[11px] opacity-85">
                      Part des sessions Focus menées à terme sans être passées ni réinitialisées.
                    </p>
                  </HelpTooltip>
                </div>
                <div
                  className="mt-2 text-2xl font-semibold tracking-tight tabular-nums md:text-[28px]"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {overview.successRate}%
                </div>
              </div>

              <div className="p-4 sm:p-5">
                <div className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--ff-text-muted)' }}>
                  <span>Série actuelle</span>
                  <HelpTooltip label="Aide sur la série actuelle" align="right">
                    <p className="font-semibold">Série actuelle</p>
                    <p className="mt-1 text-[11px] opacity-85">
                      Jours consécutifs (incluant aujourd’hui ou hier) avec au moins une session Focus terminée.
                    </p>
                  </HelpTooltip>
                </div>
                <div
                  className="mt-2 text-2xl font-semibold tracking-tight tabular-nums md:text-[28px]"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {overview.currentStreak}
                  <span
                    className="ml-1 text-xs font-normal"
                    style={{ color: 'var(--ff-text-muted)' }}
                  >
                    j
                  </span>
                </div>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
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
              className="flex flex-col justify-between rounded-xl border p-5 md:p-6"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
                boxShadow: 'var(--ff-shadow-card)',
              }}
            >
              <div>
                <h2
                  className="text-sm font-semibold tracking-tight"
                  style={{ color: 'var(--ff-text)' }}
                >
                  Répartition
                </h2>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--ff-text-muted)' }}>
                  Concentration vs pauses
                </p>
              </div>

              <div className="my-5 flex items-center justify-around gap-4 sm:justify-center sm:gap-7">
                <DonutChart
                  focusPercentage={overview.focusPercentage}
                  palette={palette}
                />

                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 rounded-[2px]"
                        style={{ backgroundColor: palette.accent }}
                      />
                      <span style={{ color: 'var(--ff-text-secondary)' }}>Focus</span>
                    </div>
                    <span
                      className="font-semibold tabular-nums"
                      style={{ color: 'var(--ff-text)' }}
                    >
                      {overview.focusPercentage}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 rounded-[2px]"
                        style={{ backgroundColor: 'var(--ff-track)' }}
                      />
                      <span style={{ color: 'var(--ff-text-secondary)' }}>Pause</span>
                    </div>
                    <span
                      className="font-semibold tabular-nums"
                      style={{ color: 'var(--ff-text)' }}
                    >
                      {overview.breakPercentage}%
                    </span>
                  </div>
                </div>
              </div>

              <div
                className="border-t pt-3 text-xs"
                style={{
                  borderColor: 'var(--ff-border-subtle)',
                  color: 'var(--ff-text-muted)',
                }}
              >
                Ratio calculé sur les sessions de la période.
              </div>
            </div>
          </div>

          {/* Daily Goal Strip */}
          <div
            className="flex flex-col gap-3 rounded-xl border px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
              boxShadow: 'var(--ff-shadow-card)',
            }}
          >
            <div>
              <div className="text-sm font-semibold" style={{ color: 'var(--ff-text)' }}>
                Objectif quotidien
              </div>
              <div className="text-xs tabular-nums" style={{ color: 'var(--ff-text-muted)' }}>
                {overview.todayCompletedSessions} sur {overview.dailyGoalSessions} sessions terminées aujourd’hui
              </div>
            </div>

            <div className="flex flex-1 items-center gap-3 sm:max-w-sm">
              <div
                className="h-1.5 flex-1 overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--ff-track)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (overview.todayCompletedSessions /
                          Math.max(1, overview.dailyGoalSessions)) *
                          100
                      )
                    )}%`,
                    backgroundColor: palette.accent,
                  }}
                />
              </div>
              <span
                className="font-kbd w-10 text-right text-xs font-medium"
                style={{ color: 'var(--ff-text-secondary)' }}
              >
                {Math.min(
                  100,
                  Math.round(
                    (overview.todayCompletedSessions /
                      Math.max(1, overview.dailyGoalSessions)) *
                      100
                  )
                )}
                %
              </span>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: HISTORIQUE */}
      {subView === 'history' && history && (
        <div key="history" className="ff-view-enter flex flex-col gap-5 md:gap-6">
          <section
            aria-label="Synthèse de la période"
            className="overflow-hidden rounded-xl border"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
              boxShadow: 'var(--ff-shadow-card)',
            }}
          >
            <div className="grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="p-5" style={{ borderColor: 'var(--ff-border)' }}>
                <div className="text-xs font-medium" style={{ color: 'var(--ff-text-muted)' }}>
                  Sessions totales
                </div>
                <div
                  className="mt-2 text-2xl font-semibold tracking-tight tabular-nums md:text-[28px]"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {history.totalSessions}
                </div>
                <DeltaText
                  delta={history.sessionsDeltaPercent}
                  hasPreviousData={history.hasPreviousData}
                />
              </div>

              <div className="p-5" style={{ borderColor: 'var(--ff-border)' }}>
                <div className="text-xs font-medium" style={{ color: 'var(--ff-text-muted)' }}>
                  Temps concentré
                </div>
                <div
                  className="mt-2 text-2xl font-semibold tracking-tight tabular-nums md:text-[28px]"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {formatDurationWithUnit(Math.round(history.totalFocusedSeconds / 60))}
                </div>
                <DeltaText
                  delta={history.focusedDeltaPercent}
                  hasPreviousData={history.hasPreviousData}
                />
              </div>

              <div className="p-5" style={{ borderColor: 'var(--ff-border)' }}>
                <div className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--ff-text-muted)' }}>
                  <span>Taux de réussite</span>
                  <HelpTooltip label="Aide sur le taux de réussite" align="left">
                    <p className="font-semibold">Taux de réussite</p>
                    <p className="mt-1 text-[11px] opacity-85">
                      Part des sessions Focus complétées par rapport à l’ensemble des sessions lancées.
                    </p>
                  </HelpTooltip>
                </div>
                <div
                  className="mt-2 text-2xl font-semibold tracking-tight tabular-nums md:text-[28px]"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {history.successRate}%
                </div>
                <DeltaText
                  delta={history.successRateDeltaPercent}
                  hasPreviousData={history.hasPreviousData}
                  unit=" pts"
                />
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <div
              className="rounded-xl border p-5 md:col-span-2 md:p-6"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
                boxShadow: 'var(--ff-shadow-card)',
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
              className="flex flex-col justify-between rounded-xl border p-5 md:p-6"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
                boxShadow: 'var(--ff-shadow-card)',
              }}
            >
              <div>
                <h2
                  className="mb-4 text-sm font-semibold tracking-tight"
                  style={{ color: 'var(--ff-text)' }}
                >
                  Top jours
                </h2>
                {history.topDays.length > 0 ? (
                  <div
                    className="divide-y"
                    style={{ borderColor: 'var(--ff-border-subtle)' }}
                  >
                    {history.topDays.map((day, idx) => (
                      <div
                        key={`${day.dateLabel}-${idx}`}
                        className="flex items-center justify-between py-3 first:pt-1 last:pb-1"
                        style={{ borderColor: 'var(--ff-border-subtle)' }}
                      >
                        <div className="flex items-center gap-2.5 text-sm">
                          <span
                            className="font-kbd text-xs"
                            style={{ color: 'var(--ff-text-muted)' }}
                          >
                            0{idx + 1}
                          </span>
                          <span style={{ color: 'var(--ff-text-secondary)' }}>
                            {day.dateLabel}
                          </span>
                        </div>
                        <span
                          className="text-sm font-semibold tabular-nums"
                          style={{ color: 'var(--ff-text)' }}
                        >
                          {formatDurationWithUnit(day.minutes)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs" style={{ color: 'var(--ff-text-muted)' }}>
                    Aucune session enregistrée sur cette période.
                  </p>
                )}
              </div>

              <div
                className="mt-4 border-t pt-3 text-xs"
                style={{
                  borderColor: 'var(--ff-border-subtle)',
                  color: 'var(--ff-text-muted)',
                }}
              >
                Classé par temps de concentration cumulé.
              </div>
            </div>
          </div>

          <TaskHistoryCard
            tasks={taskHistory}
            filter={taskFilter}
            onFilterChange={setTaskFilter}
          />

          <HistoryBanner
            history={history}
            period={historyPeriod}
            onClick={() => setSubView('overview')}
          />

          <AICoachCard
            insights={aiInsights}
            isLoading={aiLoading}
            error={aiError}
            palette={palette}
            onAnalyze={() => void handleAnalyzeHabits()}
          />
        </div>
      )}
    </div>
  );
};

/* ---------- Interactive Bar Chart ---------- */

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
      className="flex flex-col justify-between rounded-xl border p-5 md:col-span-2 md:p-6"
      style={{
        backgroundColor: 'var(--ff-card)',
        borderColor: 'var(--ff-border)',
        boxShadow: 'var(--ff-shadow-card)',
      }}
    >
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2
            className="text-sm font-semibold tracking-tight"
            style={{ color: 'var(--ff-text)' }}
          >
            {title}
          </h2>
          <p className="mt-0.5 text-xs md:hidden" style={{ color: 'var(--ff-text-muted)' }}>
            Glissez pour inspecter
          </p>
        </div>

        {displayBar && (
          <div className="flex items-baseline gap-2 tabular-nums">
            <span
              className="text-sm font-semibold"
              style={{ color: activeBarIdx !== null ? 'var(--ff-accent-light)' : 'var(--ff-text)' }}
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

      <div className="flex items-end gap-3 pt-1">
        <div
          className="hidden sm:flex h-44 flex-col justify-between pb-6 text-[11px] tabular-nums"
          style={{ color: 'var(--ff-text-muted)' }}
        >
          <span>{(maxBarMinutes / 60).toFixed(1).replace('.0', '')}h</span>
          <span>{((maxBarMinutes * 2) / 3 / 60).toFixed(1).replace('.0', '')}h</span>
          <span>{(maxBarMinutes / 3 / 60).toFixed(1).replace('.0', '')}h</span>
          <span>0h</span>
        </div>

        <div className="relative flex flex-1 flex-col">
          <div className="pointer-events-none absolute inset-x-0 top-0 flex h-44 sm:h-40 flex-col justify-between">
            {[0, 1, 2, 3].map((line) => (
              <div
                key={line}
                className="relative w-full border-b"
                style={{ borderColor: 'var(--ff-grid-line)' }}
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
                  {isSelected && (
                    <div
                      className="pointer-events-none absolute inset-y-0 w-[1px]"
                      style={{ backgroundColor: 'var(--ff-border-strong)' }}
                    />
                  )}
                  <div
                    className="relative z-10 w-full max-w-[18px] rounded-t-[3px] transition-opacity duration-150"
                    style={{
                      height: bar.minutes > 0 ? `${Math.max(6, pct)}%` : '2px',
                      backgroundColor: bar.minutes > 0 ? palette.accent : 'var(--ff-track)',
                      opacity: isDimmed ? 0.35 : 1,
                    }}
                  />
                </div>
              );
            })}
          </div>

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

/* ---------- Unboxed Delta Text & History Summary Strip ---------- */

const DeltaText: React.FC<{
  delta: number;
  hasPreviousData: boolean;
  unit?: string;
}> = ({ delta, hasPreviousData, unit = '%' }) => {
  if (!hasPreviousData) {
    return (
      <div className="mt-1.5 text-xs" style={{ color: 'var(--ff-text-muted)' }}>
        Première période enregistrée
      </div>
    );
  }

  const isPositive = delta > 0;
  const isNegative = delta < 0;
  const sign = isPositive ? '+' : '';
  const color = isPositive
    ? 'var(--ff-positive)'
    : isNegative
    ? 'var(--ff-warning)'
    : 'var(--ff-text-muted)';

  return (
    <div className="mt-1.5 flex items-center gap-1.5 text-xs font-medium tabular-nums">
      <span style={{ color }}>
        {isPositive ? '↑' : isNegative ? '↓' : '→'} {sign}
        {delta}
        {unit}
      </span>
      <span style={{ color: 'var(--ff-text-muted)' }}>vs période préc.</span>
    </div>
  );
};

const HistoryBanner: React.FC<{
  history: HistoryOverview;
  period: HistoryPeriod;
  onClick: () => void;
}> = ({ history, period, onClick }) => {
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
  let iconColor = 'var(--ff-text-muted)';
  let showTrendUp = true;

  if (history.totalSessions === 0 && history.totalFocusedSeconds === 0) {
    title = 'Aucune session sur cette période';
    subtitle = 'Lancez un bloc Pomodoro pour démarrer votre suivi comparatif.';
  } else if (!history.hasPreviousData) {
    title = 'Point de départ établi';
    subtitle = `${formatDurationWithUnit(
      Math.round(history.totalFocusedSeconds / 60)
    )} cumulés sur ${history.totalSessions} session(s). La comparaison apparaîtra dès la période suivante.`;
    iconColor = 'var(--ff-accent-light)';
  } else if (focusDelta > 0) {
    title = focusDelta >= 10 ? 'Forte progression' : 'Progression régulière';
    subtitle = `+${focusDelta}% de temps concentré (${sessionsDeltaFormatted}) ${comparisonLabel}.`;
    iconColor = 'var(--ff-positive)';
  } else if (focusDelta === 0) {
    title = 'Rythme stable';
    subtitle = `Temps concentré constant (${sessionsDeltaFormatted}) ${comparisonLabel}.`;
  } else {
    title = 'Activité en léger retrait';
    subtitle = `${focusDelta}% de temps concentré (${sessionsDeltaFormatted}) ${comparisonLabel}.`;
    iconColor = 'var(--ff-warning)';
    showTrendUp = false;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between gap-4 rounded-xl border px-5 py-4 text-left transition-colors duration-150 hover:bg-[var(--ff-card-hover)]"
      style={{
        backgroundColor: 'var(--ff-card)',
        borderColor: 'var(--ff-border)',
        boxShadow: 'var(--ff-shadow-card)',
      }}
    >
      <div className="flex items-start gap-3 sm:items-center">
        {showTrendUp ? (
          <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 sm:mt-0" style={{ color: iconColor }} />
        ) : (
          <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 sm:mt-0" style={{ color: iconColor }} />
        )}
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

/* ---------- Task History Table/List ---------- */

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
}> = ({ tasks, filter, onFilterChange }) => {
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
      className="rounded-xl border p-5 md:p-6"
      style={{
        backgroundColor: 'var(--ff-card)',
        borderColor: 'var(--ff-border)',
        boxShadow: 'var(--ff-shadow-card)',
      }}
    >
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-baseline gap-2">
          <h2
            className="text-sm font-semibold tracking-tight md:text-base"
            style={{ color: 'var(--ff-text)' }}
          >
            Historique des tâches
          </h2>
          <span
            className="text-xs tabular-nums"
            style={{ color: 'var(--ff-text-muted)' }}
          >
            · {filteredTasks.length}
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Filtrer les tâches"
          className="grid w-full grid-cols-3 items-center gap-0.5 rounded-lg border p-1 sm:flex sm:w-auto"
          style={{
            backgroundColor: 'var(--ff-input)',
            borderColor: 'var(--ff-border)',
          }}
        >
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilterChange(tab.id)}
                className="rounded-md px-3 py-1 text-center text-xs font-medium whitespace-nowrap shrink-0 transition-all duration-150"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--ff-elevated)',
                        color: 'var(--ff-text)',
                        boxShadow: 'var(--ff-shadow-segment)',
                      }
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
        <div
          className="max-h-80 divide-y overflow-y-auto"
          style={{ borderColor: 'var(--ff-border-subtle)' }}
        >
          {filteredTasks.map((task) => {
            const isCompleted = task.status === 'completed';
            return (
              <div
                key={task.id}
                className="flex flex-col gap-1.5 py-3 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                style={{ borderColor: 'var(--ff-border-subtle)' }}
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
                    className="mt-0.5 text-xs tabular-nums"
                    style={{ color: 'var(--ff-text-muted)' }}
                  >
                    {formatTaskHistoryDate(task.completed_at ?? task.created_at)}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-4 text-xs">
                  <span
                    className="font-kbd whitespace-nowrap"
                    style={{ color: 'var(--ff-text-secondary)' }}
                    title="Pomodoros réalisés / estimés"
                  >
                    {task.completed_pomodoros}/{task.estimated_pomodoros} blocs
                  </span>

                  <span
                    className="inline-flex w-24 items-center justify-end gap-1.5 font-medium whitespace-nowrap"
                    style={{
                      color: isCompleted ? 'var(--ff-positive)' : 'var(--ff-text-muted)',
                    }}
                  >
                    {isCompleted && <Check className="h-3 w-3 shrink-0" />}
                    <span>{isCompleted ? 'Complétée' : 'Abandonnée'}</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div
          className="py-6 text-center text-xs"
          style={{ color: 'var(--ff-text-muted)' }}
        >
          Aucune tâche {filter === 'completed' ? 'complétée' : filter === 'abandoned' ? 'abandonnée' : 'clôturée'} sur cette période.
        </div>
      )}
    </section>
  );
};

/* ---------- Analyse & Coach IA ---------- */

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
      className="overflow-hidden rounded-xl border"
      style={{
        backgroundColor: 'var(--ff-card)',
        borderColor: 'var(--ff-border)',
        boxShadow: 'var(--ff-shadow-card)',
      }}
    >
      <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between md:p-6">
        <div className="flex items-start gap-3">
          <Compass
            className="mt-0.5 h-4 w-4 shrink-0"
            style={{ color: 'var(--ff-accent-light)' }}
          />
          <div>
            <h2
              className="text-sm font-semibold tracking-tight md:text-base"
              style={{ color: 'var(--ff-text)' }}
            >
              Analyse &amp; Coach IA
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--ff-text-muted)' }}>
              Synthèse chiffrée de votre régularité, de vos estimations et de vos créneaux de pic.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onAnalyze}
          disabled={isLoading}
          className="ff-press inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 hover:brightness-105 disabled:opacity-65"
          style={{
            backgroundColor: palette.accent,
            boxShadow: 'var(--ff-btn-shadow)',
          }}
        >
          {isLoading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Analyse en cours…</span>
            </>
          ) : (
            <span>{insights ? 'Actualiser l’analyse' : 'Analyser mes habitudes'}</span>
          )}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mx-5 mb-5 flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs md:mx-6"
          style={{
            backgroundColor: 'var(--ff-danger-soft)',
            borderColor: 'color-mix(in srgb, var(--ff-danger) 28%, transparent)',
            color: 'var(--ff-danger)',
          }}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {insights && (
        <>
          <div
            className="grid grid-cols-1 divide-y border-t md:grid-cols-3 md:divide-x md:divide-y-0"
            style={{ borderColor: 'var(--ff-border)' }}
          >
            <div className="p-5 md:p-6" style={{ borderColor: 'var(--ff-border)' }}>
              <div
                className="text-xs font-medium"
                style={{ color: 'var(--ff-accent-light)' }}
              >
                Régularité &amp; rythme
              </div>
              <h3
                className="mt-2 text-sm font-semibold"
                style={{ color: 'var(--ff-text)' }}
              >
                {insights.regularityTitle}
              </h3>
              <p
                className="mt-1.5 text-xs leading-relaxed"
                style={{ color: 'var(--ff-text-secondary)' }}
              >
                {insights.regularityBody}
              </p>
            </div>

            <div className="p-5 md:p-6" style={{ borderColor: 'var(--ff-border)' }}>
              <div
                className="text-xs font-medium"
                style={{ color: 'var(--ff-positive)' }}
              >
                Tâches &amp; estimation
              </div>
              <h3
                className="mt-2 text-sm font-semibold"
                style={{ color: 'var(--ff-text)' }}
              >
                {insights.tasksTitle}
              </h3>
              <p
                className="mt-1.5 text-xs leading-relaxed"
                style={{ color: 'var(--ff-text-secondary)' }}
              >
                {insights.tasksBody}
              </p>
            </div>

            <div className="p-5 md:p-6" style={{ borderColor: 'var(--ff-border)' }}>
              <div
                className="text-xs font-medium"
                style={{ color: 'var(--ff-warning)' }}
              >
                Recommandation
              </div>
              <h3
                className="mt-2 text-sm font-semibold"
                style={{ color: 'var(--ff-text)' }}
              >
                {insights.recommendationTitle}
              </h3>
              <p
                className="mt-1.5 text-xs leading-relaxed"
                style={{ color: 'var(--ff-text-secondary)' }}
              >
                {insights.recommendationBody}
              </p>
            </div>
          </div>

          <div
            className="flex items-center justify-between border-t px-5 py-2.5 text-[11px] md:px-6"
            style={{
              borderColor: 'var(--ff-border-subtle)',
              color: 'var(--ff-text-muted)',
            }}
          >
            <span>
              {insights.source === 'gemini'
                ? 'Analyse Gemini'
                : 'Analyse locale hors ligne'}
            </span>
            <span className="tabular-nums">
              Généré à{' '}
              {new Date(insights.generatedAt).toLocaleTimeString('fr-FR', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>
        </>
      )}
    </section>
  );
};

/* ---------- Donut & Smooth History Chart ---------- */

const DonutChart: React.FC<{
  focusPercentage: number;
  palette: (typeof THEME_PALETTES)[ThemeName];
}> = ({ focusPercentage, palette }) => {
  const size = 124;
  const strokeWidth = 12;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const focusArc = (focusPercentage / 100) * circumference;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="-rotate-90 shrink-0"
    >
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
        stroke={palette.accent}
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
  const padLeft = isCompact ? 8 : 36;
  const padRight = isCompact ? 8 : 16;
  const padTop = isCompact ? 14 : 42;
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
    <div className="flex w-full flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2.5 tabular-nums">
          <span
            className="text-lg font-semibold tracking-tight"
            style={{ color: 'var(--ff-text)' }}
          >
            {activePoint ? formatDurationWithUnit(activePoint.minutes) : '0m'}
          </span>
          {activePoint && (
            <span className="text-xs font-medium" style={{ color: 'var(--ff-accent-light)' }}>
              {activePoint.tooltipDate}
              {activeIdx === null ? ' · Pic' : ''}
            </span>
          )}
        </div>

        <span className="text-xs" style={{ color: 'var(--ff-text-muted)' }}>
          {isCompact ? 'Glissez pour inspecter' : 'Survolez pour inspecter'}
        </span>
      </div>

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
              <stop offset="0%" stopColor={palette.accent} stopOpacity="0.18" />
              <stop offset="100%" stopColor={palette.accent} stopOpacity="0.0" />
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
                  stroke="var(--ff-grid-line)"
                />
                {!isCompact ? (
                  <text
                    x={padLeft - 10}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="11"
                    fill="var(--ff-text-muted)"
                  >
                    {val}h
                  </text>
                ) : (
                  (i === 0 || i === 3) && (
                    <text
                      x={svgWidth - padRight}
                      y={y - 4}
                      textAnchor="end"
                      fontSize="10"
                      fill="var(--ff-text-muted)"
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
            <path
              d={linePath}
              fill="none"
              stroke={palette.accent}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {activePoint && (
            <line
              x1={activePoint.x}
              y1={padTop}
              x2={activePoint.x}
              y2={padTop + plotH}
              stroke="var(--ff-border-strong)"
              strokeDasharray="3 3"
            />
          )}

          {coords.map((pt, idx) => {
            const isSelected = idx === resolvedIdx;
            if (!isSelected) return null;
            return (
              <g key={pt.dateKey} className="pointer-events-none">
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={4.5}
                  fill="var(--ff-card)"
                  stroke={palette.accent}
                  strokeWidth={2}
                />
              </g>
            );
          })}

          {!isCompact && activePoint && (
            <g
              transform={`translate(${Math.min(
                svgWidth - 134,
                Math.max(padLeft, activePoint.x - 62)
              )}, ${Math.max(2, activePoint.y - 42)})`}
              className="pointer-events-none"
            >
              <rect
                width="124"
                height="30"
                rx="6"
                fill="var(--ff-tooltip-bg)"
                stroke="var(--ff-border-strong)"
              />
              <text
                x="62"
                y="19"
                textAnchor="middle"
                fontSize="11"
                fontWeight="500"
                fill="var(--ff-tooltip-text)"
              >
                {formatDurationWithUnit(activePoint.minutes)} · {activePoint.tooltipDate}
              </text>
            </g>
          )}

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
                fill="var(--ff-text-muted)"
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
