const AUTH_STORAGE_KEY = 'focusflow_auth_session_v1';

export interface AuthSession {
  email: string;
  loggedInAt: string;
}

export const authService = {
  getSession(): AuthSession | null {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AuthSession;
    } catch {
      return null;
    }
  },

  login(email: string): AuthSession {
    const session: AuthSession = {
      email: email.trim() || 'nom@exemple.com',
      loggedInAt: new Date().toISOString(),
    };
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    return session;
  },

  logout(): void {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  },
};
