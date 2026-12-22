/**
 * @file src/components/SettingsView.tsx
 * @description Vue de configuration des durées Pomodoro, de l'objectif quotidien, du son,
 * du mode sombre/clair, du thème d'accent (`Violet`, `Nuit Émeraude`, `Bleu Abysse`),
 * des notifications système et de l'installation PWA.
 *
 * Maintient un état brouillon (`draft`) synchronisé avec `settings` ; les changements
 * ne sont persistés (local + file Supabase) qu'au clic sur **Enregistrer** ou **Réinitialiser**.
 */
import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  Clock,
  Coffee,
  Minus,
  Plus,
  RotateCcw,
  Target,
} from 'lucide-react';
import {
  metricsService,
  ThemeName,
  UserSettings,
} from '../services/metricsService';
import {
  notificationService,
  NotificationPermissionState,
} from '../services/notificationService';
import { THEME_PALETTES } from '../utils/themes';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: UserSettings;
  onSettingsSaved: (updated: UserSettings) => void;
}

const THEMES: ThemeName[] = ['Violet', 'Nuit Émeraude', 'Bleu Abysse'];

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onSettingsSaved,
}) => {
  const [draft, setDraft] = useState<UserSettings>(settings);
  const [savedToast, setSavedToast] = useState(false);
  const [notifPermission, setNotifPermission] =
    useState<NotificationPermissionState>(() => notificationService.getPermission());

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const previewPalette = THEME_PALETTES[draft.theme_name] ?? THEME_PALETTES.Violet;

  const adjustNumber = (
    field:
      | 'focus_minutes'
      | 'short_break_minutes'
      | 'long_break_minutes'
      | 'daily_goal_sessions',
    delta: number,
    min: number,
    max: number
  ) => {
    setDraft((prev) => ({
      ...prev,
      [field]: Math.min(max, Math.max(min, prev[field] + delta)),
    }));
  };

  const handleSave = async () => {
    const updated = await metricsService.updateSettings(draft);
    onSettingsSaved(updated);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2400);
  };

  const handleReset = async () => {
    const defaults = await metricsService.resetSettings();
    setDraft(defaults);
    onSettingsSaved(defaults);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2400);
  };

  const handleRequestNotifications = async () => {
    const result = await notificationService.requestPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      await notificationService.showNotification('Notifications activées', {
        body: 'Vous recevrez des alertes lors de vos Pomodoros et tâches.',
        tag: 'focusflow-notifications-enabled',
      });
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8 lg:px-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--ff-text)' }}>
          Paramètres
        </h1>

        {savedToast && (
          <div className="flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-4 py-1.5 text-xs font-medium text-emerald-400">
            <Check className="h-3.5 w-3.5" />
            <span>Paramètres enregistrés</span>
          </div>
        )}
      </div>

      {/* 2-Column Grid */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Left Card: Session Focus */}
        <div
          className="flex flex-col justify-between rounded-2xl border p-6"
          style={{
            backgroundColor: 'var(--ff-card)',
            borderColor: 'var(--ff-border)',
          }}
        >
          <div>
            <h2 className="mb-6 text-base font-semibold" style={{ color: 'var(--ff-text)' }}>
              Session Focus
            </h2>

            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 shrink-0">
                  <Clock className="h-4 w-4 shrink-0" style={{ color: 'var(--ff-text-muted)' }} />
                  <span className="text-sm whitespace-nowrap" style={{ color: 'var(--ff-text)' }}>
                    Session Focus
                  </span>
                </div>
                <Stepper
                  value={`${draft.focus_minutes} min`}
                  onMinus={() => adjustNumber('focus_minutes', -1, 5, 90)}
                  onPlus={() => adjustNumber('focus_minutes', 1, 5, 90)}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 shrink-0">
                  <Coffee className="h-4 w-4 shrink-0" style={{ color: 'var(--ff-text-muted)' }} />
                  <span className="text-sm whitespace-nowrap" style={{ color: 'var(--ff-text)' }}>
                    Pause courte
                  </span>
                </div>
                <Stepper
                  value={`${draft.short_break_minutes} min`}
                  onMinus={() => adjustNumber('short_break_minutes', -1, 1, 30)}
                  onPlus={() => adjustNumber('short_break_minutes', 1, 1, 30)}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 shrink-0">
                  <Coffee className="h-4 w-4 shrink-0" style={{ color: 'var(--ff-text-muted)' }} />
                  <span className="text-sm whitespace-nowrap" style={{ color: 'var(--ff-text)' }}>
                    Pause longue
                  </span>
                </div>
                <Stepper
                  value={`${draft.long_break_minutes} min`}
                  onMinus={() => adjustNumber('long_break_minutes', -1, 5, 60)}
                  onPlus={() => adjustNumber('long_break_minutes', 1, 5, 60)}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 shrink-0">
                  <Target className="h-4 w-4 shrink-0" style={{ color: 'var(--ff-text-muted)' }} />
                  <span className="text-sm whitespace-nowrap" style={{ color: 'var(--ff-text)' }}>
                    Objectif du jour
                  </span>
                </div>
                <Stepper
                  value={`${draft.daily_goal_sessions} sess.`}
                  onMinus={() => adjustNumber('daily_goal_sessions', -1, 1, 20)}
                  onPlus={() => adjustNumber('daily_goal_sessions', 1, 1, 20)}
                />
              </div>
            </div>
          </div>

          <div
            className="mt-8 space-y-4 border-t pt-6"
            style={{ borderColor: 'var(--ff-border)' }}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm" style={{ color: 'var(--ff-text)' }}>
                Son des notifications
              </span>
              <ToggleSwitch
                checked={draft.sound_enabled}
                onChange={(val) => setDraft((p) => ({ ...p, sound_enabled: val }))}
                accentColor={previewPalette.accent}
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm" style={{ color: 'var(--ff-text)' }}>
                Mode sombre
              </span>
              <ToggleSwitch
                checked={draft.dark_mode}
                onChange={(val) => setDraft((p) => ({ ...p, dark_mode: val }))}
                accentColor={previewPalette.accent}
              />
            </div>

            {notifPermission !== 'unsupported' && (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 shrink-0" style={{ color: 'var(--ff-text-muted)' }} />
                  <span className="text-sm" style={{ color: 'var(--ff-text)' }}>
                    Notifications système
                  </span>
                </div>
                {notifPermission === 'granted' ? (
                  <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-400">
                    Activées
                  </span>
                ) : notifPermission === 'denied' ? (
                  <span
                    className="text-xs"
                    style={{ color: 'var(--ff-text-muted)' }}
                  >
                    Bloquées (navigateur)
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleRequestNotifications()}
                    className="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white transition hover:brightness-110"
                    style={{ backgroundColor: previewPalette.accent }}
                  >
                    Activer
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Apparence + Raccourcis */}
        <div className="flex flex-col gap-5">
          <div
            className="rounded-2xl border p-6"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
            }}
          >
            <h2 className="mb-5 text-base font-semibold" style={{ color: 'var(--ff-text)' }}>
              Apparence
            </h2>

            <div className="mb-4 flex items-center justify-between">
              <label
                htmlFor="theme-select"
                className="text-sm"
                style={{ color: 'var(--ff-text-muted)' }}
              >
                Thème
              </label>
              <div className="relative">
                <select
                  id="theme-select"
                  value={draft.theme_name}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      theme_name: e.target.value as ThemeName,
                    }))
                  }
                  className="appearance-none rounded-xl border py-2 pl-9 pr-9 text-sm font-medium outline-none"
                  style={{
                    backgroundColor: 'var(--ff-input)',
                    borderColor: 'var(--ff-border)',
                    color: 'var(--ff-text)',
                  }}
                >
                  {THEMES.map((t) => (
                    <option
                      key={t}
                      value={t}
                      style={{
                        backgroundColor: draft.dark_mode ? '#120F1D' : '#FFFFFF',
                        color: draft.dark_mode ? '#F8FAFC' : '#1E1B4B',
                      }}
                    >
                      {t}
                    </option>
                  ))}
                </select>
                <span
                  className="pointer-events-none absolute left-3 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full"
                  style={{ backgroundColor: previewPalette.accentLight }}
                />
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2"
                  style={{ color: 'var(--ff-text-muted)' }}
                />
              </div>
            </div>

            {/* Live wavy theme preview */}
            <div
              className="relative h-28 w-full overflow-hidden rounded-xl border"
              style={{
                backgroundColor: draft.dark_mode ? '#09070F' : '#F3F0FF',
                borderColor: 'var(--ff-border)',
              }}
            >
              <svg
                viewBox="0 0 400 120"
                preserveAspectRatio="none"
                className="h-full w-full"
              >
                <defs>
                  <linearGradient id="preview-wave-g" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor={previewPalette.wave1} stopOpacity="0.3" />
                    <stop offset="55%" stopColor={previewPalette.wave2} stopOpacity="0.65" />
                    <stop offset="100%" stopColor={previewPalette.wave1} stopOpacity="0.2" />
                  </linearGradient>
                </defs>
                <path
                  d="M0,78 C75,45 140,102 225,68 C290,42 340,28 400,48 L400,120 L0,120 Z"
                  fill="url(#preview-wave-g)"
                />
                <path
                  d="M0,92 C110,115 190,62 290,82 C345,92 375,70 400,60 L400,120 L0,120 Z"
                  fill={previewPalette.accentLight}
                  fillOpacity="0.24"
                />
              </svg>
            </div>

            <div className="mt-4 flex justify-end empty:hidden">
              <PWAInstallButton accentColor={previewPalette.accent} />
            </div>
          </div>

          <div
            className="flex-1 rounded-2xl border p-6"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
            }}
          >
            <h2 className="mb-5 text-base font-semibold" style={{ color: 'var(--ff-text)' }}>
              Raccourcis
            </h2>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm" style={{ color: 'var(--ff-text-muted)' }}>
                  Démarrer / Pause
                </span>
                <kbd
                  className="min-w-[84px] rounded-xl border px-4 py-1.5 text-center text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--ff-input)',
                    borderColor: 'var(--ff-border)',
                    color: 'var(--ff-text)',
                  }}
                >
                  Space
                </kbd>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-sm" style={{ color: 'var(--ff-text-muted)' }}>
                  Réinitialiser
                </span>
                <kbd
                  className="min-w-[84px] rounded-xl border px-4 py-1.5 text-center text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--ff-input)',
                    borderColor: 'var(--ff-border)',
                    color: 'var(--ff-text)',
                  }}
                >
                  R
                </kbd>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <button
          type="button"
          onClick={() => void handleReset()}
          className="flex items-center gap-2.5 rounded-xl border px-5 py-2.5 text-sm font-medium whitespace-nowrap transition hover:brightness-110"
          style={{
            backgroundColor: 'var(--ff-card)',
            borderColor: 'var(--ff-border)',
            color: 'var(--ff-text)',
          }}
        >
          <RotateCcw className="h-4 w-4" style={{ color: 'var(--ff-text-muted)' }} />
          <span>Réinitialiser les paramètres</span>
        </button>

        <button
          type="button"
          onClick={() => void handleSave()}
          className="flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold text-white whitespace-nowrap transition hover:brightness-110 active:scale-[0.98]"
          style={{
            background: `linear-gradient(90deg, ${previewPalette.accent} 0%, ${previewPalette.accentLight} 100%)`,
            boxShadow: `0 8px 24px -4px ${previewPalette.accentGlow}`,
          }}
        >
          <Check className="h-4 w-4" />
          <span>Enregistrer</span>
        </button>
      </div>
    </div>
  );
};

const Stepper: React.FC<{
  value: string;
  onMinus: () => void;
  onPlus: () => void;
}> = ({ value, onMinus, onPlus }) => (
  <div
    className="flex shrink-0 items-center rounded-xl border p-1"
    style={{
      backgroundColor: 'var(--ff-input)',
      borderColor: 'var(--ff-border)',
    }}
  >
    <button
      type="button"
      onClick={onMinus}
      aria-label="Diminuer"
      className="flex h-7 w-7 items-center justify-center rounded-lg transition hover:bg-white/10"
      style={{ color: 'var(--ff-text-muted)' }}
    >
      <Minus className="h-3.5 w-3.5" />
    </button>
    <span
      className="min-w-[68px] px-2 text-center text-sm font-medium tabular-nums"
      style={{ color: 'var(--ff-text)' }}
    >
      {value}
    </span>
    <button
      type="button"
      onClick={onPlus}
      aria-label="Augmenter"
      className="flex h-7 w-7 items-center justify-center rounded-lg transition hover:bg-white/10"
      style={{ color: 'var(--ff-text-muted)' }}
    >
      <Plus className="h-3.5 w-3.5" />
    </button>
  </div>
);

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  accentColor: string;
}> = ({ checked, onChange, accentColor }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="relative h-6 w-11 rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-violet-400"
    style={{
      backgroundColor: checked ? accentColor : 'rgba(152, 146, 171, 0.28)',
    }}
  >
    <span
      className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${
        checked ? 'translate-x-5' : 'translate-x-0'
      }`}
    />
  </button>
);
