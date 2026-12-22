/**
 * @file src/components/AboutView.tsx
 * @description Page éditoriale **À propos** alignée sur la charte visuelle de l'application.
 *
 * Contenu :
 * - Hero éditorial avec accès directs vers le minuteur et les statistiques.
 * - Explorateur interactif du cycle Pomodoro (*Concentration*, *Pause courte*, *Pause longue*)
 *   synchronisé en direct avec les durées configurées (`settings`).
 * - 3 piliers d'architecture (horloge réelle, hors-ligne/sync, Coach IA Gemini/local).
 * - Raccourcis clavier/tactiles et récapitulatif du rythme actif avec lien vers les réglages.
 */
import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  Cpu,
  Keyboard,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  ThemeName,
  UserSettings,
} from '../services/metricsService';
import { hexToRgba, THEME_PALETTES } from '../utils/themes';
import { HourglassLogo } from './HourglassLogo';

interface AboutViewProps {
  themeName: ThemeName;
  settings?: UserSettings;
  onNavigateTab?: (tab: 'focus' | 'stats' | 'settings') => void;
}

type CyclePhaseId = 'focus' | 'short_break' | 'long_break';

export const AboutView: React.FC<AboutViewProps> = ({
  themeName,
  settings = DEFAULT_SETTINGS,
  onNavigateTab,
}) => {
  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;
  const [selectedPhase, setSelectedPhase] = useState<CyclePhaseId>('focus');

  const phases = useMemo(
    () => [
      {
        id: 'focus' as const,
        index: '01',
        label: 'Concentration',
        minutes: settings.focus_minutes,
        summary:
          'Un bloc sans interruption dédié à une seule tâche prioritaire.',
        tip: 'Liez une tâche active sous le minuteur pour suivre votre précision réelle.',
      },
      {
        id: 'short_break' as const,
        index: '02',
        label: 'Pause courte',
        minutes: settings.short_break_minutes,
        summary:
          'Relâchez l’attention visuelle et hydratez-vous entre deux blocs.',
        tip: 'Éloignez-vous de l’écran quelques minutes pour préserver votre endurance.',
      },
      {
        id: 'long_break' as const,
        index: '03',
        label: 'Pause longue',
        minutes: settings.long_break_minutes,
        summary:
          'Récupération profonde déclenchée automatiquement toutes les 4 sessions.',
        tip: 'Idéal pour faire le point sur vos tâches terminées avant le cycle suivant.',
      },
    ],
    [settings.focus_minutes, settings.short_break_minutes, settings.long_break_minutes]
  );

  const activePhase = phases.find((p) => p.id === selectedPhase) ?? phases[0];

  const totalCycleMinutes =
    settings.focus_minutes * 4 +
    settings.short_break_minutes * 3 +
    settings.long_break_minutes;

  const pillars = [
    {
      number: '01',
      title: 'Minuteur indexé sur l’horloge réelle',
      description:
        'Le décompte s’appuie sur l’heure système exacte. Verrouillage d’écran ou coupure LTE : votre session reprend sans dérive.',
      icon: Clock,
    },
    {
      number: '02',
      title: 'Hors-ligne natif & synchronisation fluide',
      description:
        'Chaque session et chaque tâche sont enregistrées instantanément en local, puis synchronisées dès que le réseau revient.',
      icon: ShieldCheck,
    },
    {
      number: '03',
      title: 'Coach IA Gemini & analyse locale',
      description:
        'En ligne, Gemini synthétise vos habitudes et votre précision d’estimation. Sans connexion, le moteur local prend le relais.',
      icon: Sparkles,
    },
  ];

  const shortcuts = [
    {
      keys: ['Espace'],
      action: 'Démarrer ou mettre en pause le minuteur',
      context: 'Minuteur',
    },
    {
      keys: ['R'],
      action: 'Réinitialiser la session en cours',
      context: 'Minuteur',
    },
    {
      keys: ['Glisser'],
      action: 'Explorer les barres et courbes minute par minute',
      context: 'Statistiques',
    },
  ];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 md:gap-7 md:py-8 lg:px-10">
      {/* Header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h1
          className="text-xl font-bold tracking-tight md:text-2xl"
          style={{ color: 'var(--ff-text)' }}
        >
          À propos
        </h1>
        <p className="text-xs font-medium" style={{ color: 'var(--ff-text-muted)' }}>
          FocusFlow · Espace de concentration &amp; suivi Pomodoro
        </p>
      </div>

      {/* Hero Showcase: Editorial Overview + Interactive Cycle Explorer */}
      <section
        aria-label="Présentation de FocusFlow"
        className="relative overflow-hidden rounded-2xl border p-6 sm:p-8"
        style={{
          backgroundColor: 'var(--ff-card)',
          borderColor: 'var(--ff-border)',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full"
          style={{
            background: `radial-gradient(circle at center, ${hexToRgba(
              palette.accent,
              0.16
            )} 0%, ${hexToRgba(palette.accent, 0.06)} 45%, ${hexToRgba(
              palette.accent,
              0
            )} 72%)`,
          }}
        />

        <div className="relative grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          {/* Left editorial pitch */}
          <div className="flex flex-col gap-5 lg:col-span-7">
            <div className="flex items-center gap-3.5">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border"
                style={{
                  backgroundColor: palette.accentSoft,
                  borderColor: 'var(--ff-border)',
                }}
              >
                <HourglassLogo size={26} themeName={themeName} />
              </div>
              <div>
                <div
                  className="text-base font-bold tracking-tight"
                  style={{ color: 'var(--ff-text)' }}
                >
                  FocusFlow
                </div>
                <div
                  className="text-xs"
                  style={{ color: 'var(--ff-text-muted)' }}
                >
                  Web · PWA mobile · Desktop Windows
                </div>
              </div>
            </div>

            <div className="max-w-xl">
              <h2
                className="text-2xl font-bold leading-snug tracking-tight sm:text-[28px]"
                style={{ color: 'var(--ff-text)', textWrap: 'balance' }}
              >
                Protégez votre attention et mesurez votre progression réelle.
              </h2>
              <p
                className="mt-3 text-sm leading-relaxed sm:text-[15px]"
                style={{ color: 'var(--ff-text-muted)' }}
              >
                FocusFlow combine un minuteur Pomodoro haute précision, un suivi de tâches orienté estimation et des statistiques exploitables pour vous aider à travailler par blocs sereins, en ligne comme hors-ligne.
              </p>
            </div>

            {onNavigateTab && (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigateTab('focus')}
                  className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition hover:brightness-110 active:scale-[0.98]"
                  style={{
                    background: `linear-gradient(135deg, ${palette.accentLight} 0%, ${palette.accent} 100%)`,
                    boxShadow: `0 6px 20px -4px ${palette.accentGlow}`,
                  }}
                >
                  <span>Retourner au minuteur</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigateTab('stats')}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-medium transition hover:brightness-110"
                  style={{
                    backgroundColor: 'var(--ff-subtle-surface)',
                    borderColor: 'var(--ff-border)',
                    color: 'var(--ff-text)',
                  }}
                >
                  <span>Voir mes statistiques</span>
                  <ArrowUpRight className="h-3.5 w-3.5" style={{ color: 'var(--ff-text-muted)' }} />
                </button>
              </div>
            )}
          </div>

          {/* Right interactive rhythm explorer synced with user's active settings */}
          <div
            className="flex flex-col justify-between rounded-xl border p-5 lg:col-span-5"
            style={{
              backgroundColor: 'var(--ff-subtle-surface)',
              borderColor: 'var(--ff-border)',
            }}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-xs font-semibold"
                  style={{ color: 'var(--ff-text)' }}
                >
                  Votre cycle Pomodoro
                </span>
                <span
                  className="text-xs tabular-nums"
                  style={{ color: 'var(--ff-text-muted)' }}
                >
                  {totalCycleMinutes} min / cycle complet
                </span>
              </div>

              {/* Segmented selector */}
              <div
                className="mt-3.5 grid grid-cols-3 gap-1 rounded-xl border p-1"
                style={{
                  backgroundColor: 'var(--ff-card)',
                  borderColor: 'var(--ff-border)',
                }}
              >
                {phases.map((phase) => {
                  const isActive = phase.id === selectedPhase;
                  return (
                    <button
                      key={phase.id}
                      type="button"
                      onClick={() => setSelectedPhase(phase.id)}
                      className="rounded-lg px-2 py-2 text-center text-xs font-medium transition"
                      style={
                        isActive
                          ? {
                              backgroundColor: palette.accent,
                              color: '#FFFFFF',
                            }
                          : { color: 'var(--ff-text-muted)' }
                      }
                    >
                      {phase.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 flex items-baseline justify-between gap-3">
                <div>
                  <div
                    className="text-xs font-medium"
                    style={{ color: palette.accentLight }}
                  >
                    Étape {activePhase.index}
                  </div>
                  <div
                    className="mt-0.5 text-lg font-bold"
                    style={{ color: 'var(--ff-text)' }}
                  >
                    {activePhase.label}
                  </div>
                </div>
                <div
                  className="text-2xl font-bold tabular-nums"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {activePhase.minutes} min
                </div>
              </div>

              <p
                className="mt-2.5 text-xs leading-relaxed"
                style={{ color: 'var(--ff-text-muted)' }}
              >
                {activePhase.summary}
              </p>
            </div>

            <div
              className="mt-4 border-t pt-3 text-xs leading-relaxed"
              style={{
                borderColor: 'var(--ff-border)',
                color: 'var(--ff-text-muted)',
              }}
            >
              <strong className="font-semibold" style={{ color: 'var(--ff-text)' }}>
                Conseil :
              </strong>{' '}
              {activePhase.tip}
            </div>
          </div>
        </div>
      </section>

      {/* Architectural Pillars: Hairline 3-column grid (no nested card clutter) */}
      <section
        aria-label="Principes et fiabilité"
        className="rounded-2xl border"
        style={{
          backgroundColor: 'var(--ff-card)',
          borderColor: 'var(--ff-border)',
        }}
      >
        <div
          className="grid grid-cols-1 divide-y md:grid-cols-3 md:divide-x md:divide-y-0"
          style={{ borderColor: 'var(--ff-border)' }}
        >
          {pillars.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.number}
                className="flex flex-col gap-3 p-6"
                style={{ borderColor: 'var(--ff-border)' }}
              >
                <div className="flex items-center justify-between">
                  <span
                    className="text-xs font-semibold tabular-nums"
                    style={{ color: palette.accentLight }}
                  >
                    {pillar.number}.
                  </span>
                  <Icon
                    className="h-4 w-4"
                    style={{ color: 'var(--ff-text-muted)' }}
                  />
                </div>
                <h3
                  className="text-sm font-semibold leading-snug"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {pillar.title}
                </h3>
                <p
                  className="text-xs leading-relaxed"
                  style={{ color: 'var(--ff-text-muted)' }}
                >
                  {pillar.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom Split: Shortcuts + Active Settings Summary */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Shortcuts */}
        <section
          aria-label="Raccourcis et gestes"
          className="flex flex-col justify-between rounded-2xl border p-6"
          style={{
            backgroundColor: 'var(--ff-card)',
            borderColor: 'var(--ff-border)',
          }}
        >
          <div>
            <div className="mb-4 flex items-center gap-2.5">
              <Keyboard className="h-4 w-4" style={{ color: palette.accentLight }} />
              <h2
                className="text-sm font-semibold md:text-base"
                style={{ color: 'var(--ff-text)' }}
              >
                Raccourcis &amp; gestes
              </h2>
            </div>

            <div
              className="divide-y"
              style={{ borderColor: 'var(--ff-border)' }}
            >
              {shortcuts.map((item) => (
                <div
                  key={item.action}
                  className="flex items-center justify-between gap-4 py-3.5 first:pt-1 last:pb-1"
                  style={{ borderColor: 'var(--ff-border)' }}
                >
                  <div className="min-w-0">
                    <div
                      className="text-xs font-medium sm:text-sm"
                      style={{ color: 'var(--ff-text)' }}
                    >
                      {item.action}
                    </div>
                    <div
                      className="mt-0.5 text-[11px]"
                      style={{ color: 'var(--ff-text-muted)' }}
                    >
                      {item.context}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {item.keys.map((keyLabel) => (
                      <kbd
                        key={keyLabel}
                        className="rounded-lg border px-2.5 py-1 text-xs font-semibold whitespace-nowrap"
                        style={{
                          backgroundColor: 'var(--ff-input)',
                          borderColor: 'var(--ff-border)',
                          color: 'var(--ff-text)',
                        }}
                      >
                        {keyLabel}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Active Configuration Overview */}
        <section
          aria-label="Votre rythme configuré"
          className="flex flex-col justify-between rounded-2xl border p-6"
          style={{
            backgroundColor: 'var(--ff-card)',
            borderColor: 'var(--ff-border)',
          }}
        >
          <div>
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Cpu className="h-4 w-4" style={{ color: palette.accentLight }} />
                <h2
                  className="text-sm font-semibold md:text-base"
                  style={{ color: 'var(--ff-text)' }}
                >
                  Votre rythme actif
                </h2>
              </div>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('settings')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium transition hover:brightness-110"
                  style={{ color: palette.accentLight }}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Ajuster</span>
                </button>
              )}
            </div>

            <div
              className="divide-y"
              style={{ borderColor: 'var(--ff-border)' }}
            >
              {[
                { label: 'Durée Focus', value: `${settings.focus_minutes} min` },
                {
                  label: 'Pause courte / longue',
                  value: `${settings.short_break_minutes} min / ${settings.long_break_minutes} min`,
                },
                {
                  label: 'Objectif quotidien',
                  value: `${settings.daily_goal_sessions} sessions`,
                },
                {
                  label: 'Thème actif',
                  value: `${settings.theme_name} · ${
                    settings.dark_mode ? 'Sombre' : 'Clair'
                  }`,
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-4 py-3 first:pt-1 last:pb-1 text-xs sm:text-sm"
                  style={{ borderColor: 'var(--ff-border)' }}
                >
                  <span style={{ color: 'var(--ff-text-muted)' }}>
                    {row.label}
                  </span>
                  <span
                    className="font-semibold tabular-nums"
                    style={{ color: 'var(--ff-text)' }}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Quiet Footer */}
      <footer
        className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs"
        style={{ color: 'var(--ff-text-muted)' }}
      >
        <span>FocusFlow · Productivité &amp; rythme Pomodoro</span>
        <span>Données synchronisées localement et sur le cloud</span>
      </footer>
    </div>
  );
};
