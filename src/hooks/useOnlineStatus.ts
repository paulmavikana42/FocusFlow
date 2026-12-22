/**
 * @file src/hooks/useOnlineStatus.ts
 * @description Hook réactif exposant l'état réseau (`navigator.onLine`) via les événements
 * natifs `online` / `offline` de la fenêtre. Consommé par `OfflineIndicator`.
 */
import { useEffect, useState } from 'react';

/** Retourne `true` lorsque le navigateur dispose d'une connexion réseau active. */
export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
