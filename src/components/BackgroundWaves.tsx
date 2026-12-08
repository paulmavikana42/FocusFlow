import React from 'react';
import { ThemeName } from '../services/metricsService';
import { THEME_PALETTES } from '../utils/themes';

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

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      <div
        className="absolute -right-24 top-1/4 h-[520px] w-[520px] rounded-full blur-[130px]"
        style={{ background: palette.accentSoft, opacity: 0.9 }}
      />
      <div
        className="absolute -left-24 bottom-0 h-[420px] w-[420px] rounded-full blur-[130px]"
        style={{ background: palette.wave1, opacity: 0.25 }}
      />

      <svg
        viewBox="0 0 1440 720"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
        style={{ opacity }}
      >
        <defs>
          <linearGradient id={g1Id} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.wave1} stopOpacity="0.12" />
            <stop offset="55%" stopColor={palette.wave2} stopOpacity="0.3" />
            <stop offset="100%" stopColor={palette.wave1} stopOpacity="0.08" />
          </linearGradient>
          <linearGradient id={g2Id} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={palette.accentLight} stopOpacity="0.22" />
            <stop offset="100%" stopColor={palette.wave1} stopOpacity="0.03" />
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
          strokeOpacity="0.16"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
};
