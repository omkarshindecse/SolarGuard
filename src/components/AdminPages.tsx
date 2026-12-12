import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Cpu,
  MapPin,
  Save,
  ScrollText,
  Search,
  Shield,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { ActivityLog, DashboardSummary, User } from '../shared/types';
import type { AppPage } from './AppShell';

export const AdminDashboard: React.FC<{ onNavigate: (page: AppPage) => void }> = ({
  onNavigate,
}) => {
  const { apiFetch, notify, t } = useApp();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<DashboardSummary>('/api/dashboard?scope=admin');
      setSummary(res);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, notify]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading || !summary) {
    return (
      <div className="h-64 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] animate-pulse" />
    );
  }

  const cards = [
    {
      label: 'Total Farmers',
      value: summary.totalFarmers ?? 0,
      icon: <Users className="w-4 h-4 text-[#176B45]" />,
      page: 'admin-users' as AppPage,
    },
    {
      label: 'Total Farms',
      value: summary.totalFarms,
      icon: <MapPin className="w-4 h-4 text-[#2E8B57]" />,
      page: 'admin-farms' as AppPage,
    },
    {
      label: 'Registered Devices',
      value: summary.totalDevices,
      icon: <Cpu className="w-4 h-4 text-[#176B45]" />,
      page: 'admin-devices' as AppPage,
    },
    {
      label: 'Online Devices',
      value: summary.connectedDevices,
      icon: <Wifi className="w-4 h-4 text-[#2E8B57]" />,
      page: 'admin-devices' as AppPage,
    },
    {
      label: 'Offline Devices',
      value: summary.offlineDevices ?? 0,
      icon: <WifiOff className="w-4 h-4 text-red-600" />,
      page: 'admin-devices' as AppPage,
    },
    {
      label: 'Total Motion Events',
      value: summary.totalMotionEvents ?? 0,
      icon: <Activity className="w-4 h-4 text-[#E7B84B]" />,
      page: 'admin-simulation' as AppPage,
    },
    {
      label: 'Total System Alerts',
      value: summary.totalAlerts ?? 0,
      icon: <Bell className="w-4 h-4 text-red-600" />,
      page: 'admin-alerts' as AppPage,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#26332C] dark:text-white flex items-center gap-2">
            <Shield className="w-6 h-6 text-[#176B45]" />
            {t('navAdminDashboard')}
          </h1>
          <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5">
            System-wide administration across all farmer accounts, farms, devices, and simulation
            events.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('admin-simulation')}
          className="rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#125537] self-start"
        >
          Manage Global Simulation
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => onNavigate(c.page)}
            className="text-left rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4 hover:border-[#176B45] transition-colors"
          >
            <div className="flex items-center justify-between text-xs text-[#758279] mb-2">
              <span>{c.label}</span>
              {c.icon}
            </div>
            <p className="text-2xl font-bold font-mono-num text-[#26332C] dark:text-white">
              {c.value}
            </p>
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="text-base font-bold">Recent System-Wide Device Activity</h2>
          <button
            type="button"
            onClick={() => onNavigate('admin-logs')}
            className="text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] hover:underline"
          >
            View Audit Logs
          </button>
        </div>
        <div className="divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
          {summary.recentActivity.map((ev) => (
            <div key={ev.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-semibold text-sm">{ev.deviceName}</span>
                <span className="mx-2 text-[#758279]">·</span>
                <span className="text-[#758279]">{ev.farmName}</span>
                <p className="text-[#758279] dark:text-[#9AA89F] mt-0.5">{ev.description}</p>
              </div>
              <span className="font-mono-num text-[#758279]">
                {new Date(ev.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

interface AdminUserRow extends User {
  farmCount: number;
  deviceCount: number;
}

export const AdminUsersPage: React.FC = () => {
  const { apiFetch, notify, user: currentUser, t } = useApp();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadUsers = useCallback(async () => {
    try {
      const res = await apiFetch<{ users: AdminUserRow[] }>('/api/admin/users');
      setUsers(res.users);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, notify]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const toggleStatus = async (u: AdminUserRow) => {
    try {
      await apiFetch(`/api/admin/users/${u.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      notify('success', `${u.fullName} is now ${!u.isActive ? 'active' : 'deactivated'}.`);
      await loadUsers();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const filtered = users.filter((u) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      u.fullName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#26332C] dark:text-white">{t('navAdminUsers')}</h1>
        <p className="text-xs text-[#758279] mt-0.5">
          Inspect registered farmers and administrators, monitor resource ownership, and manage
          account status.
        </p>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#758279] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, or role..."
          aria-label="Search users"
          className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] pl-9 pr-3 py-2 text-sm"
        />
      </div>

      {loading ? (
        <div className="h-48 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] animate-pulse" />
      ) : (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[#758279]">
                  <th className="py-3 px-4 font-medium">Name</th>
                  <th className="py-3 px-4 font-medium">Email</th>
                  <th className="py-3 px-4 font-medium">Role</th>
                  <th className="py-3 px-4 font-medium text-right">Farms</th>
                  <th className="py-3 px-4 font-medium text-right">Devices</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Access Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {filtered.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-semibold text-sm">{u.fullName}</td>
                    <td className="py-3 px-4 text-[#758279]">{u.email}</td>
                    <td className="py-3 px-4 capitalize font-medium">{u.role}</td>
                    <td className="py-3 px-4 text-right font-mono-num">{u.farmCount}</td>
                    <td className="py-3 px-4 text-right font-mono-num">{u.deviceCount}</td>
                    <td className="py-3 px-4 font-semibold">
                      <span className={u.isActive ? 'text-[#176B45]' : 'text-red-600'}>
                        {u.isActive ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {u.id === currentUser?.id ? (
                        <span className="text-[#758279]">Current Admin</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleStatus(u)}
                          className="rounded-md border border-neutral-300 dark:border-neutral-700 px-2.5 py-1 font-medium hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
                        >
                          {u.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminActivityLogsPage: React.FC = () => {
  const { apiFetch, notify, t } = useApp();
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ logs: ActivityLog[] }>('/api/admin/activity-logs')
      .then((res) => setLogs(res.logs))
      .catch((err) => notify('error', err instanceof Error ? err.message : 'Unable to load logs.'))
      .finally(() => setLoading(false));
  }, [apiFetch, notify]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#26332C] dark:text-white flex items-center gap-2">
          <ScrollText className="w-5 h-5 text-[#176B45]" />
          {t('navAdminLogs')}
        </h1>
        <p className="text-xs text-[#758279] mt-0.5">
          Server-recorded audit trail of authentication, farm/device CRUD, simulation actions, and
          administrator updates.
        </p>
      </div>

      {loading ? (
        <div className="h-48 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] animate-pulse" />
      ) : (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[#758279]">
                  <th className="py-3 px-4 font-medium">Timestamp</th>
                  <th className="py-3 px-4 font-medium">Actor</th>
                  <th className="py-3 px-4 font-medium">Action</th>
                  <th className="py-3 px-4 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 px-4 font-mono-num text-[#758279] whitespace-nowrap">
                      {new Date(l.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-medium whitespace-nowrap">
                      {l.userName || 'System'}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-[#176B45] dark:text-[#6EE7B7] whitespace-nowrap">
                      {l.action}
                    </td>
                    <td className="py-2.5 px-4 text-[#758279] dark:text-[#9AA89F]">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export const AdminSettingsPage: React.FC = () => {
  const { apiFetch, notify, t } = useApp();
  const [appSettings, setAppSettings] = useState<Record<string, string>>({
    default_polling_interval_sec: '4',
    low_battery_alert_threshold: '20',
    simulation_mode_banner: 'true',
    weather_city_label: 'Nashik, IN',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<{ appSettings: Record<string, string> }>('/api/admin/settings')
      .then((res) => setAppSettings((prev) => ({ ...prev, ...res.appSettings })))
      .catch(() => {});
  }, [apiFetch]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ appSettings }),
      });
      notify('success', 'System application settings updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save system settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-[#26332C] dark:text-white">
          {t('navAdminSettings')}
        </h1>
        <p className="text-xs text-[#758279] mt-0.5">
          Global platform defaults for simulation thresholds, polling cadence, and weather context.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6 space-y-4"
      >
        <div>
          <label htmlFor="sys-poll" className="block text-xs font-medium mb-1">
            Default Live Monitoring Polling Interval (Seconds)
          </label>
          <input
            id="sys-poll"
            type="number"
            min={2}
            max={30}
            value={appSettings.default_polling_interval_sec}
            onChange={(e) =>
              setAppSettings((p) => ({ ...p, default_polling_interval_sec: e.target.value }))
            }
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm font-mono-num"
          />
        </div>
        <div>
          <label htmlFor="sys-bat" className="block text-xs font-medium mb-1">
            Global Low Battery Alert Threshold (%)
          </label>
          <input
            id="sys-bat"
            type="number"
            min={5}
            max={50}
            value={appSettings.low_battery_alert_threshold}
            onChange={(e) =>
              setAppSettings((p) => ({ ...p, low_battery_alert_threshold: e.target.value }))
            }
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm font-mono-num"
          />
        </div>
        <div>
          <label htmlFor="sys-city" className="block text-xs font-medium mb-1">
            Default Weather Region Label
          </label>
          <input
            id="sys-city"
            type="text"
            value={appSettings.weather_city_label}
            onChange={(e) =>
              setAppSettings((p) => ({ ...p, weather_city_label: e.target.value }))
            }
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#125537]"
        >
          <Save className="w-3.5 h-3.5" />
          Save System Settings
        </button>
      </form>
    </div>
  );
};
