import React, { useState } from 'react';
import { BookOpen, Download, KeyRound, Save, User as UserIcon } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { LanguageCode, ThemeMode, User, UserSettings } from '../shared/types';
import { HardwareWorkflow } from './HardwareWorkflow';

export const SettingsProfilePage: React.FC<{
  initialTab?: 'settings' | 'profile' | 'guide';
}> = ({ initialTab = 'settings' }) => {
  const {
    user,
    settings,
    apiFetch,
    downloadFile,
    setSessionData,
    csrfToken,
    updateSettingsLocal,
    notify,
    t,
  } = useApp();

  const [tab, setTab] = useState<'settings' | 'profile' | 'guide'>(initialTab);
  const [profileForm, setProfileForm] = useState({
    fullName: user?.fullName ?? '',
    phone: user?.phone ?? '',
  });
  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
  });
  const [prefs, setPrefs] = useState<UserSettings>(
    settings ?? {
      userId: user?.id ?? 0,
      theme: 'light',
      language: 'en',
      browserNotifications: true,
      soundAlerts: true,
      lowBatteryThreshold: 20,
      pollingIntervalSec: 4,
      showWeatherWidget: true,
      showSolarWidget: true,
      showAnalyticsWidget: true,
    }
  );
  const [saving, setSaving] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ user: User }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify(profileForm),
      });
      setSessionData(res.user, settings, csrfToken);
      notify('success', 'Profile updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; csrfToken: string; sessionToken?: string }>(
        '/api/auth/change-password',
        {
          method: 'POST',
          body: JSON.stringify(pwForm),
        }
      );
      setSessionData(user, settings, res.csrfToken, res.sessionToken);
      setPwForm({ currentPassword: '', newPassword: '' });
      notify('success', 'Password changed and session refreshed.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Password change failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ settings: UserSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(prefs),
      });
      updateSettingsLocal(res.settings);
      notify('success', 'Settings saved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadBackup = async () => {
    try {
      await downloadFile('/api/backup/export', 'solarguard-backup.json');
      notify('success', 'JSON backup downloaded.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to export backup.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#26332C] dark:text-white">
            {tab === 'profile' ? t('profile') : tab === 'guide' ? t('navGuide') : t('navSettings')}
          </h1>
          <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5">
            Customize appearance, language (English / Marathi / Hindi), security, and documentation.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-neutral-200/70 dark:bg-neutral-800/70 self-start">
          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'settings'
                ? 'bg-white dark:bg-[#141E19] text-[#26332C] dark:text-white shadow-sm'
                : 'text-[#758279]'
            }`}
          >
            Preferences
          </button>
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'profile'
                ? 'bg-white dark:bg-[#141E19] text-[#26332C] dark:text-white shadow-sm'
                : 'text-[#758279]'
            }`}
          >
            Profile & Security
          </button>
          <button
            type="button"
            onClick={() => setTab('guide')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'guide'
                ? 'bg-white dark:bg-[#141E19] text-[#26332C] dark:text-white shadow-sm'
                : 'text-[#758279]'
            }`}
          >
            Installation & Help
          </button>
        </div>
      </div>

      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSavePreferences}
            className="lg:col-span-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6 space-y-5"
          >
            <h2 className="text-base font-bold">Interface & Notification Preferences</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pref-theme" className="block text-xs font-medium mb-1">
                  Theme Mode
                </label>
                <select
                  id="pref-theme"
                  value={prefs.theme}
                  onChange={(e) => setPrefs((p) => ({ ...p, theme: e.target.value as ThemeMode }))}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                >
                  <option value="light">{t('lightMode')}</option>
                  <option value="dark">{t('darkMode')}</option>
                </select>
              </div>
              <div>
                <label htmlFor="pref-lang" className="block text-xs font-medium mb-1">
                  {t('languageLabel')}
                </label>
                <select
                  id="pref-lang"
                  value={prefs.language}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, language: e.target.value as LanguageCode }))
                  }
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                >
                  <option value="en">English</option>
                  <option value="mr">मराठी (Marathi)</option>
                  <option value="hi">हिंदी (Hindi)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pref-bat" className="block text-xs font-medium mb-1">
                  Low Battery Alert Threshold (%)
                </label>
                <input
                  id="pref-bat"
                  type="number"
                  min={5}
                  max={50}
                  value={prefs.lowBatteryThreshold}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, lowBatteryThreshold: Number(e.target.value) }))
                  }
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="pref-poll" className="block text-xs font-medium mb-1">
                  Live Monitoring Polling Interval (Seconds)
                </label>
                <input
                  id="pref-poll"
                  type="number"
                  min={2}
                  max={30}
                  value={prefs.pollingIntervalSec}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, pollingIntervalSec: Number(e.target.value) }))
                  }
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-neutral-100 dark:border-neutral-800 text-sm">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.browserNotifications}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, browserNotifications: e.target.checked }))
                  }
                />
                <span>Enable browser push alerts when simulation triggers warnings</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.soundAlerts}
                  onChange={(e) => setPrefs((p) => ({ ...p, soundAlerts: e.target.checked }))}
                />
                <span>Play audible buzzer tone on simulated motion detection</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.showWeatherWidget}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, showWeatherWidget: e.target.checked }))
                  }
                />
                <span>Show supplementary weather widget on Dashboard</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.showAnalyticsWidget}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, showAnalyticsWidget: e.target.checked }))
                  }
                />
                <span>Show analytics charts on Dashboard</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#125537]"
            >
              <Save className="w-3.5 h-3.5" />
              {t('saveChanges')}
            </button>
          </form>

          <div className="lg:col-span-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6 space-y-4">
            <h2 className="text-base font-bold">Data Backup & Recovery</h2>
            <p className="text-xs text-[#758279] dark:text-[#9AA89F] leading-relaxed">
              Export a structured JSON snapshot of your registered farms, SolarGuard devices, and
              alert records for offline backup or academic project archiving.
            </p>
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#176B45] px-4 py-2 text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] hover:bg-[#176B45]/10"
            >
              <Download className="w-3.5 h-3.5" />
              Download JSON Backup
            </button>
            <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 text-xs text-[#758279] space-y-1">
              <p className="font-semibold text-[#26332C] dark:text-white">
                Database Storage Summary
              </p>
              <p>Relational SQLite engine (`solarguard.db`) with foreign-key integrity.</p>
            </div>
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6 space-y-4"
          >
            <h2 className="text-base font-bold flex items-center gap-2">
              <UserIcon className="w-4 h-4 text-[#176B45]" />
              Account Profile
            </h2>
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium mb-1">
                Full Name
              </label>
              <input
                id="prof-name"
                type="text"
                required
                value={profileForm.fullName}
                onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="prof-email" className="block text-xs font-medium mb-1">
                Email Address
              </label>
              <input
                id="prof-email"
                type="email"
                disabled
                value={user?.email ?? ''}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 px-3 py-2 text-sm opacity-70"
              />
            </div>
            <div>
              <label htmlFor="prof-phone" className="block text-xs font-medium mb-1">
                Phone Number
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={profileForm.phone}
                onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#125537]"
            >
              Update Profile
            </button>
          </form>

          <form
            onSubmit={handleChangePassword}
            className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6 space-y-4"
          >
            <h2 className="text-base font-bold flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#176B45]" />
              Change Password
            </h2>
            <div>
              <label htmlFor="pw-curr" className="block text-xs font-medium mb-1">
                Current Password
              </label>
              <input
                id="pw-curr"
                type="password"
                required
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm((p) => ({ ...p, currentPassword: e.target.value }))}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="pw-new" className="block text-xs font-medium mb-1">
                New Password
              </label>
              <input
                id="pw-new"
                type="password"
                required
                value={pwForm.newPassword}
                onChange={(e) => setPwForm((p) => ({ ...p, newPassword: e.target.value }))}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
              />
              <p className="text-[11px] text-[#758279] mt-1">
                Min 8 chars, including uppercase, lowercase, and a number.
              </p>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#125537]"
            >
              Change Password
            </button>
          </form>
        </div>
      )}

      {tab === 'guide' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6 space-y-4">
            <h2 className="text-base font-bold flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#176B45]" />
              Hardware Setup & Simulation Demonstration Guide
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm text-[#758279] dark:text-[#9AA89F]">
              <div className="space-y-2">
                <h3 className="font-semibold text-[#26332C] dark:text-white">
                  1. Field Pole Mounting (Physical Reference)
                </h3>
                <p>
                  Mount the 18V solar panel facing south at ~25° tilt, house the charge controller,
                  12V battery, 5V regulator, and Arduino Uno inside a weatherproof enclosure, and
                  aim the HC-SR501 PIR sensor toward crop entry borders at 1.2m–1.8m height.
                </p>
              </div>
              <div className="space-y-2">
                <h3 className="font-semibold text-[#26332C] dark:text-white">
                  2. Running Software Simulation Mode
                </h3>
                <p>
                  Open Live Monitoring, select a registered device, and trigger Detect Motion, No
                  Motion, Low Battery, Solar Charging, Disconnection, or Sensor Error. All changes
                  persist to the database and reflect across Alerts, Solar Monitoring, and Reports.
                </p>
              </div>
            </div>
          </div>
          <HardwareWorkflow />
        </div>
      )}
    </div>
  );
};
