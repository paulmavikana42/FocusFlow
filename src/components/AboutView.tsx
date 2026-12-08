import React from 'react';
import { Clock, Keyboard } from 'lucide-react';
import { ThemeName } from '../services/metricsService';
import { THEME_PALETTES } from '../utils/themes';
import { HourglassLogo } from './HourglassLogo';

interface AboutViewProps {
  themeName: ThemeName;
}

export const AboutView: React.FC<AboutViewProps> = ({ themeName }) => {
  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 md:py-8 lg:px-10">
      <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--ff-text)' }}>
        À propos
      </h1>

      {/* FocusFlow overview */}
      <div
        className="flex flex-col gap-4 rounded-2xl border p-6 sm:flex-row sm:items-center sm:justify-between"
        style={{
          backgroundColor: 'var(--ff-card)',
          borderColor: 'var(--ff-border)',
        }}
      >
        <div className="flex items-center gap-4">
          <div
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl"
            style={{ backgroundColor: palette.accentSoft }}
          >
            <HourglassLogo size={32} themeName={themeName} />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg font-bold" style={{ color: 'var(--ff-text)' }}>
                FocusFlow
              </h2>
              <span className="text-xs font-medium" style={{ color: 'var(--ff-text-muted)' }}>
                · Édition Web
              </span>
            </div>
            <p className="mt-1 text-sm" style={{ color: 'var(--ff-text-muted)' }}>
              Un espace minimaliste conçu pour protéger votre attention et suivre votre progression au quotidien.
            </p>
          </div>
        </div>
      </div>

      {/* 2-Column Side-by-Side Blocks on Desktop */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Pomodoro method */}
        <div
          className="flex flex-col justify-between rounded-2xl border p-6"
          style={{
            backgroundColor: 'var(--ff-card)',
            borderColor: 'var(--ff-border)',
          }}
        >
          <div>
            <div className="mb-4 flex items-center gap-2.5">
              <Clock className="h-5 w-5" style={{ color: palette.accentLight }} />
              <h2 className="text-base font-semibold" style={{ color: 'var(--ff-text)' }}>
                La méthode Pomodoro
              </h2>
            </div>

            <p className="text-sm leading-relaxed" style={{ color: 'var(--ff-text-muted)' }}>
              La technique Pomodoro repose sur l&apos;alternance structurée de blocs de concentration intense et de courtes pauses réparatrices afin d&apos;éviter la fatigue mentale.
            </p>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              {
                step: '01. Concentration',
                desc: '25 minutes dédiées à une seule tâche sans distraction.',
              },
              {
                step: '02. Pause courte',
                desc: '5 minutes pour relâcher la pression et s’hydrater.',
              },
              {
                step: '03. Pause longue',
                desc: '15 minutes après chaque cycle de 4 sessions.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-xl border p-4"
                style={{
                  backgroundColor: 'var(--ff-subtle-surface)',
                  borderColor: 'var(--ff-border)',
                }}
              >
                <div
                  className="mb-1.5 text-sm font-semibold"
                  style={{ color: 'var(--ff-text)' }}
                >
                  {item.step}
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--ff-text-muted)' }}>
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Keyboard shortcuts summary table */}
        <div
          className="rounded-2xl border p-6"
          style={{
            backgroundColor: 'var(--ff-card)',
            borderColor: 'var(--ff-border)',
          }}
        >
          <div className="mb-4 flex items-center gap-2.5">
            <Keyboard className="h-5 w-5" style={{ color: palette.accentLight }} />
            <h2 className="text-base font-semibold" style={{ color: 'var(--ff-text)' }}>
              Raccourcis clavier
            </h2>
          </div>

          <div
            className="overflow-x-auto rounded-xl border"
            style={{ borderColor: 'var(--ff-border)' }}
          >
            <table className="w-full text-left text-sm">
              <thead>
                <tr
                  className="border-b"
                  style={{
                    backgroundColor: 'var(--ff-subtle-surface)',
                    borderColor: 'var(--ff-border)',
                  }}
                >
                  <th className="px-4 py-3 font-medium" style={{ color: 'var(--ff-text-muted)' }}>
                    Touche
                  </th>
                  <th className="px-4 py-3 font-medium" style={{ color: 'var(--ff-text-muted)' }}>
                    Action
                  </th>
                  <th className="px-4 py-3 font-medium" style={{ color: 'var(--ff-text-muted)' }}>
                    Portée
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--ff-border)' }}>
                <tr>
                  <td className="px-4 py-3">
                    <kbd
                      className="rounded-lg border px-2.5 py-1 text-xs font-semibold"
                      style={{
                        backgroundColor: 'var(--ff-input)',
                        borderColor: 'var(--ff-border)',
                        color: 'var(--ff-text)',
                      }}
                    >
                      Space
                    </kbd>
                  </td>
                  <td className="px-4 py-3" style={{ color: 'var(--ff-text)' }}>
                    Démarrer ou mettre en pause
                  </td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--ff-text-muted)' }}>
                    Globale
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3">
                    <kbd
                      className="rounded-lg border px-2.5 py-1 text-xs font-semibold"
                      style={{
                        backgroundColor: 'var(--ff-input)',
                        borderColor: 'var(--ff-border)',
                        color: 'var(--ff-text)',
                      }}
                    >
                      R
                    </kbd>
                  </td>
                  <td className="px-4 py-3" style={{ color: 'var(--ff-text)' }}>
                    Réinitialiser la session
                  </td>
                  <td className="px-4 py-3 text-xs" style={{ color: 'var(--ff-text-muted)' }}>
                    Globale
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
