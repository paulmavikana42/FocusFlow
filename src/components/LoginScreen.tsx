import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, X } from 'lucide-react';
import { ThemeName } from '../services/metricsService';
import { THEME_PALETTES } from '../utils/themes';
import { BackgroundWaves } from './BackgroundWaves';
import { HourglassLogo } from './HourglassLogo';

interface LoginScreenProps {
  onLogin: (email: string) => void;
  themeName?: ThemeName;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLogin,
  themeName = 'Violet',
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);

  const palette = THEME_PALETTES[themeName] ?? THEME_PALETTES.Violet;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLogin(email || 'nom@exemple.com');
  };

  const handleForgotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setResetSent(true);
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#09070F] px-4 text-[#F8FAFC]">
      <BackgroundWaves themeName={themeName} opacity={0.72} />

      <div
        className="relative z-10 w-full max-w-[430px] rounded-2xl border p-8 sm:p-10 backdrop-blur-xl transition-all"
        style={{
          backgroundColor: 'rgba(18, 15, 29, 0.9)',
          borderColor: 'rgba(139, 92, 246, 0.28)',
          boxShadow: `0 0 60px -15px ${palette.accentGlow}, 0 24px 48px rgba(0,0,0,0.65)`,
        }}
      >
        <div className="mb-7 flex items-center justify-center gap-2.5">
          <HourglassLogo size={26} themeName={themeName} />
          <span className="text-xl font-bold tracking-tight text-white">FocusFlow</span>
        </div>

        <div className="mb-7 text-center">
          <h1 className="text-[22px] font-semibold tracking-tight text-white text-balance">
            Bon retour sur FocusFlow
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#9892AB]">
            Connectez-vous pour retrouver vos statistiques et sessions de concentration.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label
              htmlFor="login-email"
              className="mb-2 block text-xs font-medium text-[#D2CEE0]"
            >
              Adresse e-mail
            </label>
            <div className="relative flex items-center">
              <Mail className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#7C7694]" />
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nom@exemple.com"
                className="w-full rounded-xl border border-white/10 bg-[#161224] py-3 pl-10 pr-4 text-sm text-white placeholder-[#6D6782] outline-none transition focus:border-violet-500/70 focus:ring-2 focus:ring-violet-500/20"
              />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="login-password"
                className="text-xs font-medium text-[#D2CEE0]"
              >
                Mot de passe
              </label>
              <button
                type="button"
                onClick={() => {
                  setResetEmail(email);
                  setResetSent(false);
                  setShowForgotModal(true);
                }}
                className="text-xs font-medium transition hover:underline focus-visible:outline-2 focus-visible:outline-violet-400"
                style={{ color: palette.accentLight }}
              >
                Mot de passe oublié ?
              </button>
            </div>
            <div className="relative flex items-center">
              <Lock className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#7C7694]" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-white/10 bg-[#161224] py-3 pl-10 pr-10 text-sm text-white placeholder-[#6D6782] outline-none transition focus:border-violet-500/70 focus:ring-2 focus:ring-violet-500/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword
                    ? 'Masquer le mot de passe'
                    : 'Afficher le mot de passe'
                }
                className="absolute right-3 rounded p-1 text-[#7C7694] transition hover:text-white focus-visible:outline-2 focus-visible:outline-violet-400"
              >
                {showPassword ? (
                  <Eye className="h-4 w-4" />
                ) : (
                  <EyeOff className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="mt-2 w-full rounded-xl py-3 text-sm font-semibold text-white transition-all hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400"
            style={{
              background: `linear-gradient(90deg, ${palette.accent} 0%, ${palette.accentLight} 100%)`,
              boxShadow: `0 8px 25px -4px ${palette.accentGlow}`,
            }}
          >
            Se connecter
          </button>
        </form>
      </div>

      {showForgotModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-violet-500/25 bg-[#120F1D] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="forgot-modal-title" className="text-lg font-semibold text-white">
                Réinitialiser le mot de passe
              </h2>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => setShowForgotModal(false)}
                className="rounded-lg p-1.5 text-[#9892AB] transition hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {resetSent ? (
              <div className="space-y-4">
                <p className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3.5 text-sm text-emerald-300">
                  Si un compte correspond à{' '}
                  <span className="font-medium text-white">
                    {resetEmail || 'cette adresse'}
                  </span>
                  , un lien de réinitialisation vient d&apos;être envoyé.
                </p>
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="w-full rounded-xl py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
                  style={{ backgroundColor: palette.accent }}
                >
                  Retour à la connexion
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <p className="text-sm text-[#9892AB]">
                  Entrez votre adresse e-mail pour recevoir un lien de réinitialisation.
                </p>
                <input
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="nom@exemple.com"
                  className="w-full rounded-xl border border-white/10 bg-[#161224] px-4 py-2.5 text-sm text-white placeholder-[#6D6782] outline-none focus:border-violet-500/70"
                />
                <div className="flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowForgotModal(false)}
                    className="rounded-xl border border-white/10 px-4 py-2 text-sm text-[#9892AB] transition hover:text-white"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110"
                    style={{ backgroundColor: palette.accent }}
                  >
                    Envoyer le lien
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
