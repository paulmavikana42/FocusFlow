/**
 * @file src/components/Sidebar.tsx
 * @description Navigation latérale minimaliste (desktop 88px) et en-tête/tiroir mobile.
 * Utilise un indicateur d'onglet actif sobre (surface élevée + liseré d'accent discret)
 * fidèle aux standards d'outils desktop contemporains.
 */
import React, { useEffect } from 'react';
import { BarChart2, Clock, Info, LogOut, Menu, Settings, X } from 'lucide-react';
import { ThemeName } from '../services/metricsService';
import { THEME_PALETTES } from '../utils/themes';
import { HourglassLogo } from './HourglassLogo';

export type NavTab = 'focus' | 'stats' | 'settings' | 'about';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onLogout: () => void;
  themeName: ThemeName;
  userEmail?: string;
}

interface MobileNavProps extends SidebarProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}

export const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'focus', label: 'Focus', icon: Clock },
  { id: 'stats', label: 'Stats', icon: BarChart2 },
  { id: 'settings', label: 'Réglages', icon: Settings },
  { id: 'about', label: 'À propos', icon: Info },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  onLogout,
  themeName,
  userEmail,
}) => {
  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;

  return (
    <aside
      className="fixed inset-y-0 left-0 z-30 hidden md:flex w-[88px] shrink-0 flex-col items-center justify-between border-r py-5"
      style={{
        backgroundColor: 'var(--ff-sidebar)',
        borderColor: 'var(--ff-border)',
      }}
    >
      <div className="flex w-full flex-col items-center gap-7">
        <button
          type="button"
          onClick={() => onSelectTab('focus')}
          title="FocusFlow"
          aria-label="FocusFlow Accueil"
          className="flex h-10 w-10 items-center justify-center rounded-lg transition-colors duration-150 hover:bg-[var(--ff-subtle-surface)]"
        >
          <HourglassLogo size={24} themeName={themeName} />
        </button>

        <nav className="flex w-full flex-col items-center gap-1.5 px-2.5" aria-label="Navigation principale">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={isActive ? 'page' : undefined}
                className="ff-press relative flex w-full flex-col items-center justify-center gap-1.5 rounded-lg py-2.5 text-[11px] font-medium whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: isActive ? 'var(--ff-subtle-surface)' : 'transparent',
                  color: isActive ? 'var(--ff-text)' : 'var(--ff-text-muted)',
                  boxShadow: isActive ? 'inset 0 0 0 1px var(--ff-border)' : 'none',
                }}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute -left-2.5 top-1/2 h-5 w-[2.5px] -translate-y-1/2 rounded-r-full"
                    style={{ backgroundColor: palette.accent }}
                  />
                )}
                <Icon
                  className="h-[17px] w-[17px] transition-colors"
                />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <button
        type="button"
        onClick={onLogout}
        title={userEmail ? `Déconnexion (${userEmail})` : 'Se déconnecter'}
        aria-label="Se déconnecter"
        className="flex flex-col items-center gap-1 rounded-lg px-3 py-2 text-[10px] font-medium transition-colors duration-150 hover:bg-[var(--ff-subtle-surface)] hover:text-[var(--ff-text)]"
        style={{ color: 'var(--ff-text-muted)' }}
      >
        <LogOut className="h-4 w-4" />
        <span>Quitter</span>
      </button>
    </aside>
  );
};

export const MobileHeaderAndDrawer: React.FC<MobileNavProps> = ({
  activeTab,
  onSelectTab,
  onLogout,
  themeName,
  userEmail,
  isOpen,
  onOpen,
  onClose,
}) => {
  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  const handleSelect = (tab: NavTab) => {
    onSelectTab(tab);
    onClose();
  };

  return (
    <>
      <header
        className="sticky top-0 z-30 flex md:hidden min-h-14 w-full shrink-0 items-center justify-between border-b px-4 pt-[env(safe-area-inset-top)] backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--ff-sidebar) 88%, transparent)',
          borderColor: 'var(--ff-border)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpen}
            aria-label="Ouvrir le menu de navigation"
            aria-expanded={isOpen}
            className="ff-press flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[var(--ff-subtle-surface)]"
            style={{ color: 'var(--ff-text-secondary)' }}
          >
            <Menu className="h-[18px] w-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => handleSelect('focus')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <HourglassLogo size={20} themeName={themeName} />
            <span
              className="text-[15px] font-semibold tracking-tight whitespace-nowrap"
              style={{ color: 'var(--ff-text)' }}
            >
              FocusFlow
            </span>
          </button>
        </div>

        <span
          className="text-xs font-medium whitespace-nowrap"
          style={{ color: 'var(--ff-text-muted)' }}
        >
          {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
        </span>
      </header>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu de navigation"
        >
          <div
            className="ff-backdrop-enter fixed inset-0 bg-black/55 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden="true"
          />

          <div
            className="ff-drawer-enter relative z-10 flex h-full w-68 max-w-[82vw] flex-col justify-between border-r p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
            style={{
              backgroundColor: 'var(--ff-sidebar)',
              borderColor: 'var(--ff-border)',
              boxShadow: 'var(--ff-shadow-popover)',
            }}
          >
            <div>
              <div className="mb-6 flex items-center justify-between px-1">
                <div className="flex items-center gap-2.5">
                  <HourglassLogo size={22} themeName={themeName} />
                  <span
                    className="text-base font-semibold tracking-tight"
                    style={{ color: 'var(--ff-text)' }}
                  >
                    FocusFlow
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fermer le menu"
                  className="ff-press flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--ff-subtle-surface)]"
                  style={{ color: 'var(--ff-text-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <nav className="flex flex-col gap-1" aria-label="Menu mobile">
                {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                  const isActive = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelect(id)}
                      aria-current={isActive ? 'page' : undefined}
                      className="ff-press relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium whitespace-nowrap"
                      style={{
                        backgroundColor: isActive ? 'var(--ff-subtle-surface)' : 'transparent',
                        color: isActive ? 'var(--ff-text)' : 'var(--ff-text-secondary)',
                        boxShadow: isActive ? 'inset 0 0 0 1px var(--ff-border)' : 'none',
                      }}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1/2 h-4 w-[2.5px] -translate-y-1/2 rounded-r-full"
                          style={{ backgroundColor: palette.accent }}
                        />
                      )}
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div
              className="border-t pt-3.5"
              style={{ borderColor: 'var(--ff-border)' }}
            >
              {userEmail && (
                <div
                  className="mb-2.5 truncate px-3 text-xs"
                  style={{ color: 'var(--ff-text-muted)' }}
                >
                  {userEmail}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLogout();
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-[var(--ff-subtle-surface)]"
                style={{ color: 'var(--ff-text-secondary)' }}
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>Se déconnecter</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
