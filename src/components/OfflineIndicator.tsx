/**
 * @file src/components/OfflineIndicator.tsx
 * @description Bandeau flottant discret affiché uniquement lorsque `useOnlineStatus()`
 * détecte une perte de connexion réseau, confirmant que la sauvegarde locale reste active.
 */
import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full border border-amber-500/35 bg-amber-500/15 px-3.5 py-1.5 text-xs font-medium text-amber-300 shadow-lg backdrop-blur-md"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Mode hors ligne — sauvegarde locale active</span>
    </div>
  );
};
