/**
 * @file src/components/BackgroundWaves.tsx
 * @description Arrière-plan décoratif SVG + halos radiaux multi-paliers dynamiquement
 * teintés par `THEME_PALETTES`. Utilise `hexToRgba()` sans `filter: blur()` pour garantir
 * un rendu lisse sans artefacts de banding ni coût GPU excessif.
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
  const g1Id = `ff-wave-g1-${themeName.replace(/\s+/g, '')}`;
  const g2Id = `ff-wave-g2-${themeName.replace(/\s+/g, '')}`;

  const topRightGlow = `radial-gradient(circle at center, ${hexToRgba(
    palette.accent,
    0.16
  )} 0%, ${hexToRgba(palette.accent, 0.1)} 24%, ${hexToRgba(
    palette.accent,
    0.045
  )} 48%, ${hexToRgba(palette.accent, 0.014)} 68%, ${hexToRgba(
    palette.accent,
    0
  )} 84%)`;

  const bottomLeftGlow = `radial-gradient(circle at center, ${hexToRgba(
    palette.wave1,
    0.18
  )} 0%, ${hexToRgba(palette.wave1, 0.11)} 24%, ${hexToRgba(
    palette.wave1,
    0.045
  )} 48%, ${hexToRgba(palette.wave1, 0.012)} 68%, ${hexToRgba(
    palette.wave1,
    0
  )} 84%)`;

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      <div
        className="absolute -right-40 top-[10%] h-[680px] w-[680px] rounded-full"
        style={{ background: topRightGlow }}
      />
      <div
        className="absolute -left-36 -bottom-24 h-[580px] w-[580px] rounded-full"
        style={{ background: bottomLeftGlow }}
      />

      <svg
        viewBox="0 0 1440 720"
        preserveAspectRatio="none"
        shapeRendering="geometricPrecision"
        className="absolute inset-0 h-full w-full"
        style={{ opacity }}
      >
        <defs>
          <linearGradient id={g1Id} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.wave1} stopOpacity="0.1" />
            <stop offset="35%" stopColor={palette.wave2} stopOpacity="0.2" />
            <stop offset="70%" stopColor={palette.wave2} stopOpacity="0.18" />
            <stop offset="100%" stopColor={palette.wave1} stopOpacity="0.06" />
          </linearGradient>
          <linearGradient id={g2Id} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={palette.accentLight} stopOpacity="0.18" />
            <stop offset="45%" stopColor={palette.wave2} stopOpacity="0.1" />
            <stop offset="100%" stopColor={palette.wave1} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        <path
          d="M0,470 C240,390 420,560 720,460 C1020,360 1200,250 1440,310 L1440,720 L0,720 Z"
          fill={`url(#${g1Id})`}
        />
        <path
          d="M0,560 C300,630 560,440 880,490 C1140,530 1300,420 1440,380 L1440,720 L0,720 Z"
          fill={`url(#${g2Id})`}
        />
        <path
          d="M0,420 C360,340 620,520 960,410 C1180,340 1320,260 1440,280"
          fill="none"
          stroke={palette.accentLight}
          strokeOpacity="0.14"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
};
