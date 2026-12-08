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

export const DEFAULT_SETTINGS: UserSettings = {
  focus_minutes: 25,
  short_break_minutes: 5,
  long_break_minutes: 15,
  daily_goal_sessions: 6,
  sound_enabled: true,
  dark_mode: true,
  theme_name: 'Violet',
};

function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `ff_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function getLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createInitialTasksSeed(): Task[] {
  const now = new Date();
  const daysAgoIso = (days: number, hour = 11) => {
    const d = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - days,
      hour,
      20,
      0
    );
    return d.toISOString();
  };

  return [
    {
      id: 'task_seed_pending_1',
      title: 'Finaliser la maquette',
      estimated_pomodoros: 2,
      completed_pomodoros: 1,
      status: 'pending',
      created_at: daysAgoIso(0, 8),
      completed_at: null,
    },
    {
      id: 'task_seed_pending_2',
      title: 'Préparer les notes de sprint',
      estimated_pomodoros: 3,
      completed_pomodoros: 0,
      status: 'pending',
      created_at: daysAgoIso(0, 9),
      completed_at: null,
    },
    {
      id: 'task_seed_done_1',
      title: 'Structurer le plan de présentation',
      estimated_pomodoros: 2,
      completed_pomodoros: 2,
      status: 'completed',
      created_at: daysAgoIso(0, 8),
      completed_at: daysAgoIso(0, 10),
    },
    {
      id: 'task_seed_done_2',
      title: 'Relecture et tests unitaires',
      estimated_pomodoros: 2,
      completed_pomodoros: 3,
      status: 'completed',
      created_at: daysAgoIso(0, 13),
      completed_at: daysAgoIso(0, 16),
    },
    {
      id: 'task_seed_done_3',
      title: 'Nettoyer la boîte de réception',
      estimated_pomodoros: 1,
      completed_pomodoros: 1,
      status: 'completed',
      created_at: daysAgoIso(2, 9),
      completed_at: daysAgoIso(2, 10),
    },
    {
      id: 'task_seed_done_4',
      title: 'Rédiger le compte-rendu client',
      estimated_pomodoros: 2,
      completed_pomodoros: 2,
      status: 'completed',
      created_at: daysAgoIso(4, 14),
      completed_at: daysAgoIso(4, 16),
    },
    {
      id: 'task_seed_abandoned_1',
      title: "Refonte complète de l'archive CSS",
      estimated_pomodoros: 4,
      completed_pomodoros: 1,
      status: 'abandoned',
      created_at: daysAgoIso(0, 11),
      completed_at: daysAgoIso(0, 12),
    },
    {
      id: 'task_seed_abandoned_2',
      title: 'Veille bibliographique exhaustive',
      estimated_pomodoros: 3,
      completed_pomodoros: 1,
      status: 'abandoned',
      created_at: daysAgoIso(3, 15),
      completed_at: daysAgoIso(3, 17),
    },
    {
      id: 'task_seed_done_5',
      title: 'Optimiser les requêtes analytiques',
      estimated_pomodoros: 3,
      completed_pomodoros: 3,
      status: 'completed',
      created_at: daysAgoIso(12, 10),
      completed_at: daysAgoIso(12, 14),
    },
    {
      id: 'task_seed_abandoned_3',
      title: 'Configurer le tableau Kanban secondaire',
      estimated_pomodoros: 4,
      completed_pomodoros: 2,
      status: 'abandoned',
      created_at: daysAgoIso(21, 9),
      completed_at: daysAgoIso(21, 16),
    },
  ];
}

function createRealisticSeed(): PomodoroSession[] {
  const sessions: PomodoroSession[] = [];
  const now = new Date();

  // 1. Seed des 60 derniers jours (hors aujourd'hui) pour peupler 7j, 30j et périodes précédentes
  const dailyPatterns = [
    3, 4, 2, 5, 4, 3, 2, 4, 6, 5,
    4, 3, 6, 7, 4, 5, 3, 2, 5, 6,
    4, 5, 7, 6, 4, 3, 5, 4, 6, 5,
    2, 3, 4, 3, 2, 4, 3, 5, 3, 2,
    4, 3, 2, 4, 5, 3, 2, 3, 4, 3,
    2, 4, 3, 5, 3, 2, 4, 3, 2, 3,
  ];

  const historicalTaskIds = [
    'task_seed_done_3',
    'task_seed_done_4',
    'task_seed_abandoned_2',
  ];

  for (let daysAgo = 60; daysAgo >= 1; daysAgo--) {
    const baseDate = new Date(now);
    baseDate.setDate(now.getDate() - daysAgo);
    const focusCount = dailyPatterns[daysAgo - 1] ?? 3;

    for (let i = 0; i < focusCount; i++) {
      const hour = Math.min(20, 8 + Math.floor((i * 11) / Math.max(1, focusCount)) + (i % 2));
      const minute = (i * 17 + daysAgo * 7) % 55;
      const focusTime = new Date(
        baseDate.getFullYear(),
        baseDate.getMonth(),
        baseDate.getDate(),
        hour,
        minute,
        0
      );

      const roll = (daysAgo * 13 + i * 7) % 10;
      const status: SessionStatus = roll === 7 ? 'skipped' : 'completed';
      const actualSeconds =
        status === 'completed' ? 25 * 60 : (14 + ((i + daysAgo) % 8)) * 60;

      const linkedTaskId =
        daysAgo <= 5 && i === 0 ? historicalTaskIds[daysAgo % historicalTaskIds.length] : null;

      sessions.push({
        id: generateId(),
        session_type: 'focus',
        planned_minutes: 25,
        actual_seconds: actualSeconds,
        status,
        completed_at: focusTime.toISOString(),
        task_id: linkedTaskId,
      });

      const breakTime = new Date(focusTime.getTime() + 26 * 60 * 1000);
      const isLongBreak = (i + 1) % 4 === 0;
      sessions.push({
        id: generateId(),
        session_type: isLongBreak ? 'long_break' : 'short_break',
        planned_minutes: isLongBreak ? 15 : 5,
        actual_seconds: (isLongBreak ? 15 : 5) * 60,
        status: 'completed',
        completed_at: breakTime.toISOString(),
        task_id: null,
      });
    }
  }

  // 2. Seed de la journée en cours entre 08h et 20h lié aux tâches du jour
  const todaySlots: Array<{
    hour: number;
    minute: number;
    type: SessionType;
    planned: number;
    actualSec: number;
    status: SessionStatus;
    taskId?: string | null;
  }> = [
    {
      hour: 8,
      minute: 30,
      type: 'focus',
      planned: 25,
      actualSec: 25 * 60,
      status: 'completed',
      taskId: 'task_seed_done_1',
    },
    { hour: 9, minute: 0, type: 'short_break', planned: 5, actualSec: 5 * 60, status: 'completed' },
    {
      hour: 10,
      minute: 20,
      type: 'focus',
      planned: 25,
      actualSec: 25 * 60,
      status: 'completed',
      taskId: 'task_seed_done_1',
    },
    { hour: 10, minute: 50, type: 'short_break', planned: 5, actualSec: 5 * 60, status: 'completed' },
    {
      hour: 12,
      minute: 15,
      type: 'focus',
      planned: 25,
      actualSec: 20 * 60,
      status: 'skipped',
      taskId: 'task_seed_abandoned_1',
    },
    {
      hour: 14,
      minute: 10,
      type: 'focus',
      planned: 25,
      actualSec: 25 * 60,
      status: 'completed',
      taskId: 'task_seed_done_2',
    },
    { hour: 14, minute: 40, type: 'short_break', planned: 5, actualSec: 5 * 60, status: 'completed' },
    {
      hour: 16,
      minute: 5,
      type: 'focus',
      planned: 25,
      actualSec: 25 * 60,
      status: 'completed',
      taskId: 'task_seed_pending_1',
    },
    { hour: 16, minute: 35, type: 'long_break', planned: 15, actualSec: 15 * 60, status: 'completed' },
    { hour: 19, minute: 10, type: 'short_break', planned: 5, actualSec: 5 * 60, status: 'completed' },
  ];

  for (const slot of todaySlots) {
    const d = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      slot.hour,
      slot.minute,
      0
    );
    sessions.push({
      id: generateId(),
      session_type: slot.type,
      planned_minutes: slot.planned,
      actual_seconds: slot.actualSec,
      status: slot.status,
      completed_at: d.toISOString(),
      task_id: slot.taskId ?? null,
    });
  }

  return sessions.sort(
    (a, b) => new Date(a.completed_at).getTime() - new Date(b.completed_at).getTime()
  );
}

function readRawSessions(): PomodoroSession[] {
  const existing = localStorage.getItem(SESSIONS_STORAGE_KEY);
  if (existing === null) {
    const seeded = createRealisticSeed();
    localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(seeded));
    return seeded;
  }
  try {
    const parsed = JSON.parse(existing);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    const seeded = createRealisticSeed();
    localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(seeded));
    return seeded;
  }
}

function readRawTasks(): Task[] {
  const existing = localStorage.getItem(TASKS_STORAGE_KEY);
  if (existing === null) {
    const seeded = createInitialTasksSeed();
    localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(seeded));
    return seeded;
  }
  try {
    const parsed = JSON.parse(existing);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    const seeded = createInitialTasksSeed();
    localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(seeded));
    return seeded;
  }
}

function writeRawTasks(tasks: Task[]): void {
  localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
}

function readRawSettings(): UserSettings {
  const existing = localStorage.getItem(SETTINGS_STORAGE_KEY);
  if (!existing) {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(DEFAULT_SETTINGS));
    return { ...DEFAULT_SETTINGS };
  }
  try {
    const parsed = JSON.parse(existing) as Partial<UserSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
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

  // Jours actifs sur les 14 derniers jours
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

  // Créneau horaire de pic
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
  async getSettings(): Promise<UserSettings> {
    return readRawSettings();
  },

  async updateSettings(partial: Partial<UserSettings>): Promise<UserSettings> {
    const current = readRawSettings();
    const updated: UserSettings = { ...current, ...partial };
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(updated));
    return updated;
  },

  async resetSettings(): Promise<UserSettings> {
    const defaults = { ...DEFAULT_SETTINGS };
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(defaults));
    return defaults;
  },

  async getSessions(): Promise<PomodoroSession[]> {
    return readRawSessions();
  },

  async recordSession(
    input: Omit<PomodoroSession, 'id' | 'completed_at'> & { completed_at?: string }
  ): Promise<PomodoroSession> {
    const sessions = readRawSessions();
    const newSession: PomodoroSession = {
      id: generateId(),
      session_type: input.session_type,
      planned_minutes: input.planned_minutes,
      actual_seconds: Math.max(0, Math.round(input.actual_seconds)),
      status: input.status,
      completed_at: input.completed_at ?? new Date().toISOString(),
      task_id: input.task_id ?? null,
    };
    const next = [...sessions, newSession];
    localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(next));
    return newSession;
  },

  async getTasks(): Promise<Task[]> {
    return readRawTasks();
  },

  async createTask(title: string, estimatedPomodoros = 1): Promise<Task> {
    const trimmed = title.trim();
    const tasks = readRawTasks();
    const newTask: Task = {
      id: generateId(),
      title: trimmed || 'Nouvelle tâche',
      estimated_pomodoros: Math.max(1, Math.min(8, Math.round(estimatedPomodoros))),
      completed_pomodoros: 0,
      status: 'pending',
      created_at: new Date().toISOString(),
      completed_at: null,
    };
    const next = [newTask, ...tasks];
    writeRawTasks(next);
    return newTask;
  },

  async updateTaskStatus(id: string, status: TaskStatus): Promise<Task | null> {
    const tasks = readRawTasks();
    let updatedTask: Task | null = null;
    const next = tasks.map((task) => {
      if (task.id !== id) return task;
      updatedTask = {
        ...task,
        status,
        completed_at: status === 'pending' ? null : new Date().toISOString(),
      };
      return updatedTask;
    });
    if (updatedTask) {
      writeRawTasks(next);
    }
    return updatedTask;
  },

  async incrementTaskPomodoro(id: string): Promise<Task | null> {
    const tasks = readRawTasks();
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
      writeRawTasks(next);
    }
    return updatedTask;
  },

  async getTaskHistory(period: HistoryPeriod): Promise<Task[]> {
    const tasks = readRawTasks();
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

    const currCompSessions = baselineCurrSessions.filter(
      (s) => s.status === 'completed'
    ).length;
    const currCompSeconds = baselineCurrSessions.reduce(
      (sum, s) => sum + s.actual_seconds,
      0
    );
    const currCompRate =
      baselineCurrSessions.length > 0
        ? Math.round((currCompSessions / baselineCurrSessions.length) * 100)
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

    const calcRealDelta = (curr: number, prev: number): number => {
      if (prev <= 0) return curr > 0 ? 100 : 0;
      return Math.round(((curr - prev) / prev) * 100);
    };

    const dayTotals = new Map<string, { date: Date; minutes: number }>();
    for (const s of inPeriod) {
      const d = new Date(s.completed_at);
      const key = getLocalDateKey(d);
      const current = dayTotals.get(key) ?? {
        date: new Date(d.getFullYear(), d.getMonth(), d.getDate()),
        minutes: 0,
      };
      current.minutes += Math.round(s.actual_seconds / 60);
      dayTotals.set(key, current);
    }

    const topDays: TopDay[] = Array.from(dayTotals.values())
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 3)
      .map((item) => ({
        dateLabel: formatFrenchShortDate(item.date),
        minutes: item.minutes,
      }));

    const chartPoints: HistoryPoint[] = [];

    if (period === '12m') {
      const monthsShort = [
        'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin',
        'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc',
      ];
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const mins = inPeriod
          .filter((s) => {
            const sd = new Date(s.completed_at);
            return sd.getFullYear() === d.getFullYear() && sd.getMonth() === d.getMonth();
          })
          .reduce((sum, s) => sum + Math.round(s.actual_seconds / 60), 0);
        chartPoints.push({
          dateKey: `${d.getFullYear()}-${d.getMonth()}`,
          label: monthsShort[d.getMonth()],
          tooltipDate: `${monthsShort[d.getMonth()]} ${d.getFullYear()}`,
          minutes: mins,
        });
      }
    } else {
      const pointsDays = period === '7d' ? 7 : period === '30d' ? 30 : Math.max(14, dayTotals.size);
      const actualDays = Math.min(30, pointsDays);
      for (let offset = actualDays - 1; offset >= 0; offset--) {
        const d = new Date();
        d.setDate(d.getDate() - offset);
        const key = getLocalDateKey(d);
        const mins = dayTotals.get(key)?.minutes ?? 0;
        chartPoints.push({
          dateKey: key,
          label: formatAxisDate(d),
          tooltipDate: formatAxisDate(d),
          minutes: mins,
        });
      }
    }

    return {
      totalSessions,
      totalFocusedSeconds,
      successRate,
      prevTotalSessions,
      prevTotalFocusedSeconds,
      prevSuccessRate,
      hasPreviousData,
      sessionsDeltaPercent: calcRealDelta(currCompSessions, prevTotalSessions),
      focusedDeltaPercent: calcRealDelta(currCompSeconds, prevTotalFocusedSeconds),
      successRateDeltaPercent: hasPreviousData ? currCompRate - prevSuccessRate : 0,
      chartPoints,
      topDays,
    };
  },
};
