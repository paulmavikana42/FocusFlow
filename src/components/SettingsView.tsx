/**
 * @file src/components/SettingsView.tsx
 * @description Vue de configuration structurée sur une grille à élévation unique :
 * durées Pomodoro, préférences audio/visuelles, notifications système, aperçu live
 * du thème et raccourcis clavier.
 */
import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  Minus,
  Plus,
  RotateCcw,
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

  const previewBg = draft.dark_mode ? '#0A0A0C' : '#F6F7F9';
  const previewCard = draft.dark_mode ? '#131317' : '#FFFFFF';
  const previewBorder = draft.dark_mode ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.09)';
  const previewText = draft.dark_mode ? '#F2F2F4' : '#111318';
  const previewMuted = draft.dark_mode ? '#7C7C88' : '#6B7280';

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8 lg:px-10">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1
            className="text-xl font-semibold tracking-tight md:text-2xl"
            style={{ color: 'var(--ff-text)' }}
          >
            Réglages
          </h1>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--ff-text-muted)' }}>
            Ajustez la cadence de vos sessions, l’apparence et les notifications.
          </p>
        </div>

        {savedToast && (
          <div
            role="status"
            className="ff-toast-enter flex shrink-0 items-center gap-1.5 text-xs font-medium"
            style={{ color: 'var(--ff-positive)' }}
          >
            <Check className="h-3.5 w-3.5" />
            <span>Enregistré</span>
          </div>
        )}
      </div>

      {/* 2-Column Grid */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Left Card: Session & Préférences */}
        <section
          aria-label="Cadence et préférences"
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
              Cadence des sessions
            </h2>

            <div
              className="divide-y"
              style={{ borderColor: 'var(--ff-border-subtle)' }}
            >
              <div
                className="flex items-center justify-between gap-3 py-3 first:pt-1"
                style={{ borderColor: 'var(--ff-border-subtle)' }}
              >
                <span className="text-sm" style={{ color: 'var(--ff-text-secondary)' }}>
                  Concentration
                </span>
                <Stepper
                  value={`${draft.focus_minutes} min`}
                  onMinus={() => adjustNumber('focus_minutes', -1, 5, 90)}
                  onPlus={() => adjustNumber('focus_minutes', 1, 5, 90)}
                />
              </div>

              <div
                className="flex items-center justify-between gap-3 py-3"
                style={{ borderColor: 'var(--ff-border-subtle)' }}
              >
                <span className="text-sm" style={{ color: 'var(--ff-text-secondary)' }}>
                  Pause courte
                </span>
                <Stepper
                  value={`${draft.short_break_minutes} min`}
                  onMinus={() => adjustNumber('short_break_minutes', -1, 1, 30)}
                  onPlus={() => adjustNumber('short_break_minutes', 1, 1, 30)}
                />
              </div>

              <div
                className="flex items-center justify-between gap-3 py-3"
                style={{ borderColor: 'var(--ff-border-subtle)' }}
              >
                <span className="text-sm" style={{ color: 'var(--ff-text-secondary)' }}>
                  Pause longue
                </span>
                <Stepper
                  value={`${draft.long_break_minutes} min`}
                  onMinus={() => adjustNumber('long_break_minutes', -1, 5, 60)}
                  onPlus={() => adjustNumber('long_break_minutes', 1, 5, 60)}
                />
              </div>

              <div
                className="flex items-center justify-between gap-3 py-3 last:pb-1"
                style={{ borderColor: 'var(--ff-border-subtle)' }}
              >
                <span className="text-sm" style={{ color: 'var(--ff-text-secondary)' }}>
                  Objectif quotidien
                </span>
                <Stepper
                  value={`${draft.daily_goal_sessions} sess.`}
                  onMinus={() => adjustNumber('daily_goal_sessions', -1, 1, 20)}
                  onPlus={() => adjustNumber('daily_goal_sessions', 1, 1, 20)}
                />
              </div>
            </div>
          </div>

          <div
            className="mt-6 divide-y border-t pt-4"
            style={{ borderColor: 'var(--ff-border)' }}
          >
            <div
              className="flex items-center justify-between py-2.5 first:pt-0"
              style={{ borderColor: 'var(--ff-border-subtle)' }}
            >
              <span className="text-sm" style={{ color: 'var(--ff-text-secondary)' }}>
                Son des notifications
              </span>
              <ToggleSwitch
                checked={draft.sound_enabled}
                onChange={(val) => setDraft((p) => ({ ...p, sound_enabled: val }))}
                accentColor={previewPalette.accent}
              />
            </div>

            <div
              className="flex items-center justify-between py-2.5"
              style={{ borderColor: 'var(--ff-border-subtle)' }}
            >
              <span className="text-sm" style={{ color: 'var(--ff-text-secondary)' }}>
                Mode sombre
              </span>
              <ToggleSwitch
                checked={draft.dark_mode}
                onChange={(val) => setDraft((p) => ({ ...p, dark_mode: val }))}
                accentColor={previewPalette.accent}
              />
            </div>

            {notifPermission !== 'unsupported' && (
              <div
                className="flex items-center justify-between gap-3 py-2.5 last:pb-0"
                style={{ borderColor: 'var(--ff-border-subtle)' }}
              >
                <span className="text-sm" style={{ color: 'var(--ff-text-secondary)' }}>
                  Notifications système
                </span>
                {notifPermission === 'granted' ? (
                  <span
                    className="inline-flex items-center gap-1.5 text-xs font-medium"
                    style={{ color: 'var(--ff-positive)' }}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Activées</span>
                  </span>
                ) : notifPermission === 'denied' ? (
                  <span className="text-xs" style={{ color: 'var(--ff-text-muted)' }}>
                    Bloquées
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleRequestNotifications()}
                    className="rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--ff-card-hover)]"
                    style={{
                      backgroundColor: 'var(--ff-input)',
                      borderColor: 'var(--ff-border-strong)',
                      color: 'var(--ff-text)',
                    }}
                  >
                    Autoriser
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Apparence + Raccourcis */}
        <div className="flex flex-col gap-5">
          <section
            aria-label="Apparence"
            className="rounded-xl border p-5 md:p-6"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
              boxShadow: 'var(--ff-shadow-card)',
            }}
          >
            <h2
              className="mb-4 text-sm font-semibold tracking-tight"
              style={{ color: 'var(--ff-text)' }}
            >
              Apparence
            </h2>

            <div className="mb-4 flex items-center justify-between gap-4">
              <label
                htmlFor="theme-select"
                className="text-sm"
                style={{ color: 'var(--ff-text-secondary)' }}
              >
                Accent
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
                  className="appearance-none rounded-lg border py-1.5 pl-8 pr-8 text-xs font-medium outline-none transition-colors"
                  style={{
                    backgroundColor: 'var(--ff-input)',
                    borderColor: 'var(--ff-border-strong)',
                    color: 'var(--ff-text)',
                  }}
                >
                  {THEMES.map((t) => (
                    <option
                      key={t}
                      value={t}
                      style={{
                        backgroundColor: draft.dark_mode ? '#131317' : '#FFFFFF',
                        color: draft.dark_mode ? '#F2F2F4' : '#111318',
                      }}
                    >
                      {t}
                    </option>
                  ))}
                </select>
                <span
                  className="pointer-events-none absolute left-3 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full"
                  style={{ backgroundColor: previewPalette.accent }}
                />
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                  style={{ color: 'var(--ff-text-muted)' }}
                />
              </div>
            </div>

            {/* Minimal UI miniature preview reflecting accent & light/dark mode */}
            <div
              className="flex h-28 w-full items-center justify-center rounded-lg border p-4 transition-colors"
              style={{
                backgroundColor: previewBg,
                borderColor: previewBorder,
              }}
            >
              <div
                className="flex w-full max-w-[260px] items-center justify-between rounded-lg border px-4 py-3"
                style={{
                  backgroundColor: previewCard,
                  borderColor: previewBorder,
                }}
              >
                <div className="flex items-center gap-3">
                  <svg width="34" height="34" viewBox="0 0 36 36">
                    <circle
                      cx="18"
                      cy="18"
                      r="14"
                      fill="none"
                      stroke={previewBorder}
                      strokeWidth="3"
                    />
                    <circle
                      cx="18"
                      cy="18"
                      r="14"
                      fill="none"
                      stroke={previewPalette.accent}
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeDasharray="62 88"
                      transform="rotate(-90 18 18)"
                    />
                  </svg>
                  <div>
                    <div
                      className="font-mono-tabular text-sm font-semibold leading-tight"
                      style={{ color: previewText }}
                    >
                      {String(draft.focus_minutes).padStart(2, '0')}:00
                    </div>
                    <div className="text-[11px]" style={{ color: previewMuted }}>
                      {draft.theme_name}
                    </div>
                  </div>
                </div>
                <div
                  className="h-6 w-11 rounded-md"
                  style={{ backgroundColor: previewPalette.accent }}
                />
              </div>
            </div>

            <div className="mt-4 flex justify-end empty:hidden">
              <PWAInstallButton accentColor={previewPalette.accent} />
            </div>
          </section>

          <section
            aria-label="Raccourcis clavier"
            className="flex-1 rounded-xl border p-5 md:p-6"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
              boxShadow: 'var(--ff-shadow-card)',
            }}
          >
            <h2
              className="mb-4 text-sm font-semibold tracking-tight"
              style={{ color: 'var(--ff-text)' }}
            >
              Raccourcis clavier
            </h2>

            <div
              className="divide-y"
              style={{ borderColor: 'var(--ff-border-subtle)' }}
            >
              <div
                className="flex items-center justify-between py-3 first:pt-1"
                style={{ borderColor: 'var(--ff-border-subtle)' }}
              >
                <span className="text-sm" style={{ color: 'var(--ff-text-secondary)' }}>
                  Démarrer / Pause
                </span>
                <kbd className="ff-kbd min-w-[68px] text-center">Espace</kbd>
              </div>

              <div
                className="flex items-center justify-between py-3 last:pb-1"
                style={{ borderColor: 'var(--ff-border-subtle)' }}
              >
                <span className="text-sm" style={{ color: 'var(--ff-text-secondary)' }}>
                  Réinitialiser
                </span>
                <kbd className="ff-kbd min-w-[68px] text-center">R</kbd>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div
        className="flex flex-col-reverse items-stretch justify-between gap-3 border-t pt-5 sm:flex-row sm:items-center sm:gap-4"
        style={{ borderColor: 'var(--ff-border)' }}
      >
        <button
          type="button"
          onClick={() => void handleReset()}
          className="ff-press inline-flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-medium whitespace-nowrap hover:bg-[var(--ff-card-hover)] sm:py-2"
          style={{
            backgroundColor: 'var(--ff-card)',
            borderColor: 'var(--ff-border-strong)',
            color: 'var(--ff-text-secondary)',
          }}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Réinitialiser par défaut</span>
        </button>

        <button
          type="button"
          onClick={() => void handleSave()}
          className="ff-press inline-flex items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-xs font-medium text-white whitespace-nowrap hover:brightness-105 sm:py-2"
          style={{
            backgroundColor: previewPalette.accent,
            boxShadow: 'var(--ff-btn-shadow)',
          }}
        >
          <Check className="h-3.5 w-3.5" />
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
    className="flex shrink-0 items-center rounded-lg border p-0.5"
    style={{
      backgroundColor: 'var(--ff-input)',
      borderColor: 'var(--ff-border-strong)',
    }}
  >
    <button
      type="button"
      onClick={onMinus}
      aria-label="Diminuer"
      className="ff-press flex h-7 w-7 items-center justify-center rounded-md hover:bg-[var(--ff-card-hover)]"
      style={{ color: 'var(--ff-text-secondary)' }}
    >
      <Minus className="h-3 w-3" />
    </button>
    <span
      className="font-mono-tabular min-w-[60px] px-1.5 text-center text-xs font-medium"
      style={{ color: 'var(--ff-text)' }}
    >
      {value}
    </span>
    <button
      type="button"
      onClick={onPlus}
      aria-label="Augmenter"
      className="ff-press flex h-7 w-7 items-center justify-center rounded-md hover:bg-[var(--ff-card-hover)]"
      style={{ color: 'var(--ff-text-secondary)' }}
    >
      <Plus className="h-3 w-3" />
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
    className="relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200"
    style={{
      backgroundColor: checked ? accentColor : 'var(--ff-track)',
      boxShadow: checked ? 'none' : 'inset 0 0 0 1px var(--ff-border)',
    }}
  >
    <span
      className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
        checked ? 'translate-x-4' : 'translate-x-0'
      }`}
    />
  </button>
);
