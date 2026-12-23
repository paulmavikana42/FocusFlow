/**
 * @file src/components/PWAInstallButton.tsx
 * @description Bouton contextuel d'installation PWA affiché dans `SettingsView`.
 * Masqué si l'application est déjà installée ou exécutée dans Electron.
 */
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ accentColor?: string }> = ({
  accentColor = 'var(--ff-accent)',
}) => {
  const { isInstallable, isInstalled, isIOS, isDesktopApp, install } =
    usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowIOSGuide(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [showIOSGuide]);

  if (isInstalled || isDesktopApp) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="ff-press flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap hover:brightness-105"
        style={{
          backgroundColor: accentColor,
          boxShadow: 'var(--ff-btn-shadow)',
        }}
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
          className="ff-press flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap hover:bg-[var(--ff-card-hover)]"
          style={{
            backgroundColor: 'var(--ff-input)',
            borderColor: 'var(--ff-border-strong)',
            color: 'var(--ff-text)',
          }}
        >
          <Smartphone className="h-3.5 w-3.5" />
          <span>Installer sur iOS</span>
        </button>

        {showIOSGuide &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="ff-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:items-center"
              role="dialog"
              aria-modal="true"
              aria-label="Installer sur iPhone ou iPad"
              onClick={() => setShowIOSGuide(false)}
            >
              <div
                className="ff-modal-enter w-full max-w-sm rounded-2xl border p-6 sm:rounded-xl"
                style={{
                  backgroundColor: 'var(--ff-card)',
                  borderColor: 'var(--ff-border-strong)',
                  color: 'var(--ff-text)',
                  boxShadow: 'var(--ff-shadow-popover)',
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-base font-semibold tracking-tight">
                    Installer sur iPhone / iPad
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowIOSGuide(false)}
                    aria-label="Fermer"
                    className="ff-press -mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-[var(--ff-subtle-surface)]"
                    style={{ color: 'var(--ff-text-muted)' }}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p
                  className="mt-2.5 text-xs leading-relaxed"
                  style={{ color: 'var(--ff-text-secondary)' }}
                >
                  1. Touchez le bouton <strong>Partager</strong> dans Safari.
                  <br />
                  2. Faites défiler et choisissez{' '}
                  <strong>Sur l’écran d’accueil</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="ff-press mt-5 w-full rounded-lg py-2.5 text-xs font-medium text-white hover:brightness-105"
                  style={{
                    backgroundColor: accentColor,
                    boxShadow: 'var(--ff-btn-shadow)',
                  }}
                >
                  Fermer
                </button>
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }

  return null;
};
