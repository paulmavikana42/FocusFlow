/**
 * @file src/components/HourglassLogo.tsx
 * @description Monogramme géométrique sablier de FocusFlow, tracé au pixel près
 * sans dégradés excessifs pour une intégration nette sur fond sombre ou clair.
 */
import React from 'react';
import { ThemeName } from '../services/metricsService';
import { THEME_PALETTES } from '../utils/themes';

interface HourglassLogoProps {
  size?: number;
  themeName?: ThemeName;
}

export const HourglassLogo: React.FC<HourglassLogoProps> = ({
  size = 24,
  themeName = 'Violet',
}) => {
  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      <rect x="5" y="3" width="18" height="2.25" rx="1.125" fill="var(--ff-text)" />
      <rect x="5" y="22.75" width="18" height="2.25" rx="1.125" fill="var(--ff-text)" />
      <path
        d="M7.5 5.25H20.5C20.5 9.8 17 12.25 14 14C17 15.75 20.5 18.2 20.5 22.75H7.5C7.5 18.2 11 15.75 14 14C11 12.25 7.5 9.8 7.5 5.25Z"
        stroke="var(--ff-text)"
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeOpacity="0.88"
      />
      <path
        d="M10.5 8.5H17.5C16.8 10.6 15.4 11.9 14 12.7C12.6 11.9 11.2 10.6 10.5 8.5Z"
        fill={palette.accent}
      />
      <path
        d="M9.8 21.75H18.2C17.3 19.8 15.7 18.6 14 18.1C12.3 18.6 10.7 19.8 9.8 21.75Z"
        fill={palette.accentLight}
      />
    </svg>
  );
};
