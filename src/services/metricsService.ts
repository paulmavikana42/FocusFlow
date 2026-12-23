/**
 * @file src/services/metricsService.ts
 * @description Couche centrale d'accès aux données, de synchronisation hors-ligne,
 * de calcul statistique et d'orchestration du Coach IA (Gemini + moteur local).
 *
 * Règle d'architecture : aucun composant React ne lit ou n'écrit directement `localStorage`
 * ou Supabase — tout transite par ce service.
 *
 * Stockage local (`localStorage`) :
 * - `focusflow_settings_v1`   : réglages utilisateur (`UserSettings`).
 * - `focusflow_sessions_v1`   : sessions Pomodoro enregistrées (`PomodoroSession[]`).
 * - `focusflow_tasks_v1`      : tâches actives et archivées (`Task[]`).
 * - `focusflow_sync_queue_v1` : file d'attente FIFO de mutations hors-ligne (`SyncOperation[]`).
 * - `focusflow_ai_insights_v1`: dernière synthèse du Coach IA mise en cache.
 *
 * Tables Supabase (protégées par RLS `auth.uid() = user_id`) :
 * - `user_settings`, `sessions`, `tasks` (+ abonnement Realtime via `subscribeToRemoteChanges`).
 *
 * Stratégie Offline-First :
 * 1. Toute écriture met d'abord à jour `localStorage` (UI instantanée).
 * 2. Si hors-ligne ou en cas d'erreur retryable (réseau, timeout, JWT expiré, 408/429/5xx),
 *    l'opération est mise en file d'attente avec fusion/déduplication intelligente
 *    (ex: les mises à jour sur une tâche créée hors-ligne sont fusionnées dans son `insert_task`).
 * 3. `flushSyncQueue()` rejoue la file avec backoff exponentiel (2 s -> 30 s) sur reconnexion,
 *    focus fenêtre, visibilité ou réveil OS (`focusflow:wake`).
 *
 * Pipeline Coach IA (`generateAIInsights`) :
 * - Calcule localement 16 indicateurs numériques anonymisés via `computeAnalyticsSummary()`
 *   à partir des données déjà en cache (évite des allers-retours Supabase bloquants).
 * - Hors-ligne (ou perte réseau) : bascule sur `buildLocalAIInsights(summary)` (`source: 'local'`).
 * - En ligne : appelle `POST /api/ai-insights` (ou `${VITE_API_BASE_URL}/api/ai-insights`
 *   sous Electron) sans masquer les erreurs serveur/configuration (`503`, `502`, etc.).
 */
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { authService, isLikelyNetworkError } from './authService';

export type SessionType = 'focus' | 'short_break' | 'long_break';
export type SessionStatus = 'completed' | 'skipped' | 'reset';
export type ThemeName = 'Violet' | 'Nuit Émeraude' | 'Bleu Abysse';
export type TaskStatus = 'pending' | 'completed' | 'abandoned';

export interface UserSettings {
  focus_minutes: number;
  short_break_minutes: number;
  long_break_minutes: number;
  daily_goal_sessions: number;
  sound_enabled: boolean;
  dark_mode: boolean;
  theme_name: ThemeName;
}

export interface Task {
  id: string;
  title: string;
  estimated_pomodoros: number;
  completed_pomodoros: number;
  status: TaskStatus;
  created_at: string; // ISO UTC
  completed_at?: string | null; // ISO UTC
}

export interface PomodoroSession {
  id: string;
  session_type: SessionType;
  planned_minutes: number;
  actual_seconds: number;
  status: SessionStatus;
  completed_at: string; // ISO UTC
  task_id?: string | null;
}

export interface AIInsights {
  regularityTitle: string;
  regularityBody: string;
  tasksTitle: string;
  tasksBody: string;
  recommendationTitle: string;
  recommendationBody: string;
  source: 'gemini' | 'local';
  generatedAt: string;
}

export type StatsPeriod = 'day' | 'week' | 'month' | 'year';
export type HistoryPeriod = '7d' | '30d' | '12m' | 'all';

export interface StatsBarPoint {
  label: string;
  minutes: number;
}

export interface StatsOverview {
  completedSessions: number;
  focusedSeconds: number;
  successRate: number;
  currentStreak: number;
  dailyGoalSessions: number;
  todayCompletedSessions: number;
  focusPercentage: number;
  breakPercentage: number;
  progressionBars: StatsBarPoint[];
}

export interface HistoryPoint {
  dateKey: string;
  label: string;
  tooltipDate: string;
  minutes: number;
}

export interface TopDay {
  dateLabel: string;
  minutes: number;
}

export interface HistoryOverview {
  totalSessions: number;
  totalFocusedSeconds: number;
  successRate: number;
  prevTotalSessions: number;
  prevTotalFocusedSeconds: number;
  prevSuccessRate: number;
  hasPreviousData: boolean;
  sessionsDeltaPercent: number;
  focusedDeltaPercent: number;
  successRateDeltaPercent: number;
  chartPoints: HistoryPoint[];
  topDays: TopDay[];
}

const SETTINGS_STORAGE_KEY = 'focusflow_settings_v1';
const SESSIONS_STORAGE_KEY = 'focusflow_sessions_v1';
const TASKS_STORAGE_KEY = 'focusflow_tasks_v1';
const SYNC_QUEUE_STORAGE_KEY = 'focusflow_sync_queue_v1';
const AI_INSIGHTS_STORAGE_KEY = 'focusflow_ai_insights_v1';

const ALLOWED_THEMES: readonly ThemeName[] = ['Violet', 'Nuit Émeraude', 'Bleu Abysse'];

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function sanitizeSettings(raw: Partial<UserSettings> | null | undefined): UserSettings {
  const theme =
    raw && typeof raw.theme_name === 'string' && (ALLOWED_THEMES as readonly string[]).includes(raw.theme_name)
      ? (raw.theme_name as ThemeName)
      : DEFAULT_SETTINGS.theme_name;

  return {
    focus_minutes: clampInt(raw?.focus_minutes, 5, 90, DEFAULT_SETTINGS.focus_minutes),
    short_break_minutes: clampInt(
      raw?.short_break_minutes,
      1,
      30,
      DEFAULT_SETTINGS.short_break_minutes
    ),
    long_break_minutes: clampInt(
      raw?.long_break_minutes,
      5,
      60,
      DEFAULT_SETTINGS.long_break_minutes
    ),
    daily_goal_sessions: clampInt(
      raw?.daily_goal_sessions,
      1,
      20,
      DEFAULT_SETTINGS.daily_goal_sessions
    ),
    sound_enabled:
      typeof raw?.sound_enabled === 'boolean' ? raw.sound_enabled : DEFAULT_SETTINGS.sound_enabled,
    dark_mode:
      typeof raw?.dark_mode === 'boolean' ? raw.dark_mode : DEFAULT_SETTINGS.dark_mode,
    theme_name: theme,
  };
}

function validateApiBaseUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const isLocalDev =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '[::1]');
    if (parsed.protocol !== 'https:' && !isLocalDev) {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

export const DEFAULT_SETTINGS: UserSettings = {
  focus_minutes: 25,
  short_break_minutes: 5,
  long_break_minutes: 15,
  daily_goal_sessions: 6,
  sound_enabled: true,
  dark_mode: true,
  theme_name: 'Violet',
};

type SyncOperation =
  | {
      id: string;
      type: 'upsert_settings';
      dedupeKey: 'settings';
      payload: { settings: UserSettings; updated_at: string };
      createdAt: string;
    }
  | {
      id: string;
      type: 'insert_session';
      dedupeKey: string;
      payload: { session: PomodoroSession };
      createdAt: string;
    }
  | {
      id: string;
      type: 'insert_task';
      dedupeKey: string;
      payload: { task: Task };
      createdAt: string;
    }
  | {
      id: string;
      type: 'update_task_status';
      dedupeKey: string;
      payload: { taskId: string; status: TaskStatus; completed_at: string | null };
      createdAt: string;
    }
  | {
      id: string;
      type: 'increment_task_pomodoro';
      dedupeKey: string;
      payload: { taskId: string; completed_pomodoros: number };
      createdAt: string;
    };

function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `ff_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function isOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

function getLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function getCurrentUserId(): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  if (!isOnline()) {
    return authService.getCachedSession()?.userId ?? null;
  }
  try {
    const { data, error } = await supabase.auth.getSession();
    if (!error && data.session?.user?.id) {
      return data.session.user.id;
    }
  } catch {
    // Fallback to cached session when offline
  }
  return authService.getCachedSession()?.userId ?? null;
}

function readSyncQueue(): SyncOperation[] {
  const raw = localStorage.getItem(SYNC_QUEUE_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SyncOperation[]) : [];
  } catch {
    return [];
  }
}

function writeSyncQueue(queue: SyncOperation[]): void {
  if (queue.length === 0) {
    localStorage.removeItem(SYNC_QUEUE_STORAGE_KEY);
  } else {
    localStorage.setItem(SYNC_QUEUE_STORAGE_KEY, JSON.stringify(queue));
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('focusflow:sync-queue-changed', {
        detail: { pendingCount: queue.length },
      })
    );
  }
}

/**
 * Ajoute une opération à la file de synchronisation hors-ligne avec déduplication par `dedupeKey`.
 * Si une tâche a été créée hors-ligne et modifiée avant synchro, fusionne directement
 * les champs (`status`, `completed_at`, `completed_pomodoros`) dans le `insert_task` en attente.
 */
function enqueueSyncOperation(op: SyncOperation): void {
  const queue = readSyncQueue();

  // Merge updates into a pending insert_task if that task was created offline
  if (op.type === 'update_task_status') {
    const insertIdx = queue.findIndex(
      (item) => item.type === 'insert_task' && item.payload.task.id === op.payload.taskId
    );
    if (insertIdx !== -1) {
      const target = queue[insertIdx];
      if (target.type === 'insert_task') {
        target.payload.task = {
          ...target.payload.task,
          status: op.payload.status,
          completed_at: op.payload.completed_at,
        };
        const filtered = queue.filter(
          (item) => !(item.type === 'update_task_status' && item.dedupeKey === op.dedupeKey)
        );
        writeSyncQueue(filtered);
        return;
      }
    }
  }

  if (op.type === 'increment_task_pomodoro') {
    const insertIdx = queue.findIndex(
      (item) => item.type === 'insert_task' && item.payload.task.id === op.payload.taskId
    );
    if (insertIdx !== -1) {
      const target = queue[insertIdx];
      if (target.type === 'insert_task') {
        target.payload.task = {
          ...target.payload.task,
          completed_pomodoros: op.payload.completed_pomodoros,
        };
        const filtered = queue.filter(
          (item) => !(item.type === 'increment_task_pomodoro' && item.dedupeKey === op.dedupeKey)
        );
        writeSyncQueue(filtered);
        return;
      }
    }
  }

  const existingIdx = queue.findIndex((item) => item.dedupeKey === op.dedupeKey);
  if (existingIdx !== -1) {
    queue[existingIdx] = op;
  } else {
    queue.push(op);
  }
  writeSyncQueue(queue);
  if (isOnline()) {
    scheduleRetryFlush();
  }
}

function getErrorInfo(error: unknown): { code: string; status: number; message: string } {
  if (!error || typeof error !== 'object') {
    return { code: '', status: 0, message: String(error ?? '') };
  }
  const obj = error as Record<string, unknown>;
  const code = String(obj.code ?? '');
  const status = typeof obj.status === 'number' ? obj.status : Number(obj.statusCode ?? 0) || 0;
  const message = String(obj.message ?? obj.details ?? obj.hint ?? '');
  return { code, status, message };
}

function isJwtAuthError(error: unknown): boolean {
  const { code, status, message } = getErrorInfo(error);
  const lower = `${code} ${message}`.toLowerCase();
  return (
    status === 401 ||
    code === 'PGRST301' ||
    code === 'PGRST302' ||
    lower.includes('jwt') ||
    lower.includes('expired') ||
    lower.includes('invalid token') ||
    lower.includes('unauthorized')
  );
}

function isSupabaseFailureRetryable(error: unknown): boolean {
  if (!isOnline() || isLikelyNetworkError(error)) return true;
  if (isJwtAuthError(error)) return true;
  const { code, status } = getErrorInfo(error);
  if (!code && status === 0) return true;
  if (status === 408 || status === 429 || status >= 500) return true;
  return false;
}

const RETRY_DELAYS_MS = [2000, 5000, 10000, 20000, 30000];
let inFlightFlush: Promise<number> | null = null;
let retryTimerId: ReturnType<typeof setTimeout> | null = null;
let retryAttempt = 0;
let onlineListenerRegistered = false;

function clearRetryTimer(): void {
  if (retryTimerId !== null) {
    clearTimeout(retryTimerId);
    retryTimerId = null;
  }
}

function scheduleRetryFlush(resetBackoff = false): void {
  if (typeof window === 'undefined' || !isOnline()) return;
  if (resetBackoff) {
    retryAttempt = 0;
  }
  clearRetryTimer();
  const delay = RETRY_DELAYS_MS[Math.min(retryAttempt, RETRY_DELAYS_MS.length - 1)];
  retryAttempt = Math.min(retryAttempt + 1, RETRY_DELAYS_MS.length - 1);
  retryTimerId = setTimeout(() => {
    retryTimerId = null;
    if (readSyncQueue().length > 0 && isOnline()) {
      void metricsService.flushSyncQueue();
    }
  }, delay);
}

function readLocalSessions(): PomodoroSession[] {
  const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PomodoroSession[]) : [];
  } catch {
    return [];
  }
}

function writeLocalSessions(sessions: PomodoroSession[]): void {
  localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
}

function readLocalTasks(): Task[] {
  const raw = localStorage.getItem(TASKS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Task[]) : [];
  } catch {
    return [];
  }
}

function writeLocalTasks(tasks: Task[]): void {
  localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
}

function readLocalSettings(): UserSettings {
  const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return sanitizeSettings(parsed);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function writeLocalSettings(settings: UserSettings): void {
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}

function readCachedAIInsights(): AIInsights | null {
  if (typeof localStorage === 'undefined') return null;
  const raw = localStorage.getItem(AI_INSIGHTS_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AIInsights>;
    if (
      parsed &&
      typeof parsed.regularityBody === 'string' &&
      typeof parsed.tasksBody === 'string' &&
      typeof parsed.recommendationBody === 'string'
    ) {
      return parsed as AIInsights;
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedAIInsights(insights: AIInsights): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(AI_INSIGHTS_STORAGE_KEY, JSON.stringify(insights));
  } catch {
    // Ignore quota errors
  }
}

function calculateStreak(sessions: PomodoroSession[]): number {
  const completedFocusDays = new Set<string>();
  for (const s of sessions) {
    if (s.session_type === 'focus' && s.status === 'completed') {
      completedFocusDays.add(getLocalDateKey(new Date(s.completed_at)));
    }
  }

  const cursor = new Date();
  const todayKey = getLocalDateKey(cursor);
  if (!completedFocusDays.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  while (completedFocusDays.has(getLocalDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function formatFrenchShortDate(date: Date): string {
  const days = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];
  const months = [
    'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin',
    'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc',
  ];
  return `${days[date.getDay()]} ${date.getDate()} ${months[date.getMonth()]}`;
}

function formatAxisDate(date: Date): string {
  const months = [
    'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin',
    'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc',
  ];
  return `${date.getDate()} ${months[date.getMonth()]}`;
}

function computeDeltaPercent(current: number, previous: number): number {
  if (previous === 0) {
    return current > 0 ? 100 : 0;
  }
  return Math.round(((current - previous) / previous) * 100);
}

interface AnalyticsSummaryPayload {
  totalFocusSessions: number;
  completedFocusSessions: number;
  skippedOrResetSessions: number;
  successRatePercent: number;
  totalFocusHours: number;
  currentStreakDays: number;
  activeDaysLast14: number;
  peakHourWindow: string;
  completedTasksCount: number;
  abandonedTasksCount: number;
  pendingTasksCount: number;
  taskCompletionRatePercent: number;
  estimatedVsCompletedRatio: number;
  avgEstimatedCompleted: number;
  avgActualCompleted: number;
  avgEstimatedAbandoned: number;
}

/**
 * Agrège de façon 100 % déterministe les sessions et tâches locales en 16 métriques anonymes.
 * Garantit la confidentialité (Privacy-by-Design) : aucun texte libre ne transite vers Gemini.
 */
function computeAnalyticsSummary(
  sessions: PomodoroSession[],
  tasks: Task[]
): AnalyticsSummaryPayload {
  const focusSessions = sessions.filter((s) => s.session_type === 'focus');
  const completedFocus = focusSessions.filter((s) => s.status === 'completed');
  const skippedOrReset = focusSessions.filter((s) => s.status !== 'completed');

  const totalFocusMinutes = Math.round(
    focusSessions.reduce((sum, s) => sum + s.actual_seconds, 0) / 60
  );
  const totalFocusHours = Number((totalFocusMinutes / 60).toFixed(1));

  const successRatePercent =
    focusSessions.length > 0
      ? Math.round((completedFocus.length / focusSessions.length) * 100)
      : 0;

  const now = new Date();
  const cutoff14 = new Date(now);
  cutoff14.setDate(now.getDate() - 13);
  cutoff14.setHours(0, 0, 0, 0);
  const activeDayKeys = new Set<string>();
  for (const s of completedFocus) {
    const d = new Date(s.completed_at);
    if (d.getTime() >= cutoff14.getTime()) {
      activeDayKeys.add(getLocalDateKey(d));
    }
  }

  const bucketMinutes = new Map<number, number>();
  for (const s of completedFocus) {
    const hour = new Date(s.completed_at).getHours();
    const bucket = Math.floor(hour / 2) * 2;
    bucketMinutes.set(bucket, (bucketMinutes.get(bucket) ?? 0) + s.actual_seconds);
  }
  let peakStartHour = 10;
  let maxBucketSec = -1;
  for (const [b, sec] of bucketMinutes.entries()) {
    if (sec > maxBucketSec) {
      maxBucketSec = sec;
      peakStartHour = b;
    }
  }
  const peakHourWindow = `${String(peakStartHour).padStart(2, '0')}h–${String(
    Math.min(23, peakStartHour + 2)
  ).padStart(2, '0')}h`;

  const completedTasks = tasks.filter((t) => t.status === 'completed');
  const abandonedTasks = tasks.filter((t) => t.status === 'abandoned');
  const pendingTasks = tasks.filter((t) => t.status === 'pending');

  const finishedCount = completedTasks.length + abandonedTasks.length;
  const taskCompletionRatePercent =
    finishedCount > 0 ? Math.round((completedTasks.length / finishedCount) * 100) : 0;

  const estSumCompleted = completedTasks.reduce(
    (sum, t) => sum + Math.max(1, t.estimated_pomodoros),
    0
  );
  const realSumCompleted = completedTasks.reduce(
    (sum, t) => sum + t.completed_pomodoros,
    0
  );
  const estimatedVsCompletedRatio =
    estSumCompleted > 0 ? Number((realSumCompleted / estSumCompleted).toFixed(2)) : 1;

  const avgEstimatedCompleted =
    completedTasks.length > 0
      ? Number((estSumCompleted / completedTasks.length).toFixed(1))
      : 0;
  const avgActualCompleted =
    completedTasks.length > 0
      ? Number((realSumCompleted / completedTasks.length).toFixed(1))
      : 0;
  const avgEstimatedAbandoned =
    abandonedTasks.length > 0
      ? Number(
          (
            abandonedTasks.reduce((sum, t) => sum + t.estimated_pomodoros, 0) /
            abandonedTasks.length
          ).toFixed(1)
        )
      : 0;

  return {
    totalFocusSessions: focusSessions.length,
    completedFocusSessions: completedFocus.length,
    skippedOrResetSessions: skippedOrReset.length,
    successRatePercent,
    totalFocusHours,
    currentStreakDays: calculateStreak(sessions),
    activeDaysLast14: activeDayKeys.size,
    peakHourWindow,
    completedTasksCount: completedTasks.length,
    abandonedTasksCount: abandonedTasks.length,
    pendingTasksCount: pendingTasks.length,
    taskCompletionRatePercent,
    estimatedVsCompletedRatio,
    avgEstimatedCompleted,
    avgActualCompleted,
    avgEstimatedAbandoned,
  };
}

function formatAvgBlocks(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace('.', ',');
}

/**
 * Moteur de coaching local déterministe (utilisé hors-ligne ou en cas de coupure réseau).
 * Reproduit la même structure en 3 axes que Gemini, avec explication pédagogique du ratio réel/estimé.
 */
function buildLocalAIInsights(summary: AnalyticsSummaryPayload): AIInsights {
  const regularityTitle =
    summary.currentStreakDays >= 5
      ? `Série solide de ${summary.currentStreakDays} jours`
      : `Activité sur ${summary.activeDaysLast14}/14 jours`;

  const regularityBody = `Vous maintenez ${summary.successRatePercent}% de sessions menées à terme (${summary.completedFocusSessions} réussies pour ${summary.totalFocusHours}h cumulées). Votre créneau le plus productif se situe entre ${summary.peakHourWindow}.`;

  let tasksTitle = 'Équilibre des tâches';
  let tasksBody = '';
  if (summary.completedTasksCount + summary.abandonedTasksCount === 0) {
    tasksTitle = 'Aucune tâche clôturée';
    tasksBody =
      'Associez vos tâches actives au minuteur pour comparer le nombre de Pomodoros prévus au temps réellement passé.';
  } else {
    const ratioPct = Math.round(summary.estimatedVsCompletedRatio * 100);
    const actualStr = formatAvgBlocks(summary.avgActualCompleted);
    const estStr = formatAvgBlocks(summary.avgEstimatedCompleted);
    const precisionLabel =
      summary.estimatedVsCompletedRatio > 1.15
        ? 'vous passez un peu plus de temps que prévu sur chaque tâche'
        : summary.estimatedVsCompletedRatio < 0.85
        ? 'vous finissez plus vite que vos prévisions'
        : 'vos estimations collent très bien à la réalité';
    tasksTitle = `${summary.taskCompletionRatePercent}% de tâches abouties`;
    tasksBody = `${summary.completedTasksCount} complétée(s) et ${summary.abandonedTasksCount} abandonnée(s). En moyenne, vous réalisez ${actualStr} Pomodoro(s) par tâche pour ${estStr} prévu(s) (soit ${ratioPct}% du temps estimé) : ${precisionLabel}.`;
  }

  let recommendationTitle = 'Action prioritaire';
  let recommendationBody = '';
  if (
    summary.abandonedTasksCount > 0 &&
    summary.avgEstimatedAbandoned > summary.avgEstimatedCompleted + 0.5
  ) {
    recommendationTitle = 'Découpez les gros chantiers';
    recommendationBody = `Vos tâches abandonnées visent en moyenne ${formatAvgBlocks(
      summary.avgEstimatedAbandoned
    )} Pomodoro(s) contre ${formatAvgBlocks(
      summary.avgEstimatedCompleted
    )} pour celles réussies. Limitez chaque tâche à 1–2 blocs et planifiez-la sur votre créneau pic (${summary.peakHourWindow}).`;
  } else if (summary.successRatePercent < 80) {
    recommendationTitle = 'Sécurisez vos blocs';
    recommendationBody = `Avec ${summary.skippedOrResetSessions} sessions interrompues, essayez de placer vos tâches complexes sur ${summary.peakHourWindow} et activez une durée focus légèrement plus courte si besoin.`;
  } else {
    recommendationTitle = `Capitalisez sur ${summary.peakHourWindow}`;
    recommendationBody = `Votre régularité est excellente (${summary.successRatePercent}% de réussite). Bloquez vos ${Math.max(
      1,
      summary.pendingTasksCount
    )} tâche(s) en attente dès ${summary.peakHourWindow} pour valider votre objectif quotidien sans surcharge.`;
  }

  return {
    regularityTitle,
    regularityBody,
    tasksTitle,
    tasksBody,
    recommendationTitle,
    recommendationBody,
    source: 'local',
    generatedAt: new Date().toISOString(),
  };
}

function buildTaskHistory(tasks: Task[], period: HistoryPeriod): Task[] {
  const now = new Date();
  now.setHours(23, 59, 59, 999);

  const daysCount =
    period === '7d' ? 7 : period === '30d' ? 30 : period === '12m' ? 365 : 9999;

  const cutoff = new Date(now);
  if (daysCount < 9999) {
    cutoff.setDate(now.getDate() - (daysCount - 1));
    cutoff.setHours(0, 0, 0, 0);
  } else {
    cutoff.setFullYear(2000, 0, 1);
    cutoff.setHours(0, 0, 0, 0);
  }

  return tasks
    .filter((t) => {
      if (t.status !== 'completed' && t.status !== 'abandoned') return false;
      const refTime = new Date(t.completed_at ?? t.created_at).getTime();
      return refTime >= cutoff.getTime();
    })
    .sort((a, b) => {
      const ta = new Date(a.completed_at ?? a.created_at).getTime();
      const tb = new Date(b.completed_at ?? b.created_at).getTime();
      return tb - ta;
    });
}

function buildStatsOverview(
  sessions: PomodoroSession[],
  settings: UserSettings,
  period: StatsPeriod
): StatsOverview {
  const now = new Date();
  const todayKey = getLocalDateKey(now);

  const startOfPeriod = new Date(now);
  startOfPeriod.setHours(0, 0, 0, 0);
  if (period === 'week') {
    startOfPeriod.setDate(now.getDate() - 6);
  } else if (period === 'month') {
    startOfPeriod.setDate(now.getDate() - 29);
  } else if (period === 'year') {
    startOfPeriod.setFullYear(now.getFullYear() - 1);
  }

  const filtered = sessions.filter((s) => {
    const d = new Date(s.completed_at);
    if (period === 'day') {
      return getLocalDateKey(d) === todayKey;
    }
    return d.getTime() >= startOfPeriod.getTime();
  });

  const focusSessions = filtered.filter((s) => s.session_type === 'focus');
  const breakSessions = filtered.filter((s) => s.session_type !== 'focus');

  const completedSessions = focusSessions.filter((s) => s.status === 'completed').length;
  const focusedSeconds = focusSessions.reduce((sum, s) => sum + s.actual_seconds, 0);
  const breakSeconds = breakSessions.reduce((sum, s) => sum + s.actual_seconds, 0);

  const successRate =
    focusSessions.length > 0
      ? Math.round((completedSessions / focusSessions.length) * 100)
      : 0;

  const totalActiveSeconds = focusedSeconds + breakSeconds;
  const focusPercentage =
    totalActiveSeconds > 0 ? Math.round((focusedSeconds / totalActiveSeconds) * 100) : 100;
  const breakPercentage = totalActiveSeconds > 0 ? 100 - focusPercentage : 0;

  const todayCompletedSessions = sessions.filter(
    (s) =>
      s.session_type === 'focus' &&
      s.status === 'completed' &&
      getLocalDateKey(new Date(s.completed_at)) === todayKey
  ).length;

  let progressionBars: StatsBarPoint[] = [];

  if (period === 'day') {
    const hourMap = new Map<number, number>();
    for (let h = 8; h <= 20; h++) hourMap.set(h, 0);
    for (const s of focusSessions) {
      const h = new Date(s.completed_at).getHours();
      const clamped = Math.max(8, Math.min(20, h));
      hourMap.set(clamped, (hourMap.get(clamped) ?? 0) + Math.round(s.actual_seconds / 60));
    }
    progressionBars = Array.from(hourMap.entries()).map(([h, minutes]) => ({
      label: `${String(h).padStart(2, '0')}h`,
      minutes,
    }));
  } else if (period === 'week') {
    const daysShort = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(now);
      d.setDate(now.getDate() - offset);
      const key = getLocalDateKey(d);
      const mins = focusSessions
        .filter((s) => getLocalDateKey(new Date(s.completed_at)) === key)
        .reduce((sum, s) => sum + Math.round(s.actual_seconds / 60), 0);
      progressionBars.push({
        label: daysShort[d.getDay()],
        minutes: mins,
      });
    }
  } else if (period === 'month') {
    for (let i = 9; i >= 0; i--) {
      const end = new Date(now);
      end.setDate(now.getDate() - i * 3);
      const start = new Date(end);
      start.setDate(end.getDate() - 2);
      start.setHours(0, 0, 0, 0);
      end.setHours(23, 59, 59, 999);
      const mins = focusSessions
        .filter((s) => {
          const t = new Date(s.completed_at).getTime();
          return t >= start.getTime() && t <= end.getTime();
        })
        .reduce((sum, s) => sum + Math.round(s.actual_seconds / 60), 0);
      progressionBars.push({
        label: `${end.getDate()}/${end.getMonth() + 1}`,
        minutes: mins,
      });
    }
  } else {
    const monthsShort = [
      'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin',
      'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc',
    ];
    for (let mOffset = 11; mOffset >= 0; mOffset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - mOffset, 1);
      const mins = focusSessions
        .filter((s) => {
          const sd = new Date(s.completed_at);
          return sd.getFullYear() === d.getFullYear() && sd.getMonth() === d.getMonth();
        })
        .reduce((sum, s) => sum + Math.round(s.actual_seconds / 60), 0);
      progressionBars.push({
        label: monthsShort[d.getMonth()],
        minutes: mins,
      });
    }
  }

  return {
    completedSessions,
    focusedSeconds,
    successRate,
    currentStreak: calculateStreak(sessions),
    dailyGoalSessions: settings.daily_goal_sessions,
    todayCompletedSessions,
    focusPercentage,
    breakPercentage,
    progressionBars,
  };
}

function buildHistoryOverview(
  sessions: PomodoroSession[],
  period: HistoryPeriod
): HistoryOverview {
  const now = new Date();
  now.setHours(23, 59, 59, 999);

  const daysCount =
    period === '7d' ? 7 : period === '30d' ? 30 : period === '12m' ? 365 : 9999;

  const cutoff = new Date(now);
  if (daysCount < 9999) {
    cutoff.setDate(now.getDate() - (daysCount - 1));
    cutoff.setHours(0, 0, 0, 0);
  } else {
    cutoff.setFullYear(2000, 0, 1);
    cutoff.setHours(0, 0, 0, 0);
  }

  const prevCutoff = new Date(cutoff);
  if (daysCount < 9999) {
    prevCutoff.setDate(cutoff.getDate() - daysCount);
    prevCutoff.setHours(0, 0, 0, 0);
  }

  const focusSessions = sessions.filter((s) => s.session_type === 'focus');
  const inPeriod = focusSessions.filter(
    (s) => new Date(s.completed_at).getTime() >= cutoff.getTime()
  );

  let baselineCurrSessions = inPeriod;
  let inPrevPeriod: PomodoroSession[] = [];

  if (daysCount < 9999) {
    inPrevPeriod = focusSessions.filter((s) => {
      const t = new Date(s.completed_at).getTime();
      return t >= prevCutoff.getTime() && t < cutoff.getTime();
    });
  } else if (inPeriod.length > 0) {
    const timestamps = inPeriod.map((s) => new Date(s.completed_at).getTime());
    const minT = Math.min(...timestamps);
    const maxT = Math.max(...timestamps);
    if (maxT - minT >= 24 * 60 * 60 * 1000) {
      const midT = minT + (maxT - minT) / 2;
      baselineCurrSessions = inPeriod.filter(
        (s) => new Date(s.completed_at).getTime() >= midT
      );
      inPrevPeriod = inPeriod.filter(
        (s) => new Date(s.completed_at).getTime() < midT
      );
    }
  }

  const totalSessions = inPeriod.filter((s) => s.status === 'completed').length;
  const totalFocusedSeconds = inPeriod.reduce((sum, s) => sum + s.actual_seconds, 0);
  const successRate =
    inPeriod.length > 0 ? Math.round((totalSessions / inPeriod.length) * 100) : 0;

  const currBaselineCompleted = baselineCurrSessions.filter(
    (s) => s.status === 'completed'
  ).length;
  const currBaselineSeconds = baselineCurrSessions.reduce(
    (sum, s) => sum + s.actual_seconds,
    0
  );
  const currBaselineRate =
    baselineCurrSessions.length > 0
      ? Math.round((currBaselineCompleted / baselineCurrSessions.length) * 100)
      : 0;

  const prevTotalSessions = inPrevPeriod.filter((s) => s.status === 'completed').length;
  const prevTotalFocusedSeconds = inPrevPeriod.reduce(
    (sum, s) => sum + s.actual_seconds,
    0
  );
  const prevSuccessRate =
    inPrevPeriod.length > 0
      ? Math.round((prevTotalSessions / inPrevPeriod.length) * 100)
      : 0;

  const hasPreviousData = inPrevPeriod.length > 0;

  const sessionsDeltaPercent = computeDeltaPercent(
    currBaselineCompleted,
    prevTotalSessions
  );
  const focusedDeltaPercent = computeDeltaPercent(
    currBaselineSeconds,
    prevTotalFocusedSeconds
  );
  const successRateDeltaPercent = currBaselineRate - prevSuccessRate;

  const chartPoints: HistoryPoint[] = [];
  const dailySecondsMap = new Map<string, { date: Date; seconds: number }>();

  if (period === '7d' || period === '30d') {
    const spanDays = period === '7d' ? 7 : 30;
    for (let offset = spanDays - 1; offset >= 0; offset--) {
      const d = new Date(now);
      d.setDate(now.getDate() - offset);
      const key = getLocalDateKey(d);
      const daySec = inPeriod
        .filter((s) => getLocalDateKey(new Date(s.completed_at)) === key)
        .reduce((sum, s) => sum + s.actual_seconds, 0);

      dailySecondsMap.set(key, { date: d, seconds: daySec });
      chartPoints.push({
        dateKey: key,
        label: formatAxisDate(d),
        tooltipDate: formatFrenchShortDate(d),
        minutes: Math.round(daySec / 60),
      });
    }
  } else if (period === '12m') {
    const monthsShort = [
      'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin',
      'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc',
    ];
    for (let mOffset = 11; mOffset >= 0; mOffset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - mOffset, 1);
      const monthSessions = inPeriod.filter((s) => {
        const sd = new Date(s.completed_at);
        return sd.getFullYear() === d.getFullYear() && sd.getMonth() === d.getMonth();
      });
      const monthSec = monthSessions.reduce((sum, s) => sum + s.actual_seconds, 0);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

      chartPoints.push({
        dateKey: key,
        label: `${monthsShort[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`,
        tooltipDate: `${monthsShort[d.getMonth()]} ${d.getFullYear()}`,
        minutes: Math.round(monthSec / 60),
      });
    }

    for (const s of inPeriod) {
      const d = new Date(s.completed_at);
      const key = getLocalDateKey(d);
      const prev = dailySecondsMap.get(key);
      dailySecondsMap.set(key, {
        date: prev?.date ?? new Date(d.getFullYear(), d.getMonth(), d.getDate()),
        seconds: (prev?.seconds ?? 0) + s.actual_seconds,
      });
    }
  } else {
    for (const s of inPeriod) {
      const d = new Date(s.completed_at);
      const key = getLocalDateKey(d);
      const prev = dailySecondsMap.get(key);
      dailySecondsMap.set(key, {
        date: prev?.date ?? new Date(d.getFullYear(), d.getMonth(), d.getDate()),
        seconds: (prev?.seconds ?? 0) + s.actual_seconds,
      });
    }

    const sortedKeys = Array.from(dailySecondsMap.keys()).sort();
    for (const key of sortedKeys) {
      const entry = dailySecondsMap.get(key)!;
      chartPoints.push({
        dateKey: key,
        label: formatAxisDate(entry.date),
        tooltipDate: formatFrenchShortDate(entry.date),
        minutes: Math.round(entry.seconds / 60),
      });
    }
  }

  const topDays: TopDay[] = Array.from(dailySecondsMap.values())
    .filter((item) => item.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, 3)
    .map((item) => ({
      dateLabel: formatFrenchShortDate(item.date),
      minutes: Math.round(item.seconds / 60),
    }));

  return {
    totalSessions,
    totalFocusedSeconds,
    successRate,
    prevTotalSessions,
    prevTotalFocusedSeconds,
    prevSuccessRate,
    hasPreviousData,
    sessionsDeltaPercent,
    focusedDeltaPercent,
    successRateDeltaPercent,
    chartPoints,
    topDays,
  };
}

export const metricsService = {
  getCachedSettings(): UserSettings {
    return readLocalSettings();
  },

  getCachedSessions(): PomodoroSession[] {
    return readLocalSessions();
  },

  getCachedTasks(): Task[] {
    return readLocalTasks();
  },

  getCachedTaskHistory(period: HistoryPeriod): Task[] {
    return buildTaskHistory(readLocalTasks(), period);
  },

  getCachedStatsOverview(period: StatsPeriod): StatsOverview {
    return buildStatsOverview(readLocalSessions(), readLocalSettings(), period);
  },

  getCachedHistoryOverview(period: HistoryPeriod): HistoryOverview {
    return buildHistoryOverview(readLocalSessions(), period);
  },

  getCachedAIInsights(): AIInsights | null {
    return readCachedAIInsights();
  },

  getPendingSyncCount(): number {
    return readSyncQueue().length;
  },

  subscribeToRemoteChanges(userId: string, onChange: () => void): () => void {
    const client = supabase;
    if (!isSupabaseConfigured || !client || !userId) {
      return () => {};
    }

    try {
      const channel = client
        .channel(`focusflow-sync-${userId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'tasks', filter: `user_id=eq.${userId}` },
          () => onChange()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'sessions', filter: `user_id=eq.${userId}` },
          () => onChange()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'user_settings', filter: `user_id=eq.${userId}` },
          () => onChange()
        )
        .subscribe();

      return () => {
        void client.removeChannel(channel);
      };
    } catch {
      return () => {};
    }
  },

  /**
   * Vide séquentiellement la file de mutations hors-ligne vers Supabase.
   * - Dédupliqué via `inFlightFlush` pour éviter les envois concurrents.
   * - Tente un rafraîchissement JWT unique en cas d'erreur d'authentification en cours de route.
   * - Traite le code PostgreSQL `23505` (doublon sur insert idempotent) comme un succès.
   * - Préserve les nouvelles opérations ajoutées pendant l'exécution du flush.
   */
  async flushSyncQueue(): Promise<number> {
    if (inFlightFlush) {
      return inFlightFlush;
    }

    inFlightFlush = (async () => {
      const client = supabase;
      if (!isSupabaseConfigured || !client || !isOnline()) {
        return readSyncQueue().length;
      }

      const initialQueue = readSyncQueue();
      if (initialQueue.length === 0) {
        clearRetryTimer();
        retryAttempt = 0;
        return 0;
      }

      await authService.ensureFreshSession();

      const userId = await getCurrentUserId();
      if (!userId) {
        scheduleRetryFlush();
        return readSyncQueue().length;
      }

      const queue = readSyncQueue();
      if (queue.length === 0) {
        clearRetryTimer();
        retryAttempt = 0;
        return 0;
      }

      const executeOp = async (op: SyncOperation): Promise<{ error: unknown }> => {
        if (op.type === 'upsert_settings') {
          const res = await client.from('user_settings').upsert({
            user_id: userId,
            ...op.payload.settings,
            updated_at: op.payload.updated_at,
          });
          return { error: res.error };
        }
        if (op.type === 'insert_session') {
          const s = op.payload.session;
          const insertPayload: Record<string, unknown> = {
            user_id: userId,
            task_id: s.task_id ?? null,
            session_type: s.session_type,
            planned_minutes: s.planned_minutes,
            actual_seconds: s.actual_seconds,
            status: s.status,
            completed_at: s.completed_at,
          };
          if (isUuid(s.id)) {
            insertPayload.id = s.id;
          }
          const res = await client.from('sessions').insert(insertPayload);
          return { error: res.error };
        }
        if (op.type === 'insert_task') {
          const t = op.payload.task;
          const res = await client.from('tasks').insert({
            id: t.id,
            user_id: userId,
            title: t.title,
            estimated_pomodoros: t.estimated_pomodoros,
            completed_pomodoros: t.completed_pomodoros,
            status: t.status,
            created_at: t.created_at,
            completed_at: t.completed_at ?? null,
          });
          return { error: res.error };
        }
        if (op.type === 'update_task_status') {
          const res = await client
            .from('tasks')
            .update({
              status: op.payload.status,
              completed_at: op.payload.completed_at,
            })
            .eq('id', op.payload.taskId)
            .eq('user_id', userId);
          return { error: res.error };
        }
        const res = await client
          .from('tasks')
          .update({
            completed_pomodoros: op.payload.completed_pomodoros,
          })
          .eq('id', op.payload.taskId)
          .eq('user_id', userId);
        return { error: res.error };
      };

      const remaining: SyncOperation[] = [];
      let networkFailed = false;
      let syncedAny = false;
      let refreshedMidFlush = false;

      for (let i = 0; i < queue.length; i++) {
        const op = queue[i];
        if (networkFailed) {
          remaining.push(op);
          continue;
        }

        try {
          let { error } = await executeOp(op);

          if (error && isJwtAuthError(error) && !refreshedMidFlush) {
            refreshedMidFlush = true;
            const refreshed = await authService.ensureFreshSession(true);
            if (refreshed) {
              ({ error } = await executeOp(op));
            }
          }

          if (error) {
            const { code } = getErrorInfo(error);
            const isDuplicate =
              (op.type === 'insert_session' || op.type === 'insert_task') &&
              code === '23505';
            if (isDuplicate) {
              syncedAny = true;
            } else if (isSupabaseFailureRetryable(error)) {
              networkFailed = true;
              remaining.push(op);
            }
          } else {
            syncedAny = true;
          }
        } catch (err) {
          if (isSupabaseFailureRetryable(err)) {
            networkFailed = true;
            remaining.push(op);
          }
        }
      }

      // Preserve any operations added concurrently during flush
      const latestQueue = readSyncQueue();
      const processedIds = new Set(queue.map((q) => q.id));
      const newlyAdded = latestQueue.filter((q) => !processedIds.has(q.id));
      const finalQueue = [...remaining, ...newlyAdded];
      writeSyncQueue(finalQueue);

      if (finalQueue.length === 0) {
        clearRetryTimer();
        retryAttempt = 0;
      } else if (isOnline()) {
        scheduleRetryFlush();
      }

      if (syncedAny && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('focusflow:remote-synced'));
      }

      return finalQueue.length;
    })().finally(() => {
      inFlightFlush = null;
    });

    return inFlightFlush;
  },

  async getSettings(): Promise<UserSettings> {
    await this.flushSyncQueue();
    const hasPendingSettings = readSyncQueue().some((op) => op.type === 'upsert_settings');
    if (hasPendingSettings) {
      return readLocalSettings();
    }

    const client = supabase;
    const userId = await getCurrentUserId();
    if (userId && client && isOnline()) {
      await authService.ensureFreshSession();
      try {
        const fetchSettings = () =>
          client
            .from('user_settings')
            .select('*')
            .eq('user_id', userId)
            .maybeSingle();

        let { data, error } = await fetchSettings();
        if (error && isJwtAuthError(error)) {
          const refreshed = await authService.ensureFreshSession(true);
          if (refreshed) {
            ({ data, error } = await fetchSettings());
          }
        }

        if (!error && data) {
          const merged = sanitizeSettings(data as Partial<UserSettings>);
          writeLocalSettings(merged);
          return merged;
        }

        if (!error && !data) {
          const defaults = { ...DEFAULT_SETTINGS };
          const updatedAt = new Date().toISOString();
          writeLocalSettings(defaults);
          const { error: upsertErr } = await client.from('user_settings').upsert({
            user_id: userId,
            ...defaults,
            updated_at: updatedAt,
          });
          if (upsertErr && isSupabaseFailureRetryable(upsertErr)) {
            enqueueSyncOperation({
              id: generateId(),
              type: 'upsert_settings',
              dedupeKey: 'settings',
              payload: { settings: defaults, updated_at: updatedAt },
              createdAt: updatedAt,
            });
          }
          return defaults;
        }
      } catch {
        // Fallback to local settings on offline/fetch errors
      }
    }
    return readLocalSettings();
  },

  async updateSettings(partial: Partial<UserSettings>): Promise<UserSettings> {
    const current = readLocalSettings();
    const updated = sanitizeSettings({ ...current, ...partial });
    writeLocalSettings(updated);

    const client = supabase;
    const updatedAt = new Date().toISOString();
    const userId = await getCurrentUserId();
    if (userId && client) {
      if (!isOnline()) {
        enqueueSyncOperation({
          id: generateId(),
          type: 'upsert_settings',
          dedupeKey: 'settings',
          payload: { settings: updated, updated_at: updatedAt },
          createdAt: updatedAt,
        });
        return updated;
      }

      try {
        await authService.ensureFreshSession();
        const runUpsert = () =>
          client.from('user_settings').upsert({
            user_id: userId,
            ...updated,
            updated_at: updatedAt,
          });

        let { error } = await runUpsert();
        if (error && isJwtAuthError(error)) {
          const refreshed = await authService.ensureFreshSession(true);
          if (refreshed) {
            ({ error } = await runUpsert());
          }
        }
        if (error && isSupabaseFailureRetryable(error)) {
          enqueueSyncOperation({
            id: generateId(),
            type: 'upsert_settings',
            dedupeKey: 'settings',
            payload: { settings: updated, updated_at: updatedAt },
            createdAt: updatedAt,
          });
        }
      } catch (err) {
        if (isSupabaseFailureRetryable(err)) {
          enqueueSyncOperation({
            id: generateId(),
            type: 'upsert_settings',
            dedupeKey: 'settings',
            payload: { settings: updated, updated_at: updatedAt },
            createdAt: updatedAt,
          });
        }
      }
    }
    return updated;
  },

  async resetSettings(): Promise<UserSettings> {
    const defaults = { ...DEFAULT_SETTINGS };
    return this.updateSettings(defaults);
  },

  async getSessions(): Promise<PomodoroSession[]> {
    await this.flushSyncQueue();
    const hasPendingSessions = readSyncQueue().some((op) => op.type === 'insert_session');
    if (hasPendingSessions) {
      return readLocalSessions();
    }

    const client = supabase;
    const userId = await getCurrentUserId();
    if (userId && client && isOnline()) {
      await authService.ensureFreshSession();
      try {
        const fetchSessions = () =>
          client
            .from('sessions')
            .select('id, session_type, planned_minutes, actual_seconds, status, completed_at, task_id')
            .eq('user_id', userId)
            .order('completed_at', { ascending: true });

        let { data, error } = await fetchSessions();
        if (error && isJwtAuthError(error)) {
          const refreshed = await authService.ensureFreshSession(true);
          if (refreshed) {
            ({ data, error } = await fetchSessions());
          }
        }

        if (!error && data) {
          const rows = data as PomodoroSession[];
          writeLocalSessions(rows);
          return rows;
        }
      } catch {
        // Fallback to cached local sessions
      }
    }
    return readLocalSessions();
  },

  async recordSession(
    input: Omit<PomodoroSession, 'id' | 'completed_at'> & { completed_at?: string }
  ): Promise<PomodoroSession> {
    const sessions = readLocalSessions();
    const newSession: PomodoroSession = {
      id: generateId(),
      session_type: input.session_type,
      planned_minutes: input.planned_minutes,
      actual_seconds: Math.max(0, Math.round(input.actual_seconds)),
      status: input.status,
      completed_at: input.completed_at ?? new Date().toISOString(),
      task_id: input.task_id ?? null,
    };
    writeLocalSessions([...sessions, newSession]);

    const client = supabase;
    const userId = await getCurrentUserId();
    if (userId && client) {
      if (!isOnline()) {
        enqueueSyncOperation({
          id: generateId(),
          type: 'insert_session',
          dedupeKey: `session:${newSession.id}`,
          payload: { session: newSession },
          createdAt: new Date().toISOString(),
        });
        return newSession;
      }

      try {
        await authService.ensureFreshSession();
        const insertPayload: Record<string, unknown> = {
          user_id: userId,
          task_id: newSession.task_id ?? null,
          session_type: newSession.session_type,
          planned_minutes: newSession.planned_minutes,
          actual_seconds: newSession.actual_seconds,
          status: newSession.status,
          completed_at: newSession.completed_at,
        };
        if (isUuid(newSession.id)) {
          insertPayload.id = newSession.id;
        }

        const runInsert = () =>
          client
            .from('sessions')
            .insert(insertPayload)
            .select('id, session_type, planned_minutes, actual_seconds, status, completed_at, task_id')
            .single();

        let { data, error } = await runInsert();
        if (error && isJwtAuthError(error)) {
          const refreshed = await authService.ensureFreshSession(true);
          if (refreshed) {
            ({ data, error } = await runInsert());
          }
        }

        if (!error && data) {
          const saved = data as PomodoroSession;
          const updatedLocal = readLocalSessions().map((s) =>
            s.id === newSession.id ? saved : s
          );
          writeLocalSessions(updatedLocal);
          return saved;
        }

        if (error && isSupabaseFailureRetryable(error)) {
          enqueueSyncOperation({
            id: generateId(),
            type: 'insert_session',
            dedupeKey: `session:${newSession.id}`,
            payload: { session: newSession },
            createdAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        if (isSupabaseFailureRetryable(err)) {
          enqueueSyncOperation({
            id: generateId(),
            type: 'insert_session',
            dedupeKey: `session:${newSession.id}`,
            payload: { session: newSession },
            createdAt: new Date().toISOString(),
          });
        }
      }
    }
    return newSession;
  },

  async getTasks(): Promise<Task[]> {
    await this.flushSyncQueue();
    const hasPendingTasks = readSyncQueue().some(
      (op) =>
        op.type === 'insert_task' ||
        op.type === 'update_task_status' ||
        op.type === 'increment_task_pomodoro'
    );
    if (hasPendingTasks) {
      return readLocalTasks();
    }

    const client = supabase;
    const userId = await getCurrentUserId();
    if (userId && client && isOnline()) {
      await authService.ensureFreshSession();
      try {
        const fetchTasks = () =>
          client
            .from('tasks')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false });

        let { data, error } = await fetchTasks();
        if (error && isJwtAuthError(error)) {
          const refreshed = await authService.ensureFreshSession(true);
          if (refreshed) {
            ({ data, error } = await fetchTasks());
          }
        }

        if (!error && data) {
          const rows = data as Task[];
          writeLocalTasks(rows);
          return rows;
        }
      } catch {
        // Fallback to cached local tasks
      }
    }
    return readLocalTasks();
  },

  async createTask(title: string, estimatedPomodoros = 1): Promise<Task> {
    const trimmed = title.trim().slice(0, 80);
    const newTask: Task = {
      id: generateId(),
      title: trimmed || 'Nouvelle tâche',
      estimated_pomodoros: clampInt(estimatedPomodoros, 1, 99, 1),
      completed_pomodoros: 0,
      status: 'pending',
      created_at: new Date().toISOString(),
      completed_at: null,
    };

    const tasks = readLocalTasks();
    writeLocalTasks([newTask, ...tasks]);

    const client = supabase;
    const userId = await getCurrentUserId();
    if (userId && client) {
      if (!isOnline()) {
        enqueueSyncOperation({
          id: generateId(),
          type: 'insert_task',
          dedupeKey: `task_insert:${newTask.id}`,
          payload: { task: newTask },
          createdAt: new Date().toISOString(),
        });
        return newTask;
      }

      try {
        await authService.ensureFreshSession();
        const runInsertTask = () =>
          client
            .from('tasks')
            .insert({
              id: newTask.id,
              user_id: userId,
              title: newTask.title,
              estimated_pomodoros: newTask.estimated_pomodoros,
              completed_pomodoros: newTask.completed_pomodoros,
              status: newTask.status,
              created_at: newTask.created_at,
              completed_at: newTask.completed_at,
            })
            .select('*')
            .single();

        let { data, error } = await runInsertTask();
        if (error && isJwtAuthError(error)) {
          const refreshed = await authService.ensureFreshSession(true);
          if (refreshed) {
            ({ data, error } = await runInsertTask());
          }
        }

        if (!error && data) {
          const saved = data as Task;
          writeLocalTasks(
            readLocalTasks().map((t) => (t.id === newTask.id ? saved : t))
          );
          return saved;
        }

        if (error && isSupabaseFailureRetryable(error)) {
          enqueueSyncOperation({
            id: generateId(),
            type: 'insert_task',
            dedupeKey: `task_insert:${newTask.id}`,
            payload: { task: newTask },
            createdAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        if (isSupabaseFailureRetryable(err)) {
          enqueueSyncOperation({
            id: generateId(),
            type: 'insert_task',
            dedupeKey: `task_insert:${newTask.id}`,
            payload: { task: newTask },
            createdAt: new Date().toISOString(),
          });
        }
      }
    }
    return newTask;
  },

  async updateTaskStatus(id: string, status: TaskStatus): Promise<Task | null> {
    const completedAt = status === 'pending' ? null : new Date().toISOString();
    const tasks = readLocalTasks();
    let updatedTask: Task | null = null;
    const next = tasks.map((task) => {
      if (task.id !== id) return task;
      updatedTask = {
        ...task,
        status,
        completed_at: completedAt,
      };
      return updatedTask;
    });
    if (updatedTask) {
      writeLocalTasks(next);
    }

    const client = supabase;
    const userId = await getCurrentUserId();
    if (userId && client) {
      if (!isOnline()) {
        enqueueSyncOperation({
          id: generateId(),
          type: 'update_task_status',
          dedupeKey: `task_status:${id}`,
          payload: { taskId: id, status, completed_at: completedAt },
          createdAt: new Date().toISOString(),
        });
        return updatedTask;
      }

      try {
        await authService.ensureFreshSession();
        const runUpdateStatus = () =>
          client
            .from('tasks')
            .update({
              status,
              completed_at: completedAt,
            })
            .eq('id', id)
            .eq('user_id', userId)
            .select('*')
            .maybeSingle();

        let { data, error } = await runUpdateStatus();
        if (error && isJwtAuthError(error)) {
          const refreshed = await authService.ensureFreshSession(true);
          if (refreshed) {
            ({ data, error } = await runUpdateStatus());
          }
        }

        if (!error && data) {
          const saved = data as Task;
          writeLocalTasks(readLocalTasks().map((t) => (t.id === id ? saved : t)));
          return saved;
        }

        if (error && isSupabaseFailureRetryable(error)) {
          enqueueSyncOperation({
            id: generateId(),
            type: 'update_task_status',
            dedupeKey: `task_status:${id}`,
            payload: { taskId: id, status, completed_at: completedAt },
            createdAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        if (isSupabaseFailureRetryable(err)) {
          enqueueSyncOperation({
            id: generateId(),
            type: 'update_task_status',
            dedupeKey: `task_status:${id}`,
            payload: { taskId: id, status, completed_at: completedAt },
            createdAt: new Date().toISOString(),
          });
        }
      }
    }

    return updatedTask;
  },

  async incrementTaskPomodoro(id: string): Promise<Task | null> {
    const tasks = readLocalTasks();
    let updatedTask: Task | null = null;
    const next = tasks.map((task) => {
      if (task.id !== id) return task;
      updatedTask = {
        ...task,
        completed_pomodoros: task.completed_pomodoros + 1,
      };
      return updatedTask;
    });
    if (updatedTask) {
      writeLocalTasks(next);
    }

    const client = supabase;
    const userId = await getCurrentUserId();
    if (userId && client && updatedTask) {
      const nextCount = (updatedTask as Task).completed_pomodoros;
      if (!isOnline()) {
        enqueueSyncOperation({
          id: generateId(),
          type: 'increment_task_pomodoro',
          dedupeKey: `task_pomo:${id}`,
          payload: { taskId: id, completed_pomodoros: nextCount },
          createdAt: new Date().toISOString(),
        });
        return updatedTask;
      }

      try {
        await authService.ensureFreshSession();
        const runIncrement = () =>
          client
            .from('tasks')
            .update({
              completed_pomodoros: nextCount,
            })
            .eq('id', id)
            .eq('user_id', userId)
            .select('*')
            .maybeSingle();

        let { data, error } = await runIncrement();
        if (error && isJwtAuthError(error)) {
          const refreshed = await authService.ensureFreshSession(true);
          if (refreshed) {
            ({ data, error } = await runIncrement());
          }
        }

        if (!error && data) {
          const saved = data as Task;
          writeLocalTasks(readLocalTasks().map((t) => (t.id === id ? saved : t)));
          return saved;
        }

        if (error && isSupabaseFailureRetryable(error)) {
          enqueueSyncOperation({
            id: generateId(),
            type: 'increment_task_pomodoro',
            dedupeKey: `task_pomo:${id}`,
            payload: { taskId: id, completed_pomodoros: nextCount },
            createdAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        if (isSupabaseFailureRetryable(err)) {
          enqueueSyncOperation({
            id: generateId(),
            type: 'increment_task_pomodoro',
            dedupeKey: `task_pomo:${id}`,
            payload: { taskId: id, completed_pomodoros: nextCount },
            createdAt: new Date().toISOString(),
          });
        }
      }
    }

    return updatedTask;
  },

  async getTaskHistory(period: HistoryPeriod): Promise<Task[]> {
    const tasks = await this.getTasks();
    return buildTaskHistory(tasks, period);
  },

  /**
   * Génère les 3 axes de coaching (Régularité, Tâches & Estimation, Recommandation).
   * - Lit d'abord les caches locaux pour appeler Gemini sans latence Supabase superflue.
   * - Bascule automatiquement vers `buildLocalAIInsights()` si le navigateur est hors-ligne.
   * - Supporte `VITE_API_BASE_URL` pour l'application Windows Electron (`app:` / `file:`).
   * - Propage explicitement les erreurs serveur/configuration (HTTP `503`/`502`, réponse non-JSON).
   */
  async generateAIInsights(): Promise<AIInsights> {
    let sessions = readLocalSessions();
    let tasks = readLocalTasks();
    if (sessions.length === 0 && tasks.length === 0 && isOnline()) {
      [sessions, tasks] = await Promise.all([this.getSessions(), this.getTasks()]);
    }
    const summary = computeAnalyticsSummary(sessions, tasks);

    if (!isOnline()) {
      const localInsights = buildLocalAIInsights(summary);
      writeCachedAIInsights(localInsights);
      return localInsights;
    }

    const rawBase = (
      import.meta.env.VITE_API_BASE_URL as string | undefined
    )
      ?.trim()
      .replace(/\/+$/, '');
    const isDesktopProtocol =
      typeof window !== 'undefined' &&
      (window.location.protocol === 'app:' || window.location.protocol === 'file:');

    if (isDesktopProtocol && !rawBase) {
      throw new Error(
        'Le Coach IA Gemini nécessite VITE_API_BASE_URL pour fonctionner depuis l’application Windows.'
      );
    }

    let validatedBase: string | null = null;
    if (rawBase) {
      validatedBase = validateApiBaseUrl(rawBase);
      if (!validatedBase) {
        throw new Error(
          'VITE_API_BASE_URL doit utiliser HTTPS (ou HTTP sur localhost en développement).'
        );
      }
    }

    const endpoint = validatedBase
      ? `${validatedBase}/api/ai-insights`
      : '/api/ai-insights';

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(summary),
      });

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.toLowerCase().includes('application/json')) {
        throw new Error(
          `Le service Gemini (/api/ai-insights) a répondu avec HTTP ${response.status} au lieu de JSON. Vérifiez le déploiement de la fonction API.`
        );
      }

      const payload = (await response.json()) as Partial<AIInsights> & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(
          payload.error ||
            `Erreur du service Gemini (${response.status}).`
        );
      }

      if (
        !payload.regularityBody ||
        !payload.tasksBody ||
        !payload.recommendationBody
      ) {
        throw new Error('Réponse incomplète du service Gemini.');
      }

      const insights: AIInsights = {
        regularityTitle: payload.regularityTitle || 'Régularité & Rythme',
        regularityBody: payload.regularityBody,
        tasksTitle: payload.tasksTitle || 'Tâches & Estimation',
        tasksBody: payload.tasksBody,
        recommendationTitle:
          payload.recommendationTitle || 'Recommandation actionnable',
        recommendationBody: payload.recommendationBody,
        source: 'gemini',
        generatedAt: new Date().toISOString(),
      };
      writeCachedAIInsights(insights);
      return insights;
    } catch (err) {
      if (!isOnline() || isLikelyNetworkError(err)) {
        const localInsights = buildLocalAIInsights(summary);
        writeCachedAIInsights(localInsights);
        return localInsights;
      }
      throw err instanceof Error
        ? err
        : new Error('Impossible de contacter le Coach IA Gemini.');
    }
  },

  async getStatsOverview(period: StatsPeriod): Promise<StatsOverview> {
    const [sessions, settings] = await Promise.all([
      this.getSessions(),
      this.getSettings(),
    ]);
    return buildStatsOverview(sessions, settings, period);
  },

  async getHistoryOverview(period: HistoryPeriod): Promise<HistoryOverview> {
    const sessions = await this.getSessions();
    return buildHistoryOverview(sessions, period);
  },
};

if (typeof window !== 'undefined' && !onlineListenerRegistered) {
  onlineListenerRegistered = true;
  const triggerSyncIfPending = (resetBackoff = false) => {
    if (readSyncQueue().length > 0 && isOnline()) {
      if (resetBackoff) {
        retryAttempt = 0;
      }
      void metricsService.flushSyncQueue();
    }
  };
  window.addEventListener('online', () => triggerSyncIfPending(true));
  window.addEventListener('focus', () => triggerSyncIfPending(false));
  window.addEventListener('focusflow:wake', () => triggerSyncIfPending(true));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      triggerSyncIfPending(false);
    }
  });
}