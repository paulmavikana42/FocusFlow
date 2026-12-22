/**
 * @file src/components/HourglassLogo.tsx
 * @description Logo vectoriel sablier de FocusFlow utilisant un dégradé SVG adapté au thème actif.
 */
import React from 'react';
import { ThemeName } from '../services/metricsService';
import { THEME_PALETTES } from '../utils/themes';

interface HourglassLogoProps {
  size?: number;
  themeName?: ThemeName;
}

export const HourglassLogo: React.FC<HourglassLogoProps> = ({
  size = 28,
  themeName = 'Violet',
}) => {
  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;
  const gradId = `hg-grad-${themeName.replace(/\s+/g, '')}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.accentLight} />
          <stop offset="100%" stopColor={palette.accentDark} />
        </linearGradient>
      </defs>
      <rect x="6" y="3" width="20" height="3" rx="1.5" fill={`url(#${gradId})`} />
      <rect x="6" y="26" width="20" height="3" rx="1.5" fill={`url(#${gradId})`} />
      <path
        d="M8.5 6H23.5C23.5 11.2 19.5 14 16 16C19.5 18 23.5 20.8 23.5 26H8.5C8.5 20.8 12.5 18 16 16C12.5 14 8.5 11.2 8.5 6Z"
        fill={`url(#${gradId})`}
        fillOpacity="0.28"
        stroke={`url(#${gradId})`}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M11.5 9.5H20.5C19.6 12 17.8 13.8 16 14.8C14.2 13.8 12.4 12 11.5 9.5Z"
        fill={palette.accentLight}
      />
      <path
        d="M11 25H21C20 22.5 18 21 16 20.5C14 21 12 22.5 11 25Z"
        fill={palette.accent}
      />
    </svg>
  );
};
