/**
 * @file src/components/OfflineIndicator.tsx
 * @description Indicateur flottant discret affiché uniquement hors-ligne,
 * confirmant que la sauvegarde locale reste active.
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
      className="ff-toast-enter fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 right-4 z-40 flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium sm:left-auto sm:right-4 sm:justify-start"
      style={{
        backgroundColor: 'var(--ff-elevated)',
        borderColor: 'var(--ff-border-strong)',
        color: 'var(--ff-text)',
        boxShadow: 'var(--ff-shadow-popover)',
      }}
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ff-warning)' }} />
      <span>Hors ligne · sauvegarde locale active</span>
    </div>
  );
};
