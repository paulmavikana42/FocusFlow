/**
 * @file src/components/PWAInstallButton.tsx
 * @description Bouton contextuel d'installation PWA affiché dans `SettingsView`.
 * Masqué si l'application est déjà installée ou exécutée dans Electron.
 * Sur iOS Safari, ouvre un guide modal expliquant *Partager > Sur l'écran d'accueil*.
 */
import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ accentColor?: string }> = ({
  accentColor = 'var(--ff-accent)',
}) => {
  const { isInstallable, isInstalled, isIOS, isDesktopApp, install } =
    usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || isDesktopApp) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-white transition hover:brightness-110"
        style={{ backgroundColor: accentColor }}
      >
        <Download className="h-3.5 w-3.5" />
        <span>Installer l’application</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition hover:brightness-110"
          style={{
            backgroundColor: 'var(--ff-input)',
            borderColor: 'var(--ff-border)',
            color: 'var(--ff-text)',
          }}
        >
          <Smartphone className="h-3.5 w-3.5" />
          <span>Installer sur iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div
              className="w-full max-w-sm rounded-2xl border p-6 shadow-2xl"
              style={{
                backgroundColor: 'var(--ff-card)',
                borderColor: 'var(--ff-border)',
                color: 'var(--ff-text)',
              }}
            >
              <h3 className="text-base font-semibold">Installer sur iPhone / iPad</h3>
              <p
                className="mt-2 text-xs leading-relaxed"
                style={{ color: 'var(--ff-text-muted)' }}
              >
                1. Touchez le bouton <strong>Partager</strong> dans Safari.
                <br />
                2. Faites défiler et choisissez{' '}
                <strong>Sur l’écran d’accueil</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-xl py-2 text-xs font-semibold text-white transition hover:brightness-110"
                style={{ backgroundColor: accentColor }}
              >
                Fermer
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
