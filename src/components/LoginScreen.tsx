/**
 * @file src/components/LoginScreen.tsx
 * @description Écran d'authentification compatible sombre/clair, conçu avec des surfaces
 * neutres, des bordures fines et une hiérarchie typographique épurée.
 */
import React, { useState } from 'react';
import { authService, type AuthSession } from '../services/authService';
import type { ThemeName } from '../services/metricsService';
import { THEME_PALETTES } from '../utils/themes';
import { HourglassLogo } from './HourglassLogo';

interface LoginScreenProps {
  onSuccess: (session: AuthSession) => void;
  themeName?: ThemeName;
}

type AuthMode = 'login' | 'signup';

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onSuccess,
  themeName = 'Violet',
}) => {
  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMessage(null);
    setInfoMessage(null);
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    if (mode === 'signup' && password !== confirmPassword) {
      setErrorMessage('Les mots de passe ne correspondent pas.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const session = await authService.login(email, password);
        onSuccess(session);
      } else {
        const session = await authService.signup(email, password);
        if (session) {
          onSuccess(session);
        } else {
          setInfoMessage(
            'Compte créé. Vérifiez votre boîte mail (et vos spams) pour confirmer votre adresse, puis connectez-vous.'
          );
          setMode('login');
          setPassword('');
          setConfirmPassword('');
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Une erreur inattendue s'est produite."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    setResetLoading(true);
    try {
      await authService.resetPassword(email);
      setInfoMessage(
        'Si un compte existe avec cette adresse, un e-mail de réinitialisation vient de vous être envoyé.'
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Impossible d'envoyer l'e-mail de réinitialisation."
      );
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div
      className="flex min-h-screen w-full items-center justify-center px-4 py-8 sm:py-10"
      style={{ backgroundColor: 'var(--ff-bg)', color: 'var(--ff-text)' }}
    >
      <div className="ff-view-enter w-full max-w-[392px]">
        <div className="mb-7 flex flex-col items-center text-center">
          <div
            className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border"
            style={{
              backgroundColor: 'var(--ff-card)',
              borderColor: 'var(--ff-border-strong)',
              boxShadow: 'var(--ff-shadow-card)',
            }}
          >
            <HourglassLogo size={22} themeName={themeName} />
          </div>
          <h1
            className="text-xl font-semibold tracking-tight"
            style={{ color: 'var(--ff-text)' }}
          >
            FocusFlow
          </h1>
          <p
            className="mt-1 text-sm"
            style={{ color: 'var(--ff-text-muted)' }}
          >
            {mode === 'login'
              ? 'Connectez-vous pour retrouver vos sessions.'
              : 'Créez un compte pour synchroniser votre progression.'}
          </p>
        </div>

        <div
          className="rounded-xl border p-6"
          style={{
            backgroundColor: 'var(--ff-card)',
            borderColor: 'var(--ff-border)',
            boxShadow: 'var(--ff-shadow-card)',
          }}
        >
          <div
            className="mb-5 grid grid-cols-2 gap-1 rounded-lg border p-1"
            style={{
              backgroundColor: 'var(--ff-input)',
              borderColor: 'var(--ff-border)',
            }}
          >
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="rounded-md py-1.5 text-xs font-medium whitespace-nowrap transition-all duration-150"
              style={
                mode === 'login'
                  ? {
                      backgroundColor: 'var(--ff-elevated)',
                      color: 'var(--ff-text)',
                      boxShadow: 'var(--ff-shadow-segment)',
                    }
                  : { color: 'var(--ff-text-muted)' }
              }
            >
              Se connecter
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className="rounded-md py-1.5 text-xs font-medium whitespace-nowrap transition-all duration-150"
              style={
                mode === 'signup'
                  ? {
                      backgroundColor: 'var(--ff-elevated)',
                      color: 'var(--ff-text)',
                      boxShadow: 'var(--ff-shadow-segment)',
                    }
                  : { color: 'var(--ff-text-muted)' }
              }
            >
              Créer un compte
            </button>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="ff-popover-enter mb-4 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--ff-danger-soft)',
                borderColor: 'color-mix(in srgb, var(--ff-danger) 30%, transparent)',
                color: 'var(--ff-danger)',
              }}
            >
              {errorMessage}
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="ff-popover-enter mb-4 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--ff-accent-soft)',
                borderColor: 'var(--ff-accent-border)',
                color: 'var(--ff-text)',
              }}
            >
              {infoMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-medium"
                style={{ color: 'var(--ff-text-secondary)' }}
              >
                Adresse e-mail
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nom@exemple.com"
                className="w-full rounded-lg border px-3 py-2 text-sm outline-none transition-colors"
                style={{
                  backgroundColor: 'var(--ff-input)',
                  borderColor: 'var(--ff-border-strong)',
                  color: 'var(--ff-text)',
                }}
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium"
                  style={{ color: 'var(--ff-text-secondary)' }}
                >
                  Mot de passe
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={handleResetPassword}
                    disabled={resetLoading}
                    className="text-xs font-medium transition-opacity hover:opacity-80 disabled:opacity-50"
                    style={{ color: 'var(--ff-accent-light)' }}
                  >
                    {resetLoading ? 'Envoi...' : 'Mot de passe oublié ?'}
                  </button>
                )}
              </div>
              <input
                id="auth-password"
                type="password"
                required
                minLength={mode === 'signup' ? 6 : undefined}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border px-3 py-2 text-sm outline-none transition-colors"
                style={{
                  backgroundColor: 'var(--ff-input)',
                  borderColor: 'var(--ff-border-strong)',
                  color: 'var(--ff-text)',
                }}
              />
            </div>

            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="mb-1.5 block text-xs font-medium"
                  style={{ color: 'var(--ff-text-secondary)' }}
                >
                  Confirmer le mot de passe
                </label>
                <input
                  id="auth-confirm-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border px-3 py-2 text-sm outline-none transition-colors"
                  style={{
                    backgroundColor: 'var(--ff-input)',
                    borderColor: 'var(--ff-border-strong)',
                    color: 'var(--ff-text)',
                  }}
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="ff-press mt-1 w-full rounded-lg py-2.5 text-sm font-medium text-white hover:brightness-105 disabled:opacity-50"
              style={{
                backgroundColor: palette.accent,
                boxShadow: 'var(--ff-btn-shadow)',
              }}
            >
              {loading
                ? mode === 'login'
                  ? 'Connexion...'
                  : 'Création du compte...'
                : mode === 'login'
                ? 'Se connecter'
                : 'Créer mon compte'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};