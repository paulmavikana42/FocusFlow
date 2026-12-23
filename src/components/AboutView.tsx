/**
 * @file src/components/AboutView.tsx
 * @description Page À propos sobre et structurée : présentation éditoriale,
 * explorateur interactif du cycle synchronisé avec les réglages actifs,
 * principes d'ingénierie en grille hairline, raccourcis et rythme configuré.
 */
import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  SlidersHorizontal,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  ThemeName,
  UserSettings,
} from '../services/metricsService';
import { THEME_PALETTES } from '../utils/themes';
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
        label: 'Focus',
        fullLabel: 'Concentration',
        minutes: settings.focus_minutes,
        summary:
          'Un bloc sans interruption dédié à une seule tâche prioritaire.',
        tip: 'Associez une tâche active sous le minuteur pour mesurer votre précision d’estimation.',
      },
      {
        id: 'short_break' as const,
        index: '02',
        label: 'Courte',
        fullLabel: 'Pause courte',
        minutes: settings.short_break_minutes,
        summary:
          'Relâchez l’attention visuelle entre deux blocs de travail.',
        tip: 'Éloignez-vous de l’écran quelques minutes pour préserver votre endurance.',
      },
      {
        id: 'long_break' as const,
        index: '03',
        label: 'Longue',
        fullLabel: 'Pause longue',
        minutes: settings.long_break_minutes,
        summary:
          'Récupération profonde déclenchée automatiquement toutes les 4 sessions.',
        tip: 'Faites le point sur vos tâches terminées avant d’entamer le cycle suivant.',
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
        'Le décompte repose sur l’heure système exacte. Verrouillage d’écran ou coupure réseau : votre session reprend sans dérive.',
    },
    {
      number: '02',
      title: 'Hors-ligne natif & synchronisation',
      description:
        'Sessions et tâches sont enregistrées instantanément en local, puis synchronisées automatiquement dès le retour de la connexion.',
    },
    {
      number: '03',
      title: 'Coach IA Gemini & moteur local',
      description:
        'En ligne, Gemini synthétise vos 16 métriques anonymisées. Hors-ligne, l’analyse locale prend le relais sans interruption.',
    },
  ];

  const shortcuts = [
    {
      keys: ['Espace'],
      action: 'Démarrer ou mettre en pause',
      context: 'Minuteur',
    },
    {
      keys: ['R'],
      action: 'Réinitialiser la session en cours',
      context: 'Minuteur',
    },
    {
      keys: ['Glisser'],
      action: 'Inspecter barres et courbes point par point',
      context: 'Statistiques',
    },
  ];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8 lg:px-10">
      {/* Header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h1
          className="text-xl font-semibold tracking-tight md:text-2xl"
          style={{ color: 'var(--ff-text)' }}
        >
          À propos
        </h1>
        <p className="text-xs" style={{ color: 'var(--ff-text-muted)' }}>
          FocusFlow · Web · PWA mobile · Desktop Windows
        </p>
      </div>

      {/* Editorial Hero Split (single elevation, hairline divider — no nested card, no glow orb) */}
      <section
        aria-label="Présentation de FocusFlow"
        className="overflow-hidden rounded-xl border"
        style={{
          backgroundColor: 'var(--ff-card)',
          borderColor: 'var(--ff-border)',
          boxShadow: 'var(--ff-shadow-card)',
        }}
      >
        <div className="grid grid-cols-1 divide-y lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Left editorial column */}
          <div
            className="flex flex-col justify-between gap-6 p-6 sm:p-7 lg:col-span-7"
            style={{ borderColor: 'var(--ff-border)' }}
          >
            <div>
              <div className="mb-5 flex items-center gap-2.5">
                <HourglassLogo size={20} themeName={themeName} />
                <span
                  className="text-sm font-semibold tracking-tight"
                  style={{ color: 'var(--ff-text)' }}
                >
                  FocusFlow
                </span>
              </div>

              <h2
                className="max-w-lg text-2xl font-semibold leading-snug tracking-tight sm:text-[26px]"
                style={{ color: 'var(--ff-text)', textWrap: 'balance' }}
              >
                Un espace calme pour protéger votre attention et suivre votre progression réelle.
              </h2>
              <p
                className="mt-3 max-w-lg text-sm leading-relaxed"
                style={{ color: 'var(--ff-text-secondary)' }}
              >
                Minuteur Pomodoro haute précision, gestion de tâches orientée estimation et statistiques exploitables, conçus pour fonctionner sans friction en ligne comme hors-ligne.
              </p>
            </div>

            {onNavigateTab && (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateTab('focus')}
                  className="ff-press inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:brightness-105"
                  style={{
                    backgroundColor: palette.accent,
                    boxShadow: 'var(--ff-btn-shadow)',
                  }}
                >
                  <span>Ouvrir le minuteur</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigateTab('stats')}
                  className="ff-press inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-medium whitespace-nowrap hover:bg-[var(--ff-card-hover)]"
                  style={{
                    backgroundColor: 'var(--ff-input)',
                    borderColor: 'var(--ff-border-strong)',
                    color: 'var(--ff-text)',
                  }}
                >
                  <span>Voir les statistiques</span>
                  <ArrowUpRight className="h-3.5 w-3.5" style={{ color: 'var(--ff-text-muted)' }} />
                </button>
              </div>
            )}
          </div>

          {/* Right interactive cycle explorer (no nested bordered box) */}
          <div
            className="flex flex-col justify-between p-6 sm:p-7 lg:col-span-5"
            style={{
              backgroundColor: 'var(--ff-subtle-surface)',
              borderColor: 'var(--ff-border)',
            }}
          >
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span
                  className="text-xs font-semibold"
                  style={{ color: 'var(--ff-text)' }}
                >
                  Cycle Pomodoro actif
                </span>
                <span
                  className="font-mono-tabular text-xs"
                  style={{ color: 'var(--ff-text-muted)' }}
                >
                  {totalCycleMinutes} min / cycle
                </span>
              </div>

              <div
                role="tablist"
                aria-label="Phases du cycle"
                className="mt-4 grid grid-cols-3 gap-0.5 rounded-lg border p-1"
                style={{
                  backgroundColor: 'var(--ff-input)',
                  borderColor: 'var(--ff-border)',
                }}
              >
                {phases.map((phase) => {
                  const isActive = phase.id === selectedPhase;
                  return (
                    <button
                      key={phase.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setSelectedPhase(phase.id)}
                      className="ff-press rounded-md px-2 py-1.5 text-center text-xs font-medium whitespace-nowrap"
                      style={
                        isActive
                          ? {
                              backgroundColor: 'var(--ff-elevated)',
                              color: 'var(--ff-text)',
                              boxShadow: 'var(--ff-shadow-segment)',
                            }
                          : { color: 'var(--ff-text-muted)' }
                      }
                    >
                      {phase.label}
                    </button>
                  );
                })}
              </div>

              <div key={activePhase.id} className="ff-popover-enter">
                <div className="mt-6 flex items-baseline justify-between gap-3">
                <div>
                  <div
                    className="font-kbd text-[11px]"
                    style={{ color: 'var(--ff-accent-light)' }}
                  >
                    Étape {activePhase.index}
                  </div>
                  <div
                    className="mt-1 text-lg font-semibold tracking-tight"
                    style={{ color: 'var(--ff-text)' }}
                  >
                    {activePhase.fullLabel}
                  </div>
                </div>
                <div
                  className="font-mono-tabular text-2xl font-semibold tracking-tight"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {activePhase.minutes}
                  <span
                    className="ml-1 text-xs font-normal"
                    style={{ color: 'var(--ff-text-muted)' }}
                  >
                    min
                  </span>
                </div>
              </div>

                <p
                  className="mt-2.5 text-xs leading-relaxed"
                  style={{ color: 'var(--ff-text-secondary)' }}
                >
                  {activePhase.summary}
                </p>
              </div>
            </div>

            <div
              className="mt-5 border-t pt-3 text-xs leading-relaxed"
              style={{
                borderColor: 'var(--ff-border)',
                color: 'var(--ff-text-muted)',
              }}
            >
              <strong className="font-medium" style={{ color: 'var(--ff-text-secondary)' }}>
                Conseil :
              </strong>{' '}
              {activePhase.tip}
            </div>
          </div>
        </div>
      </section>

      {/* Architectural Pillars */}
      <section
        aria-label="Principes d'architecture"
        className="overflow-hidden rounded-xl border"
        style={{
          backgroundColor: 'var(--ff-card)',
          borderColor: 'var(--ff-border)',
          boxShadow: 'var(--ff-shadow-card)',
        }}
      >
        <div className="grid grid-cols-1 divide-y md:grid-cols-3 md:divide-x md:divide-y-0">
          {pillars.map((pillar) => (
            <div
              key={pillar.number}
              className="flex flex-col gap-2.5 p-5 sm:p-6"
              style={{ borderColor: 'var(--ff-border)' }}
            >
              <span
                className="font-kbd text-xs"
                style={{ color: 'var(--ff-accent-light)' }}
              >
                {pillar.number}.
              </span>
              <h3
                className="text-sm font-semibold leading-snug"
                style={{ color: 'var(--ff-text)' }}
              >
                {pillar.title}
              </h3>
              <p
                className="text-xs leading-relaxed"
                style={{ color: 'var(--ff-text-secondary)' }}
              >
                {pillar.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Bottom Split: Shortcuts + Active Settings */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <section
          aria-label="Raccourcis et gestes"
          className="rounded-xl border p-5 sm:p-6"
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
            Raccourcis &amp; gestes
          </h2>

          <div
            className="divide-y"
            style={{ borderColor: 'var(--ff-border-subtle)' }}
          >
            {shortcuts.map((item) => (
              <div
                key={item.action}
                className="flex items-center justify-between gap-4 py-3 first:pt-1 last:pb-1"
                style={{ borderColor: 'var(--ff-border-subtle)' }}
              >
                <div className="min-w-0">
                  <div
                    className="text-sm font-medium"
                    style={{ color: 'var(--ff-text-secondary)' }}
                  >
                    {item.action}
                  </div>
                  <div className="text-xs" style={{ color: 'var(--ff-text-muted)' }}>
                    {item.context}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {item.keys.map((keyLabel) => (
                    <kbd key={keyLabel} className="ff-kbd whitespace-nowrap">
                      {keyLabel}
                    </kbd>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section
          aria-label="Votre rythme actif"
          className="rounded-xl border p-5 sm:p-6"
          style={{
            backgroundColor: 'var(--ff-card)',
            borderColor: 'var(--ff-border)',
            boxShadow: 'var(--ff-shadow-card)',
          }}
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2
              className="text-sm font-semibold tracking-tight"
              style={{ color: 'var(--ff-text)' }}
            >
              Rythme configuré
            </h2>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('settings')}
                className="inline-flex items-center gap-1.5 text-xs font-medium transition-opacity hover:opacity-80"
                style={{ color: 'var(--ff-accent-light)' }}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Ajuster</span>
              </button>
            )}
          </div>

          <div
            className="divide-y"
            style={{ borderColor: 'var(--ff-border-subtle)' }}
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
                className="flex items-center justify-between gap-4 py-3 first:pt-1 last:pb-1 text-sm"
                style={{ borderColor: 'var(--ff-border-subtle)' }}
              >
                <span style={{ color: 'var(--ff-text-secondary)' }}>
                  {row.label}
                </span>
                <span
                  className="font-mono-tabular font-medium"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <footer
        className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs"
        style={{ color: 'var(--ff-text-muted)' }}
      >
        <span>FocusFlow</span>
        <span>Sauvegarde locale et synchronisation cloud</span>
      </footer>
    </div>
  );
};
