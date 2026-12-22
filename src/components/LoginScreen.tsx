/**
 * @file src/components/LoginScreen.tsx
 * @description Écran d'authentification (connexion, création de compte et réinitialisation
 * de mot de passe). Délègue toute opération à `authService` (Supabase ou fallback local).
 */
import React, { useState } from 'react';
import { authService, type AuthSession } from '../services/authService';
import type { ThemeName } from '../services/metricsService';

interface LoginScreenProps {
  onSuccess: (session: AuthSession) => void;
  themeName?: ThemeName;
}

type AuthMode = 'login' | 'signup';

export const LoginScreen: React.FC<LoginScreenProps> = ({ onSuccess }) => {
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
    <div className="min-h-screen bg-[#09070F] text-zinc-100 flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-violet-500/20 bg-[#13111C] p-6 sm:p-8 shadow-2xl">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            FocusFlow
          </h1>
          <p className="mt-1 text-sm text-[#9892AB]">
            {mode === 'login'
              ? 'Connectez-vous pour retrouver vos sessions et tâches'
              : 'Créez votre compte pour sauvegarder votre progression'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-900/90 p-1 mb-6 border border-zinc-800">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`py-2 text-sm font-medium rounded-lg transition ${
              mode === 'login'
                ? 'bg-violet-600 text-white shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Se connecter
          </button>
          <button
            type="button"
            onClick={() => switchMode('signup')}
            className={`py-2 text-sm font-medium rounded-lg transition ${
              mode === 'signup'
                ? 'bg-violet-600 text-white shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Créer un compte
          </button>
        </div>

        {errorMessage && (
          <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {errorMessage}
          </div>
        )}

        {infoMessage && (
          <div className="mb-4 rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-3 text-sm text-violet-200">
            {infoMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="auth-email"
              className="block text-sm font-medium text-zinc-300 mb-1.5"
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
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="auth-password"
                className="block text-sm font-medium text-zinc-300"
              >
                Mot de passe
              </label>
              {mode === 'login' && (
                <button
                  type="button"
                  onClick={handleResetPassword}
                  disabled={resetLoading}
                  className="text-xs text-violet-400 hover:text-violet-300 disabled:opacity-50"
                >
                  {resetLoading ? 'Envoi...' : 'Mot de passe oublié ?'}
                </button>
              )}
            </div>
            <input
              id="auth-password"
              type="password"
              required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
            />
          </div>

          {mode === 'signup' && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="block text-sm font-medium text-zinc-300 mb-1.5"
              >
                Confirmer le mot de passe
              </label>
              <input
                id="auth-confirm-password"
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:border-violet-500 focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-2 w-full rounded-xl bg-violet-600 py-2.5 text-sm font-medium text-white hover:bg-violet-500 transition disabled:opacity-50"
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
  );
};