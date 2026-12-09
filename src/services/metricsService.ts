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
}

function isSupabaseFailureRetryable(error: unknown): boolean {
  if (!isOnline() || isLikelyNetworkError(error)) return true;
  if (error && typeof error === 'object' && 'code' in error) {
    const code = String((error as { code?: unknown }).code ?? '');
    // PostgREST / fetch failures often lack a Postgres SQLSTATE code or are 5xx/timeout
    if (!code) return true;
  }
  return false;
}

let inFlightFlush: Promise<number> | null = null;
let onlineListenerRegistered = false;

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
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function writeLocalSettings(settings: UserSettings): void {
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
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
  avgEstimatedAbandoned: number;
}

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
    avgEstimatedAbandoned,
  };
}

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
      'Associez vos tâches actives au minuteur pour mesurer votre précision entre temps estimé et Pomodoros réels.';
  } else {
    const ratioPct = Math.round(summary.estimatedVsCompletedRatio * 100);
    const precisionLabel =
      summary.estimatedVsCompletedRatio > 1.15
        ? 'vous sous-estimez légèrement la durée réelle'
        : summary.estimatedVsCompletedRatio < 0.85
        ? 'vous terminez plus vite que prévu'
        : 'vos estimations sont très précises';
    tasksTitle = `${summary.taskCompletionRatePercent}% de tâches abouties`;
    tasksBody = `${summary.completedTasksCount} complétée(s) vs ${summary.abandonedTasksCount} abandonnée(s). Ratio réel/estimé à ${ratioPct}% : ${precisionLabel}.`;
  }

  let recommendationTitle = 'Action prioritaire';
  let recommendationBody = '';
  if (
    summary.abandonedTasksCount > 0 &&
    summary.avgEstimatedAbandoned > summary.avgEstimatedCompleted + 0.5
  ) {
    recommendationTitle = 'Découpez les gros chantiers';
    recommendationBody = `Vos tâches abandonnées visent en moyenne ${summary.avgEstimatedAbandoned} 🍅 contre ${summary.avgEstimatedCompleted} 🍅 pour celles réussies. Limitez chaque tâche à 1–2 🍅 et planifiez-la sur votre créneau pic (${summary.peakHourWindow}).`;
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

export const metricsService = {
  getPendingSyncCount(): number {
    return readSyncQueue().length;
  },

  async flushSyncQueue(): Promise<number> {
    if (inFlightFlush) {
      return inFlightFlush;
    }

    inFlightFlush = (async () => {
      if (!isSupabaseConfigured || !supabase || !isOnline()) {
        return readSyncQueue().length;
      }

      const userId = await getCurrentUserId();
      if (!userId) {
        return readSyncQueue().length;
      }

      const queue = readSyncQueue();
      if (queue.length === 0) return 0;

      const remaining: SyncOperation[] = [];
      let networkFailed = false;

      for (let i = 0; i < queue.length; i++) {
        const op = queue[i];
        if (networkFailed) {
          remaining.push(op);
          continue;
        }

        try {
          if (op.type === 'upsert_settings') {
            const { error } = await supabase.from('user_settings').upsert({
              user_id: userId,
              ...op.payload.settings,
              updated_at: op.payload.updated_at,
            });
            if (error) {
              if (isSupabaseFailureRetryable(error)) {
                networkFailed = true;
                remaining.push(op);
              }
            }
          } else if (op.type === 'insert_session') {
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
            const { error } = await supabase.from('sessions').insert(insertPayload);
            if (error) {
              const code = String((error as { code?: unknown }).code ?? '');
              // 23505 = unique violation (already synced earlier)
              if (code !== '23505' && isSupabaseFailureRetryable(error)) {
                networkFailed = true;
                remaining.push(op);
              }
            }
          } else if (op.type === 'insert_task') {
            const t = op.payload.task;
            const { error } = await supabase.from('tasks').insert({
              id: t.id,
              user_id: userId,
              title: t.title,
              estimated_pomodoros: t.estimated_pomodoros,
              completed_pomodoros: t.completed_pomodoros,
              status: t.status,
              created_at: t.created_at,
              completed_at: t.completed_at ?? null,
            });
            if (error) {
              const code = String((error as { code?: unknown }).code ?? '');
              if (code !== '23505' && isSupabaseFailureRetryable(error)) {
                networkFailed = true;
                remaining.push(op);
              }
            }
          } else if (op.type === 'update_task_status') {
            const { error } = await supabase
              .from('tasks')
              .update({
                status: op.payload.status,
                completed_at: op.payload.completed_at,
              })
              .eq('id', op.payload.taskId)
              .eq('user_id', userId);
            if (error && isSupabaseFailureRetryable(error)) {
              networkFailed = true;
              remaining.push(op);
            }
          } else if (op.type === 'increment_task_pomodoro') {
            const { error } = await supabase
              .from('tasks')
              .update({
                completed_pomodoros: op.payload.completed_pomodoros,
              })
              .eq('id', op.payload.taskId)
              .eq('user_id', userId);
            if (error && isSupabaseFailureRetryable(error)) {
              networkFailed = true;
              remaining.push(op);
            }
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

    const userId = await getCurrentUserId();
    if (userId && supabase && isOnline()) {
      try {
        const { data, error } = await supabase
          .from('user_settings')
          .select('*')
          .eq('user_id', userId)
          .maybeSingle();

        if (!error && data) {
          const merged: UserSettings = {
            focus_minutes: data.focus_minutes,
            short_break_minutes: data.short_break_minutes,
            long_break_minutes: data.long_break_minutes,
            daily_goal_sessions: data.daily_goal_sessions,
            sound_enabled: data.sound_enabled,
            dark_mode: data.dark_mode,
            theme_name: (data.theme_name as ThemeName) || DEFAULT_SETTINGS.theme_name,
          };
          writeLocalSettings(merged);
          return merged;
        }

        if (!error && !data) {
          const defaults = { ...DEFAULT_SETTINGS };
          const updatedAt = new Date().toISOString();
          writeLocalSettings(defaults);
          const { error: upsertErr } = await supabase.from('user_settings').upsert({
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
    const updated: UserSettings = { ...current, ...partial };
    writeLocalSettings(updated);

    const updatedAt = new Date().toISOString();
    const userId = await getCurrentUserId();
    if (userId && supabase) {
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
        const { error } = await supabase.from('user_settings').upsert({
          user_id: userId,
          ...updated,
          updated_at: updatedAt,
        });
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

    const userId = await getCurrentUserId();
    if (userId && supabase && isOnline()) {
      try {
        const { data, error } = await supabase
          .from('sessions')
          .select('id, session_type, planned_minutes, actual_seconds, status, completed_at, task_id')
          .eq('user_id', userId)
          .order('completed_at', { ascending: true });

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

    const userId = await getCurrentUserId();
    if (userId && supabase) {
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

        const { data, error } = await supabase
          .from('sessions')
          .insert(insertPayload)
          .select('id, session_type, planned_minutes, actual_seconds, status, completed_at, task_id')
          .single();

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

    const userId = await getCurrentUserId();
    if (userId && supabase && isOnline()) {
      try {
        const { data, error } = await supabase
          .from('tasks')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false });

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
    const trimmed = title.trim();
    const newTask: Task = {
      id: generateId(),
      title: trimmed || 'Nouvelle tâche',
      estimated_pomodoros: Math.max(1, Math.min(8, Math.round(estimatedPomodoros))),
      completed_pomodoros: 0,
      status: 'pending',
      created_at: new Date().toISOString(),
      completed_at: null,
    };

    const tasks = readLocalTasks();
    writeLocalTasks([newTask, ...tasks]);

    const userId = await getCurrentUserId();
    if (userId && supabase) {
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
        const { data, error } = await supabase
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

    const userId = await getCurrentUserId();
    if (userId && supabase) {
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
        const { data, error } = await supabase
          .from('tasks')
          .update({
            status,
            completed_at: completedAt,
          })
          .eq('id', id)
          .eq('user_id', userId)
          .select('*')
          .maybeSingle();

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

    const userId = await getCurrentUserId();
    if (userId && supabase && updatedTask) {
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
        const { data, error } = await supabase
          .from('tasks')
          .update({
            completed_pomodoros: nextCount,
          })
          .eq('id', id)
          .eq('user_id', userId)
          .select('*')
          .maybeSingle();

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
  },

  async generateAIInsights(): Promise<AIInsights> {
    const [sessions, tasks] = await Promise.all([this.getSessions(), this.getTasks()]);
    const summary = computeAnalyticsSummary(sessions, tasks);

    let serverErrorMessage: string | null = null;

    try {
      const response = await fetch('/api/ai-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(summary),
      });

      if (response.ok) {
        const data = (await response.json()) as Partial<AIInsights> & {
          fallback?: boolean;
        };
        if (
          !data.fallback &&
          data.regularityBody &&
          data.tasksBody &&
          data.recommendationBody
        ) {
          return {
            regularityTitle: data.regularityTitle || 'Régularité & Rythme',
            regularityBody: data.regularityBody,
            tasksTitle: data.tasksTitle || 'Tâches & Estimation',
            tasksBody: data.tasksBody,
            recommendationTitle:
              data.recommendationTitle || 'Recommandation actionnable',
            recommendationBody: data.recommendationBody,
            source: 'gemini',
            generatedAt: new Date().toISOString(),
          };
        }
      } else {
        const errPayload = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        if (errPayload.error) {
          serverErrorMessage = errPayload.error;
        }
      }
    } catch {
      // Fallback transparently to local intelligent analysis engine when server is unavailable
    }

    if (serverErrorMessage) {
      throw new Error(serverErrorMessage);
    }

    return buildLocalAIInsights(summary);
  },

  async getStatsOverview(period: StatsPeriod): Promise<StatsOverview> {
    const [sessions, settings] = await Promise.all([
      this.getSessions(),
      this.getSettings(),
    ]);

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
  },

  async getHistoryOverview(period: HistoryPeriod): Promise<HistoryOverview> {
    const sessions = await this.getSessions();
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
  },
};

if (typeof window !== 'undefined' && !onlineListenerRegistered) {
  onlineListenerRegistered = true;
  window.addEventListener('online', () => {
    void metricsService.flushSyncQueue();
  });
}