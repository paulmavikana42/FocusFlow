/**
 * @file src/components/Sidebar.tsx
 * @description Composants de navigation principale adaptatifs :
 * - `Sidebar` : barre latérale fixe (`88px`) affichée sur desktop (`>= md`).
 * - `MobileHeaderAndDrawer` : en-tête collant + tiroir modal (fermable via `Escape` ou overlay)
 *   sur mobile (`< md`).
 */
import React, { useEffect } from 'react';
import { BarChart2, Home, Info, LogOut, Menu, Settings, X } from 'lucide-react';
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
  { id: 'focus', label: 'Focus', icon: Home },
  { id: 'stats', label: 'Stats', icon: BarChart2 },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'about', label: 'About', icon: Info },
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
      className="fixed inset-y-0 left-0 z-30 hidden md:flex w-[88px] shrink-0 flex-col items-center justify-between border-r py-6"
      style={{
        backgroundColor: 'var(--ff-sidebar)',
        borderColor: 'var(--ff-border)',
      }}
    >
      <div className="flex flex-col items-center gap-8">
        <button
          type="button"
          onClick={() => onSelectTab('focus')}
          title="FocusFlow"
          aria-label="FocusFlow Accueil"
          className="flex h-11 w-11 items-center justify-center rounded-xl transition hover:scale-105 focus-visible:outline-2 focus-visible:outline-violet-400"
        >
          <HourglassLogo size={28} themeName={themeName} />
        </button>

        <nav className="flex flex-col items-center gap-3" aria-label="Navigation principale">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className="group flex w-[66px] flex-col items-center justify-center gap-1.5 rounded-xl py-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-all focus-visible:outline-2 focus-visible:outline-violet-400"
                style={
                  isActive
                    ? {
                        background: `linear-gradient(135deg, ${palette.accent} 0%, ${palette.accentDark} 100%)`,
                        color: '#FFFFFF',
                        boxShadow: `0 6px 20px -4px ${palette.accentGlow}`,
                      }
                    : {
                        color: 'var(--ff-text-muted)',
                      }
                }
              >
                <Icon
                  className={`h-[18px] w-[18px] transition-transform ${
                    isActive ? 'scale-105 text-white' : 'group-hover:scale-105'
                  }`}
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
        className="flex flex-col items-center gap-1 rounded-xl px-3 py-2 text-[10px] font-medium opacity-70 transition hover:bg-white/5 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-violet-400"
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
      {/* Barre supérieure mobile (< md) */}
      <header
        className="sticky top-0 z-30 flex md:hidden h-14 w-full shrink-0 items-center justify-between border-b px-4 backdrop-blur-md"
        style={{
          backgroundColor: 'var(--ff-sidebar)',
          borderColor: 'var(--ff-border)',
        }}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpen}
            aria-label="Ouvrir le menu de navigation"
            aria-expanded={isOpen}
            className="flex h-10 w-10 items-center justify-center rounded-xl border transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-violet-400"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border)',
              color: 'var(--ff-text)',
            }}
          >
            <Menu className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => handleSelect('focus')}
            className="flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-violet-400"
          >
            <HourglassLogo size={24} themeName={themeName} />
            <span
              className="text-base font-bold tracking-tight whitespace-nowrap"
              style={{ color: 'var(--ff-text)' }}
            >
              FocusFlow
            </span>
          </button>
        </div>

        <span
          className="text-xs font-medium capitalize"
          style={{ color: 'var(--ff-text-muted)' }}
        >
          {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
        </span>
      </header>

      {/* Tiroir de navigation mobile */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu de navigation"
        >
          {/* Fond assombri */}
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Panneau latéral */}
          <div
            className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col justify-between border-r p-5 shadow-2xl"
            style={{
              backgroundColor: 'var(--ff-sidebar)',
              borderColor: 'var(--ff-border)',
            }}
          >
            <div>
              <div className="mb-7 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <HourglassLogo size={26} themeName={themeName} />
                  <span
                    className="text-lg font-bold tracking-tight"
                    style={{ color: 'var(--ff-text)' }}
                  >
                    FocusFlow
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fermer le menu"
                  className="flex h-9 w-9 items-center justify-center rounded-xl transition hover:bg-white/10"
                  style={{ color: 'var(--ff-text-muted)' }}
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <nav className="flex flex-col gap-2" aria-label="Menu mobile">
                {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                  const isActive = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelect(id)}
                      className="flex w-full items-center gap-3.5 rounded-xl px-4 py-3 text-sm font-medium whitespace-nowrap transition-all"
                      style={
                        isActive
                          ? {
                              background: `linear-gradient(135deg, ${palette.accent} 0%, ${palette.accentDark} 100%)`,
                              color: '#FFFFFF',
                              boxShadow: `0 6px 20px -4px ${palette.accentGlow}`,
                            }
                          : {
                              color: 'var(--ff-text)',
                            }
                      }
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div
              className="border-t pt-4"
              style={{ borderColor: 'var(--ff-border)' }}
            >
              {userEmail && (
                <div
                  className="mb-3 truncate px-2 text-xs"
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
                className="flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition hover:bg-white/5"
                style={{ color: 'var(--ff-text-muted)' }}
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
