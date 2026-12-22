/**
 * @file src/utils/themes.ts
 * @description Système de thèmes dynamiques de FocusFlow (`Violet`, `Nuit Émeraude`, `Bleu Abysse`)
 * combiné aux modes sombre et clair.
 *
 * Les couleurs d'accent sont exposées via `THEME_PALETTES` et injectées sous forme de variables CSS
 * (`--ff-*`) sur `document.documentElement` par `applyThemeVariables()`.
 */
import { ThemeName } from '../services/metricsService';

/** Jeu de tokens chromatiques associé à un thème d'accent FocusFlow. */
export interface ThemePalette {
  name: ThemeName;
  accent: string;
  accentLight: string;
  accentDark: string;
  accentSoft: string;
  accentGlow: string;
  wave1: string;
  wave2: string;
  ringStart: string;
  ringEnd: string;
}

/** Catalogue complet des palettes supportées. */
export const THEME_PALETTES: Record<ThemeName, ThemePalette> = {
  Violet: {
    name: 'Violet',
    accent: '#7C3AED',
    accentLight: '#8B5CF6',
    accentDark: '#5B21B6',
    accentSoft: 'rgba(124, 58, 237, 0.18)',
    accentGlow: 'rgba(124, 58, 237, 0.45)',
    wave1: '#4C1D95',
    wave2: '#7C3AED',
    ringStart: '#6D28D9',
    ringEnd: '#A855F7',
  },
  'Nuit Émeraude': {
    name: 'Nuit Émeraude',
    accent: '#10B981',
    accentLight: '#34D399',
    accentDark: '#047857',
    accentSoft: 'rgba(16, 185, 129, 0.16)',
    accentGlow: 'rgba(16, 185, 129, 0.42)',
    wave1: '#064E3B',
    wave2: '#10B981',
    ringStart: '#059669',
    ringEnd: '#34D399',
  },
  'Bleu Abysse': {
    name: 'Bleu Abysse',
    accent: '#3B82F6',
    accentLight: '#60A5FA',
    accentDark: '#1D4ED8',
    accentSoft: 'rgba(59, 130, 246, 0.18)',
    accentGlow: 'rgba(59, 130, 246, 0.45)',
    wave1: '#1E3A8A',
    wave2: '#3B82F6',
    ringStart: '#2563EB',
    ringEnd: '#60A5FA',
  },
};

/**
 * Convertit une couleur hexadécimale (`#RGB` ou `#RRGGBB`) en chaîne `rgba(r, g, b, alpha)`.
 * Utilisé pour construire des dégradés radiaux multi-paliers lisses sans artefacts de banding.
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
    return `rgba(124, 58, 237, ${alpha})`;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Applique les variables CSS `--ff-*` et la classe `.dark` sur `<html>`
 * en fonction du thème choisi et du mode sombre/clair.
 */
export function applyThemeVariables(themeName: ThemeName, darkMode: boolean): void {
  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;
  const root = document.documentElement;

  root.style.setProperty('--ff-accent', palette.accent);
  root.style.setProperty('--ff-accent-light', palette.accentLight);
  root.style.setProperty('--ff-accent-soft', palette.accentSoft);
  root.style.setProperty('--ff-accent-glow', palette.accentGlow);
  root.style.setProperty('--ff-wave-1', palette.wave1);
  root.style.setProperty('--ff-wave-2', palette.wave2);

  if (darkMode) {
    root.classList.add('dark');
    root.style.setProperty('--ff-bg', '#09070F');
    root.style.setProperty('--ff-sidebar', '#0D0A16');
    root.style.setProperty('--ff-card', '#120F1D');
    root.style.setProperty('--ff-card-hover', '#171326');
    root.style.setProperty('--ff-input', '#161224');
    root.style.setProperty('--ff-border', 'rgba(139, 92, 246, 0.16)');
    root.style.setProperty('--ff-subtle-surface', 'rgba(255, 255, 255, 0.03)');
    root.style.setProperty('--ff-track', 'rgba(148, 143, 168, 0.14)');
    root.style.setProperty('--ff-text', '#F8FAFC');
    root.style.setProperty('--ff-text-muted', '#9892AB');
    root.style.setProperty('--ff-tooltip-bg', '#1E1930');
    root.style.setProperty('--ff-tooltip-text', '#FFFFFF');
  } else {
    root.classList.remove('dark');
    root.style.setProperty('--ff-bg', '#F6F4FF');
    root.style.setProperty('--ff-sidebar', '#ECE8FD');
    root.style.setProperty('--ff-card', '#FFFFFF');
    root.style.setProperty('--ff-card-hover', '#FAF8FF');
    root.style.setProperty('--ff-input', '#F3F0FF');
    root.style.setProperty('--ff-border', 'rgba(109, 40, 217, 0.15)');
    root.style.setProperty('--ff-subtle-surface', 'rgba(109, 40, 217, 0.04)');
    root.style.setProperty('--ff-track', 'rgba(109, 40, 217, 0.12)');
    root.style.setProperty('--ff-text', '#1E1B4B');
    root.style.setProperty('--ff-text-muted', '#645E7D');
    root.style.setProperty('--ff-tooltip-bg', '#1E1B4B');
    root.style.setProperty('--ff-tooltip-text', '#FFFFFF');
  }
}
