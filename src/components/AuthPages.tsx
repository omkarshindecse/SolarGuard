import React, { useState } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck, Sprout } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { User, UserSettings } from '../shared/types';
import {
  handleStaticFallbackRequest,
  isStaticFallbackMode,
  setStaticFallbackMode,
} from '../utils/localFallbackApi';

export type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

interface AuthPagesProps {
  mode: AuthMode;
  onChangeMode: (mode: AuthMode) => void;
  onBackLanding: () => void;
}

export const AuthPages: React.FC<AuthPagesProps> = ({
  mode,
  onChangeMode,
  onBackLanding,
}) => {
  const { setSessionData, notify } = useApp();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [issuedDemoToken, setIssuedDemoToken] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const parseJsonResponse = async <T,>(res: Response): Promise<T> => {
    const raw = await res.text();
    const contentType = res.headers.get('content-type') || '';
    if (!raw.trim()) {
      return {} as T;
    }
    if (contentType.includes('application/json') || raw.trim().startsWith('{') || raw.trim().startsWith('[')) {
      try {
        return JSON.parse(raw) as T;
      } catch {
        throw new Error(`Invalid response from server (${res.status}). Please retry.`);
      }
    }
    throw new Error(
      `Authentication service returned an unexpected response (${res.status}). Please refresh the page and try again.`
    );
  };

  const submitAuthRequest = async <T extends { error?: string }>(
    url: string,
    payload: Record<string, unknown>,
    defaultError: string
  ): Promise<T> => {
    const runFallback = async (): Promise<T> => {
      const fb = await handleStaticFallbackRequest(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const fbData = fb.body as T;
      if (!fb.ok) {
        throw new Error(fbData?.error || defaultError);
      }
      return fbData;
    };

    if (isStaticFallbackMode()) {
      return runFallback();
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload),
    });
    const contentType = res.headers.get('content-type') || '';
    if ((res.status === 404 || res.status === 405) && !contentType.includes('application/json')) {
      setStaticFallbackMode(true);
      return runFallback();
    }

    const data = await parseJsonResponse<T>(res);
    if (!res.ok) {
      throw new Error(data.error || defaultError);
    }
    return data;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const data = await submitAuthRequest<{
          error?: string;
          user?: User;
          settings?: UserSettings;
          csrfToken?: string;
          sessionToken?: string;
        }>('/api/auth/login', { email, password }, 'Login failed');
        if (!data.user) throw new Error(data.error || 'Login failed');
        setSessionData(data.user, data.settings ?? null, data.csrfToken ?? null, data.sessionToken ?? null);
        notify('success', `Welcome back, ${data.user.fullName}`);
      } else if (mode === 'register') {
        const data = await submitAuthRequest<{
          error?: string;
          user?: User;
          settings?: UserSettings;
          csrfToken?: string;
          sessionToken?: string;
        }>('/api/auth/register', { fullName, email, phone, password }, 'Registration failed');
        if (!data.user) throw new Error(data.error || 'Registration failed');
        setSessionData(data.user, data.settings ?? null, data.csrfToken ?? null, data.sessionToken ?? null);
        notify('success', 'Farmer account created successfully.');
      } else if (mode === 'forgot') {
        const data = await submitAuthRequest<{
          error?: string;
          message?: string;
          demoResetToken?: string;
        }>('/api/auth/forgot-password', { email }, 'Request failed');
        setInfoMsg(data.message || 'Reset token issued.');
        if (data.demoResetToken) {
          setIssuedDemoToken(data.demoResetToken);
          setResetToken(data.demoResetToken);
        }
      } else if (mode === 'reset') {
        const data = await submitAuthRequest<{ error?: string; message?: string }>(
          '/api/auth/reset-password',
          { token: resetToken, newPassword: password },
          'Reset failed'
        );
        setInfoMsg(data.message || 'Password updated.');
        setPassword('');
        onChangeMode('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (role: 'farmer' | 'admin') => {
    setError('');
    if (role === 'farmer') {
      setEmail('farmer@solarguard.local');
      setPassword('Farmer@123');
    } else {
      setEmail('admin@solarguard.local');
      setPassword('Admin@123');
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAF7] dark:bg-[#0D1411] flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={onBackLanding}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#758279] dark:text-[#9AA89F] hover:text-[#176B45] mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to SolarGuard Home
        </button>

        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-7 shadow-sm">
          <div className="flex items-center gap-2.5 mb-2">
            <div className="w-9 h-9 rounded-lg bg-[#176B45] flex items-center justify-center text-[#E7B84B]">
              {mode === 'forgot' || mode === 'reset' ? (
                <KeyRound className="w-5 h-5" />
              ) : (
                <Sprout className="w-5 h-5" />
              )}
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#26332C] dark:text-white">
                {mode === 'login' && 'Sign in to SolarGuard'}
                {mode === 'register' && 'Create Farmer Account'}
                {mode === 'forgot' && 'Forgot Password'}
                {mode === 'reset' && 'Reset Password'}
              </h1>
              <p className="text-xs text-[#758279] dark:text-[#9AA89F]">
                Smart Solar-Powered Crop Protection Platform
              </p>
            </div>
          </div>

          {mode === 'login' && (
            <div className="mt-4 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#F8FAF7] dark:bg-[#0D1411] p-3">
              <p className="text-[11px] font-semibold text-[#758279] dark:text-[#9AA89F] mb-2">
                Local Evaluation Demo Credentials
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => fillDemo('farmer')}
                  className="rounded-md border border-[#176B45]/40 bg-white dark:bg-[#141E19] px-2.5 py-1 text-xs font-medium text-[#176B45] dark:text-[#6EE7B7] hover:bg-[#176B45]/10"
                >
                  Use Farmer Demo
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('admin')}
                  className="rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#141E19] px-2.5 py-1 text-xs font-medium text-[#26332C] dark:text-[#EDF2EE] hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  Use Admin Demo
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label htmlFor="auth-fullname" className="block text-xs font-medium mb-1">
                    Full Name
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Rajesh Patil"
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#176B45]"
                  />
                </div>
                <div>
                  <label htmlFor="auth-phone" className="block text-xs font-medium mb-1">
                    Phone Number
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#176B45]"
                  />
                </div>
              </>
            )}

            {(mode === 'login' || mode === 'register' || mode === 'forgot') && (
              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium mb-1">
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="farmer@solarguard.local"
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#176B45]"
                />
              </div>
            )}

            {mode === 'reset' && (
              <div>
                <label htmlFor="auth-token" className="block text-xs font-medium mb-1">
                  Reset Token
                </label>
                <input
                  id="auth-token"
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste reset token"
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3.5 py-2 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#176B45]"
                />
              </div>
            )}

            {(mode === 'login' || mode === 'register' || mode === 'reset') && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium mb-1">
                  {mode === 'reset' ? 'New Password' : 'Password'}
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#176B45]"
                />
                {(mode === 'register' || mode === 'reset') && (
                  <p className="mt-1 text-[11px] text-[#758279] dark:text-[#9AA89F]">
                    Minimum 8 characters with uppercase, lowercase, and a number.
                  </p>
                )}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            {infoMsg && (
              <div
                role="status"
                className="rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300 space-y-1.5"
              >
                <p>{infoMsg}</p>
                {issuedDemoToken && (
                  <div>
                    <p className="font-mono-num break-all text-[11px]">{issuedDemoToken}</p>
                    <button
                      type="button"
                      onClick={() => onChangeMode('reset')}
                      className="font-semibold underline text-[#176B45] dark:text-[#6EE7B7]"
                    >
                      Proceed to Reset Password
                    </button>
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-[#176B45] py-2.5 text-sm font-semibold text-white hover:bg-[#125537] disabled:opacity-60 transition-colors"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                    ? 'Create Farmer Account'
                    : mode === 'forgot'
                      ? 'Generate Reset Token'
                      : 'Update Password'}
            </button>
          </form>

          {mode === 'register' && (
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-[#758279] dark:text-[#9AA89F]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#176B45]" />
              Public registration creates standard Farmer accounts only.
            </p>
          )}

          <div className="mt-5 pt-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            {mode === 'login' ? (
              <>
                <button
                  type="button"
                  onClick={() => onChangeMode('register')}
                  className="font-semibold text-[#176B45] dark:text-[#6EE7B7] hover:underline"
                >
                  Register as Farmer
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMode('forgot')}
                  className="text-[#758279] dark:text-[#9AA89F] hover:underline"
                >
                  Forgot password?
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onChangeMode('login')}
                className="font-semibold text-[#176B45] dark:text-[#6EE7B7] hover:underline"
              >
                Back to Sign In
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
