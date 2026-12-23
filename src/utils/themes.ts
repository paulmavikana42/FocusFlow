/**
 * @file src/utils/themes.ts
 * @description Système de thèmes chromatiques de FocusFlow (`Violet`, `Nuit Émeraude`, `Bleu Abysse`)
 * reposant sur des surfaces neutres (obsidienne en sombre, porcelaine en clair) où l'accent
 * est utilisé de manière chirurgicale sur les contrôles actifs et la donnée principale.
 */
import { ThemeName } from '../services/metricsService';

/** Jeu de tokens chromatiques associé à un thème d'accent FocusFlow. */
export interface ThemePalette {
  name: ThemeName;
  accent: string;
  accentLight: string;
  accentDark: string;
  accentSoft: string;
  accentBorder: string;
  accentGlow: string;
  wave1: string;
  wave2: string;
  ringStart: string;
  ringEnd: string;
}

/** Catalogue complet des palettes d'accent (désaturées pour éviter tout rendu criard). */
export const THEME_PALETTES: Record<ThemeName, ThemePalette> = {
  Violet: {
    name: 'Violet',
    accent: '#7C5CE6',
    accentLight: '#A28BF5',
    accentDark: '#5D40C4',
    accentSoft: 'rgba(124, 92, 230, 0.14)',
    accentBorder: 'rgba(162, 139, 245, 0.34)',
    accentGlow: 'rgba(124, 92, 230, 0.24)',
    wave1: '#3D2F6E',
    wave2: '#7C5CE6',
    ringStart: '#6848D6',
    ringEnd: '#A28BF5',
  },
  'Nuit Émeraude': {
    name: 'Nuit Émeraude',
    accent: '#159970',
    accentLight: '#34C195',
    accentDark: '#0D7554',
    accentSoft: 'rgba(21, 153, 112, 0.14)',
    accentBorder: 'rgba(52, 193, 149, 0.34)',
    accentGlow: 'rgba(21, 153, 112, 0.22)',
    wave1: '#0E4A38',
    wave2: '#159970',
    ringStart: '#0F825E',
    ringEnd: '#34C195',
  },
  'Bleu Abysse': {
    name: 'Bleu Abysse',
    accent: '#3B78E7',
    accentLight: '#6CA0F5',
    accentDark: '#265CC2',
    accentSoft: 'rgba(59, 120, 231, 0.14)',
    accentBorder: 'rgba(108, 160, 245, 0.34)',
    accentGlow: 'rgba(59, 120, 231, 0.24)',
    wave1: '#1C396E',
    wave2: '#3B78E7',
    ringStart: '#2E67D1',
    ringEnd: '#6CA0F5',
  },
};

/**
 * Convertit une couleur hexadécimale (`#RGB` ou `#RRGGBB`) en chaîne `rgba(r, g, b, alpha)`.
 */
export function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace('#', '').trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  if (full.length !== 6) {
    return `rgba(124, 92, 230, ${alpha})`;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Applique les variables CSS `--ff-*` et la classe `.dark` sur `<html>`
 * selon le thème choisi et le mode sombre/clair.
 */
export function applyThemeVariables(themeName: ThemeName, darkMode: boolean): void {
  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;
  const root = document.documentElement;

  const accentForText = darkMode ? palette.accentLight : palette.accentDark;

  root.style.setProperty('--ff-accent', palette.accent);
  root.style.setProperty('--ff-accent-light', accentForText);
  root.style.setProperty('--ff-accent-soft', palette.accentSoft);
  root.style.setProperty('--ff-accent-border', palette.accentBorder);
  root.style.setProperty('--ff-accent-glow', palette.accentGlow);
  root.style.setProperty('--ff-wave-1', palette.wave1);
  root.style.setProperty('--ff-wave-2', palette.wave2);

  if (darkMode) {
    root.classList.add('dark');
    root.style.setProperty('--ff-bg', '#0A0A0C');
    root.style.setProperty('--ff-sidebar', '#0E0E11');
    root.style.setProperty('--ff-card', '#131317');
    root.style.setProperty('--ff-card-hover', '#19191F');
    root.style.setProperty('--ff-input', '#101014');
    root.style.setProperty('--ff-elevated', '#1B1B22');
    root.style.setProperty('--ff-border', 'rgba(255, 255, 255, 0.08)');
    root.style.setProperty('--ff-border-strong', 'rgba(255, 255, 255, 0.14)');
    root.style.setProperty('--ff-border-subtle', 'rgba(255, 255, 255, 0.05)');
    root.style.setProperty('--ff-inner-highlight', 'rgba(255, 255, 255, 0.04)');
    root.style.setProperty('--ff-subtle-surface', 'rgba(255, 255, 255, 0.035)');
    root.style.setProperty('--ff-track', 'rgba(255, 255, 255, 0.09)');
    root.style.setProperty('--ff-grid-line', 'rgba(255, 255, 255, 0.06)');
    root.style.setProperty('--ff-text', '#F2F2F4');
    root.style.setProperty('--ff-text-secondary', '#B4B4BD');
    root.style.setProperty('--ff-text-muted', '#7C7C88');
    root.style.setProperty('--ff-tooltip-bg', '#1C1C22');
    root.style.setProperty('--ff-tooltip-text', '#F2F2F4');
    root.style.setProperty('--ff-positive', '#34D399');
    root.style.setProperty('--ff-positive-soft', 'rgba(16, 185, 129, 0.12)');
    root.style.setProperty('--ff-warning', '#FBBF24');
    root.style.setProperty('--ff-warning-soft', 'rgba(245, 158, 11, 0.12)');
    root.style.setProperty('--ff-danger', '#F87171');
    root.style.setProperty('--ff-danger-soft', 'rgba(239, 68, 68, 0.12)');
    root.style.setProperty('--ff-shadow-card', 'inset 0 1px 0 rgba(255, 255, 255, 0.03)');
    root.style.setProperty(
      '--ff-shadow-popover',
      '0 18px 40px -12px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.05)'
    );
    root.style.setProperty(
      '--ff-shadow-segment',
      '0 1px 2px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.06)'
    );
    root.style.setProperty(
      '--ff-btn-shadow',
      'inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 1px 2px rgba(0, 0, 0, 0.4)'
    );
  } else {
    root.classList.remove('dark');
    root.style.setProperty('--ff-bg', '#F6F7F9');
    root.style.setProperty('--ff-sidebar', '#FFFFFF');
    root.style.setProperty('--ff-card', '#FFFFFF');
    root.style.setProperty('--ff-card-hover', '#F3F4F6');
    root.style.setProperty('--ff-input', '#F6F7F9');
    root.style.setProperty('--ff-elevated', '#FFFFFF');
    root.style.setProperty('--ff-border', 'rgba(15, 23, 42, 0.09)');
    root.style.setProperty('--ff-border-strong', 'rgba(15, 23, 42, 0.16)');
    root.style.setProperty('--ff-border-subtle', 'rgba(15, 23, 42, 0.05)');
    root.style.setProperty('--ff-inner-highlight', 'rgba(255, 255, 255, 0.8)');
    root.style.setProperty('--ff-subtle-surface', 'rgba(15, 23, 42, 0.035)');
    root.style.setProperty('--ff-track', 'rgba(15, 23, 42, 0.09)');
    root.style.setProperty('--ff-grid-line', 'rgba(15, 23, 42, 0.07)');
    root.style.setProperty('--ff-text', '#111318');
    root.style.setProperty('--ff-text-secondary', '#4B5563');
    root.style.setProperty('--ff-text-muted', '#6B7280');
    root.style.setProperty('--ff-tooltip-bg', '#111318');
    root.style.setProperty('--ff-tooltip-text', '#F9FAFB');
    root.style.setProperty('--ff-positive', '#059669');
    root.style.setProperty('--ff-positive-soft', 'rgba(5, 150, 105, 0.10)');
    root.style.setProperty('--ff-warning', '#B45309');
    root.style.setProperty('--ff-warning-soft', 'rgba(180, 83, 9, 0.10)');
    root.style.setProperty('--ff-danger', '#DC2626');
    root.style.setProperty('--ff-danger-soft', 'rgba(220, 38, 38, 0.10)');
    root.style.setProperty('--ff-shadow-card', '0 1px 2px rgba(15, 23, 42, 0.03)');
    root.style.setProperty(
      '--ff-shadow-popover',
      '0 12px 32px -8px rgba(15, 23, 42, 0.16), 0 0 0 1px rgba(15, 23, 42, 0.05)'
    );
    root.style.setProperty(
      '--ff-shadow-segment',
      '0 1px 2px rgba(15, 23, 42, 0.08), 0 0 0 1px rgba(15, 23, 42, 0.04)'
    );
    root.style.setProperty(
      '--ff-btn-shadow',
      'inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 1px 2px rgba(15, 23, 42, 0.12)'
    );
  }
}
