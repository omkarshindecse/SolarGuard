import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { translate } from '../i18n/translations';
import type { LanguageCode, ThemeMode, User, UserSettings } from '../shared/types';
import {
  handleStaticFallbackRequest,
  isStaticFallbackMode,
  setStaticFallbackMode,
} from '../utils/localFallbackApi';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'warning' | 'info';
  text: string;
}

const SESSION_STORAGE_KEY = 'solarguard_session_token';

function readStoredSessionToken(): string | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(SESSION_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

function writeStoredSessionToken(token: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (token) {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}

interface AppContextValue {
  user: User | null;
  settings: UserSettings | null;
  csrfToken: string | null;
  authLoading: boolean;
  theme: ThemeMode;
  language: LanguageCode;
  unreadAlerts: number;
  setUnreadAlerts: React.Dispatch<React.SetStateAction<number>>;
  t: (key: string) => string;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
  downloadFile: (url: string, fallbackFilename: string) => Promise<void>;
  refreshAuth: () => Promise<void>;
  setSessionData: (
    user: User | null,
    settings: UserSettings | null,
    csrfToken: string | null,
    sessionToken?: string | null
  ) => void;
  updateSettingsLocal: (next: UserSettings) => void;
  toggleThemeQuick: () => Promise<void>;
  setLanguageQuick: (lang: LanguageCode) => Promise<void>;
  notify: (type: ToastMessage['type'], text: string) => void;
  triggerBrowserNotification: (title: string, body: string) => void;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(() => readStoredSessionToken());
  const [authLoading, setAuthLoading] = useState(true);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const theme: ThemeMode = settings?.theme ?? 'light';
  const language: LanguageCode = settings?.language ?? 'en';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const triggerBrowserNotification = useCallback(
    (title: string, body: string) => {
      if (!settings?.browserNotifications) return;
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(title, { body, icon: '/pwa-192x192.png' });
        } catch {
          // Ignore environments blocking Notification constructor
        }
      }
    },
    [settings?.browserNotifications]
  );

  const apiFetch = useCallback(
    async <T = unknown>(url: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers);
      if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
        headers.set('Content-Type', 'application/json');
      }
      const activeBearer = sessionToken ?? readStoredSessionToken();
      if (activeBearer && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${activeBearer}`);
      }
      if (csrfToken && ['POST', 'PUT', 'PATCH', 'DELETE'].includes((options.method || 'GET').toUpperCase())) {
        headers.set('X-CSRF-Token', csrfToken);
      }

      const runFallback = async (): Promise<T> => {
        const fb = await handleStaticFallbackRequest(url, { ...options, headers });
        if (!fb.ok) {
          if (fb.status === 401) {
            writeStoredSessionToken(null);
            setSessionToken(null);
          }
          const msg =
            typeof fb.body === 'object' && fb.body && 'error' in fb.body
              ? String((fb.body as { error: unknown }).error)
              : `Request failed (${fb.status})`;
          throw new Error(msg);
        }
        return fb.body as T;
      };

      if (isStaticFallbackMode()) {
        return runFallback();
      }

      const res = await fetch(url, { ...options, headers, credentials: 'same-origin' });
      const contentType = res.headers.get('content-type') || '';
      if ((res.status === 404 || res.status === 405) && !contentType.includes('application/json')) {
        setStaticFallbackMode(true);
        return runFallback();
      }

      const data = contentType.includes('application/json') ? await res.json() : await res.text();
      if (!res.ok) {
        if (res.status === 401) {
          writeStoredSessionToken(null);
          setSessionToken(null);
        }
        const msg =
          typeof data === 'object' && data && 'error' in data
            ? String((data as { error: unknown }).error)
            : `Request failed (${res.status})`;
        throw new Error(msg);
      }
      return data as T;
    },
    [csrfToken, sessionToken]
  );

  const downloadFile = useCallback(
    async (url: string, fallbackFilename: string) => {
      const headers = new Headers();
      const activeBearer = sessionToken ?? readStoredSessionToken();
      if (activeBearer) {
        headers.set('Authorization', `Bearer ${activeBearer}`);
      }

      const triggerDownload = (blob: Blob, disposition: string) => {
        const match = /filename="?([^"]+)"?/i.exec(disposition);
        const filename = match?.[1] || fallbackFilename;
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      };

      if (isStaticFallbackMode()) {
        const fb = await handleStaticFallbackRequest(url, { headers });
        if (!fb.ok) throw new Error(`Download failed (${fb.status})`);
        const blob = new Blob([fb.rawText ?? ''], { type: 'text/plain;charset=utf-8' });
        triggerDownload(blob, fb.headers?.['content-disposition'] || '');
        return;
      }

      const res = await fetch(url, { headers, credentials: 'same-origin' });
      const contentType = res.headers.get('content-type') || '';
      if ((res.status === 404 || res.status === 405) && !contentType.includes('application/json')) {
        setStaticFallbackMode(true);
        const fb = await handleStaticFallbackRequest(url, { headers });
        if (!fb.ok) throw new Error(`Download failed (${fb.status})`);
        const blob = new Blob([fb.rawText ?? ''], { type: 'text/plain;charset=utf-8' });
        triggerDownload(blob, fb.headers?.['content-disposition'] || '');
        return;
      }

      if (!res.ok) {
        throw new Error(`Download failed (${res.status})`);
      }
      const blob = await res.blob();
      triggerDownload(blob, res.headers.get('content-disposition') || '');
    },
    [sessionToken]
  );

  const refreshAuth = useCallback(async () => {
    const applyAuthPayload = (data: {
      authenticated: boolean;
      user: User | null;
      settings: UserSettings | null;
      csrfToken: string | null;
      sessionToken?: string | null;
    }) => {
      if (data.authenticated && data.user) {
        setUser(data.user);
        setSettings(data.settings);
        setCsrfToken(data.csrfToken);
        if (data.sessionToken) {
          writeStoredSessionToken(data.sessionToken);
          setSessionToken(data.sessionToken);
        }
      } else {
        setUser(null);
        setSettings(null);
        setCsrfToken(null);
        writeStoredSessionToken(null);
        setSessionToken(null);
      }
    };

    try {
      const headers = new Headers();
      const activeBearer = readStoredSessionToken();
      if (activeBearer) {
        headers.set('Authorization', `Bearer ${activeBearer}`);
      }

      if (isStaticFallbackMode()) {
        const fb = await handleStaticFallbackRequest('/api/auth/me', { headers });
        applyAuthPayload(
          fb.body as {
            authenticated: boolean;
            user: User | null;
            settings: UserSettings | null;
            csrfToken: string | null;
            sessionToken?: string | null;
          }
        );
        return;
      }

      const res = await fetch('/api/auth/me', { headers, credentials: 'same-origin' });
      const contentType = res.headers.get('content-type') || '';
      if ((res.status === 404 || res.status === 405) && !contentType.includes('application/json')) {
        setStaticFallbackMode(true);
        const fb = await handleStaticFallbackRequest('/api/auth/me', { headers });
        applyAuthPayload(
          fb.body as {
            authenticated: boolean;
            user: User | null;
            settings: UserSettings | null;
            csrfToken: string | null;
            sessionToken?: string | null;
          }
        );
        return;
      }

      if (!res.ok || !contentType.includes('application/json')) {
        throw new Error('Auth check returned non-JSON');
      }
      setStaticFallbackMode(false);
      const data = (await res.json()) as {
        authenticated: boolean;
        user: User | null;
        settings: UserSettings | null;
        csrfToken: string | null;
        sessionToken?: string | null;
      };
      applyAuthPayload(data);
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const setSessionData = useCallback(
    (
      nextUser: User | null,
      nextSettings: UserSettings | null,
      nextCsrf: string | null,
      nextSessionToken?: string | null
    ) => {
      setUser(nextUser);
      setSettings(nextSettings);
      setCsrfToken(nextCsrf);
      if (nextSessionToken !== undefined) {
        writeStoredSessionToken(nextSessionToken);
        setSessionToken(nextSessionToken);
      }
      setAuthLoading(false);
    },
    []
  );

  const updateSettingsLocal = useCallback((next: UserSettings) => {
    setSettings(next);
  }, []);

  const toggleThemeQuick = useCallback(async () => {
    if (!settings) return;
    const nextTheme: ThemeMode = settings.theme === 'dark' ? 'light' : 'dark';
    const next = { ...settings, theme: nextTheme };
    setSettings(next);
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
    } catch {
      // Revert if failed
      setSettings(settings);
    }
  }, [apiFetch, settings]);

  const setLanguageQuick = useCallback(
    async (lang: LanguageCode) => {
      if (!settings) return;
      const next = { ...settings, language: lang };
      setSettings(next);
      try {
        await apiFetch('/api/settings', {
          method: 'PUT',
          body: JSON.stringify(next),
        });
      } catch {
        setSettings(settings);
      }
    },
    [apiFetch, settings]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    }
    writeStoredSessionToken(null);
    setSessionToken(null);
    setUser(null);
    setSettings(null);
    setCsrfToken(null);
    setUnreadAlerts(0);
  }, [apiFetch]);

  const t = useCallback((key: string) => translate(language, key), [language]);

  return (
    <AppContext.Provider
      value={{
        user,
        settings,
        csrfToken,
        authLoading,
        theme,
        language,
        unreadAlerts,
        setUnreadAlerts,
        t,
        apiFetch,
        downloadFile,
        refreshAuth,
        setSessionData,
        updateSettingsLocal,
        toggleThemeQuick,
        setLanguageQuick,
        notify,
        triggerBrowserNotification,
        logout,
      }}
    >
      {children}
      {/* Toast Notification Stack */}
      <div className="no-print fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg transition-all ${
              toast.type === 'success'
                ? 'bg-[#176B45] text-white border-[#125537]'
                : toast.type === 'error'
                  ? 'bg-[#B91C1C] text-white border-[#991B1B]'
                  : toast.type === 'warning'
                    ? 'bg-[#B45309] text-white border-[#92400E]'
                    : 'bg-white dark:bg-[#141E19] text-[#26332C] dark:text-[#EDF2EE] border-neutral-200 dark:border-neutral-800'
            }`}
          >
            <span className="leading-snug">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== toast.id))}
              className="text-xs opacity-80 hover:opacity-100 whitespace-nowrap shrink-0"
              aria-label="Dismiss notification"
            >
              Close
            </button>
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
