/**
 * @file src/hooks/usePWAInstall.ts
 * @description Hook gérant la détection d'environnement et l'installation PWA.
 *
 * Distingue 3 cas :
 * - Electron desktop (`userAgent` contient `electron`) : déjà natif, masque les invites d'install.
 * - Navigateur Chromium (`beforeinstallprompt`) : expose `isInstallable` et `install()`.
 * - Safari iOS (`iphone|ipad|ipod`) : expose `isIOS` pour afficher un guide manuel d'ajout à l'écran d'accueil.
 */
import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

/** Retourne les drapeaux d'installabilité et l'action `install()` pour la PWA FocusFlow. */
export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isDesktopApp, setIsDesktopApp] = useState(false);

  useEffect(() => {
    const userAgent = window.navigator.userAgent.toLowerCase();
    const isElectron = userAgent.includes('electron');
    setIsDesktopApp(isElectron);

    const isStandalone =
      isElectron ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const isIOSDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIOSDevice);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt && !isDesktopApp,
    isInstalled,
    isIOS: isIOS && !isDesktopApp,
    isDesktopApp,
    install,
  };
}
