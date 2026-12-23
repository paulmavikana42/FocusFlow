/**
 * @file src/components/BackgroundWaves.tsx
 * @description Fond architectural sobre : trame de points ultra-discrète (masquée radialement)
 * et légère vignette supérieure neutre teintée à très faible opacité par le thème actif.
 * Remplace les halos/vagues saturés pour un rendu de logiciel de bureau épuré.
 */
import React from 'react';
import { ThemeName } from '../services/metricsService';
import { hexToRgba, THEME_PALETTES } from '../utils/themes';

interface BackgroundWavesProps {
  themeName?: ThemeName;
  opacity?: number;
}

export const BackgroundWaves: React.FC<BackgroundWavesProps> = ({
  themeName = 'Violet',
  opacity = 0.55,
}) => {
  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;
  const ambientStrength = Math.min(0.055, Math.max(0.02, opacity * 0.08));

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      {/* Whisper-quiet top ambient wash */}
      <div
        className="absolute inset-x-0 top-0 h-[420px]"
        style={{
          background: `radial-gradient(60% 100% at 50% 0%, ${hexToRgba(
            palette.accent,
            ambientStrength
          )} 0%, ${hexToRgba(palette.accent, 0)} 100%)`,
        }}
      />

      {/* Precision subtle dot grid faded at edges */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(var(--ff-border) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
          opacity: opacity > 0.35 ? 0.45 : 0.25,
          maskImage:
            'radial-gradient(ellipse 75% 65% at 50% 35%, black 20%, transparent 100%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 75% 65% at 50% 35%, black 20%, transparent 100%)',
        }}
      />
    </div>
  );
};
