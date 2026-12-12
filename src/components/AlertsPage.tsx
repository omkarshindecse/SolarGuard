import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Check, CheckCheck, Eye, Search, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Alert } from '../shared/types';

export const AlertsPage: React.FC<{ adminAll?: boolean }> = ({ adminAll = false }) => {
  const { apiFetch, setUnreadAlerts, notify, t } = useApp();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [selectedAlert, setSelectedAlert] = useState<Alert | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [notifPerm, setNotifPerm] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  const loadAlerts = useCallback(async () => {
    try {
      const res = await apiFetch<{ alerts: Alert[] }>(`/api/alerts${adminAll ? '?all=1' : ''}`);
      setAlerts(res.alerts);
      if (!adminAll) {
        setUnreadAlerts(res.alerts.filter((a) => !a.isRead).length);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load alerts.');
    } finally {
      setLoading(false);
    }
  }, [adminAll, apiFetch, notify, setUnreadAlerts]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const markRead = async (id: number) => {
    try {
      await apiFetch(`/api/alerts/${id}/read`, { method: 'POST' });
      await loadAlerts();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to mark alert read.');
    }
  };

  const markAllRead = async () => {
    try {
      await apiFetch(`/api/alerts/read-all${adminAll ? '?all=1' : ''}`, { method: 'POST' });
      notify('success', 'All alerts marked as read.');
      await loadAlerts();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to mark all read.');
    }
  };

  const resolveAlert = async (id: number, note?: string) => {
    try {
      await apiFetch(`/api/alerts/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ note: note || 'Verified and resolved.' }),
      });
      notify('success', 'Alert marked as resolved.');
      setSelectedAlert(null);
      setResolutionNote('');
      await loadAlerts();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to resolve alert.');
    }
  };

  const deleteAlert = async (id: number) => {
    try {
      await apiFetch(`/api/alerts/${id}`, { method: 'DELETE' });
      notify('success', 'Alert deleted.');
      if (selectedAlert?.id === id) setSelectedAlert(null);
      await loadAlerts();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete alert.');
    }
  };

  const requestBrowserNotifications = async () => {
    if (!('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      notify('success', 'Browser notifications enabled for SolarGuard simulation alerts.');
    }
  };

  const filtered = alerts.filter((a) => {
    const q = search.trim().toLowerCase();
    const matchText =
      !q ||
      a.description.toLowerCase().includes(q) ||
      a.alertType.toLowerCase().includes(q) ||
      (a.farmName ?? '').toLowerCase().includes(q) ||
      (a.deviceName ?? '').toLowerCase().includes(q);
    const matchType = typeFilter === 'all' || a.alertType === typeFilter;
    return matchText && matchType;
  });

  const alertTypes = Array.from(new Set(alerts.map((a) => a.alertType)));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#26332C] dark:text-white">
            {adminAll ? t('navAdminAlerts') : t('navAlerts')}
          </h1>
          <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5">
            Simulated motion warnings, battery alerts, and device status notifications.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {notifPerm === 'default' && (
            <button
              type="button"
              onClick={requestBrowserNotifications}
              className="rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-2 text-xs font-medium"
            >
              Enable Browser Alerts
            </button>
          )}
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B45] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#125537]"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            {t('markAllRead')}
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#758279] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search alert description, farm, or device..."
            aria-label="Search alerts"
            className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select
          aria-label="Filter alerts by type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] px-3 py-2 text-xs font-medium"
        >
          <option value="all">All Alert Types</option>
          {alertTypes.map((tp) => (
            <option key={tp} value={tp}>
              {tp}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="h-48 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-10 text-center">
          <Bell className="w-8 h-8 text-[#758279] mx-auto mb-2" />
          <p className="text-sm font-semibold">No alerts found</p>
          <p className="text-xs text-[#758279] mt-1">
            All monitored farms are currently clear.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] divide-y divide-neutral-100 dark:divide-neutral-800">
          {filtered.map((a) => (
            <div
              key={a.id}
              className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                !a.isRead ? 'bg-[#176B45]/[0.03] dark:bg-[#176B45]/10' : ''
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`font-bold ${
                      a.severity === 'critical'
                        ? 'text-red-600'
                        : a.severity === 'warning'
                          ? 'text-amber-600'
                          : 'text-[#176B45] dark:text-[#6EE7B7]'
                    }`}
                  >
                    {a.alertType}
                  </span>
                  <span className="text-[#758279]">·</span>
                  <span className="text-[#758279] dark:text-[#9AA89F]">
                    {a.farmName ?? 'System'} / {a.deviceName ?? 'General'}
                  </span>
                  <span className="text-[#758279]">·</span>
                  <span className="font-mono-num text-[#758279]">
                    {new Date(a.createdAt).toLocaleString()}
                  </span>
                  {!a.isRead && (
                    <>
                      <span className="text-[#758279]">·</span>
                      <span className="font-semibold text-[#176B45] dark:text-[#6EE7B7]">
                        Unread
                      </span>
                    </>
                  )}
                  {a.isResolved && (
                    <>
                      <span className="text-[#758279]">·</span>
                      <span className="text-[#2E8B57] font-semibold">Resolved</span>
                    </>
                  )}
                </div>
                <p className="text-sm text-[#26332C] dark:text-[#EDF2EE]">{a.description}</p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!a.isRead && (
                  <button
                    type="button"
                    onClick={() => markRead(a.id)}
                    className="rounded-md border border-neutral-200 dark:border-neutral-700 px-2.5 py-1 text-xs font-medium hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
                  >
                    Mark Read
                  </button>
                )}
                {!a.isResolved && (
                  <button
                    type="button"
                    onClick={() => resolveAlert(a.id)}
                    className="inline-flex items-center gap-1 rounded-md bg-[#176B45] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#125537]"
                  >
                    <Check className="w-3 h-3" />
                    Resolve
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAlert(a);
                    setResolutionNote(a.resolutionNote ?? '');
                  }}
                  aria-label={`View alert ${a.id} details`}
                  className="p-1.5 rounded-md hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <Eye className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteAlert(a.id)}
                  aria-label={`Delete alert ${a.id}`}
                  className="p-1.5 rounded-md hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6 shadow-xl space-y-4"
          >
            <div>
              <p className="text-xs font-mono-num text-[#758279]">Alert #{selectedAlert.id}</p>
              <h2 className="text-lg font-bold mt-0.5">{selectedAlert.alertType}</h2>
            </div>
            <p className="text-sm text-[#758279] dark:text-[#9AA89F]">
              {selectedAlert.description}
            </p>
            <div className="text-xs space-y-1 font-mono-num text-[#758279]">
              <p>Farm: {selectedAlert.farmName ?? 'N/A'}</p>
              <p>Device: {selectedAlert.deviceName ?? 'N/A'}</p>
              <p>Recorded: {new Date(selectedAlert.createdAt).toLocaleString()}</p>
              {selectedAlert.resolvedAt && (
                <p>Resolved: {new Date(selectedAlert.resolvedAt).toLocaleString()}</p>
              )}
            </div>
            {!selectedAlert.isResolved && (
              <div>
                <label htmlFor="res-note" className="block text-xs font-medium mb-1">
                  Resolution Note
                </label>
                <input
                  id="res-note"
                  type="text"
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Field checked and confirmed clear..."
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedAlert(null)}
                className="rounded-lg border border-neutral-300 dark:border-neutral-700 px-4 py-2 text-xs font-medium"
              >
                Close
              </button>
              {!selectedAlert.isResolved && (
                <button
                  type="button"
                  onClick={() => resolveAlert(selectedAlert.id, resolutionNote)}
                  className="rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white"
                >
                  Save Resolution
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
