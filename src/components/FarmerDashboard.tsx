import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Bell,
  CloudSun,
  Cpu,
  MapPin,
  Radio,
  RefreshCw,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AnalyticsPayload, DashboardSummary, WeatherSnapshot } from '../shared/types';
import { BarChartCard, DonutChartCard, LineChartCard } from './Charts';
import type { AppPage } from './AppShell';

interface FarmerDashboardProps {
  onNavigate: (page: AppPage) => void;
}

export const FarmerDashboard: React.FC<FarmerDashboardProps> = ({ onNavigate }) => {
  const { apiFetch, settings, setUnreadAlerts, t } = useApp();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    try {
      setError('');
      const [dash, anal, wx] = await Promise.all([
        apiFetch<DashboardSummary>('/api/dashboard'),
        apiFetch<AnalyticsPayload>('/api/analytics'),
        apiFetch<WeatherSnapshot>('/api/weather'),
      ]);
      setSummary(dash);
      setAnalytics(anal);
      setWeather(wx);
      setUnreadAlerts(dash.unreadAlerts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, setUnreadAlerts]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] animate-pulse"
            />
          ))}
        </div>
        <div className="h-64 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] animate-pulse" />
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-[#141E19] p-6 text-sm text-red-600">
        {error || 'Dashboard unavailable.'}
      </div>
    );
  }

  const kpis = [
    {
      label: t('totalFarms'),
      value: summary.totalFarms,
      icon: <MapPin className="w-4 h-4 text-[#176B45]" />,
      onClick: () => onNavigate('farms'),
    },
    {
      label: t('registeredDevices'),
      value: summary.totalDevices,
      icon: <Cpu className="w-4 h-4 text-[#2E8B57]" />,
      onClick: () => onNavigate('devices'),
    },
    {
      label: t('motionEventsToday'),
      value: summary.motionEventsToday,
      icon: <Activity className="w-4 h-4 text-[#E7B84B]" />,
      onClick: () => onNavigate('monitoring'),
    },
    {
      label: t('unreadAlerts'),
      value: summary.unreadAlerts,
      icon: <Bell className="w-4 h-4 text-red-600" />,
      onClick: () => onNavigate('alerts'),
    },
    {
      label: t('avgBatteryLevel'),
      value: `${summary.avgBatteryLevel}%`,
      icon: <BatteryCharging className="w-4 h-4 text-[#176B45]" />,
      onClick: () => onNavigate('solar'),
    },
    {
      label: t('connectedDevices'),
      value: `${summary.connectedDevices}/${summary.totalDevices}`,
      icon: <Wifi className="w-4 h-4 text-[#2E8B57]" />,
      onClick: () => onNavigate('monitoring'),
    },
  ];

  const statusLabel =
    summary.overallStatus === 'alert'
      ? t('overallAlert')
      : summary.overallStatus === 'attention'
        ? t('overallAttention')
        : summary.overallStatus === 'offline'
          ? t('overallOffline')
          : t('overallProtected');

  const alertColors = ['#176B45', '#D97706', '#DC2626', '#2E8B57', '#E7B84B', '#475569'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#26332C] dark:text-white">{t('navDashboard')}</h1>
          <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5">
            Calculated live from database records · Simulated hardware telemetry
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#141E19] px-3 py-2 text-xs font-medium hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate('monitoring')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B45] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#125537]"
          >
            <Radio className="w-3.5 h-3.5" />
            Open Live Simulation
          </button>
        </div>
      </div>

      {/* 6 Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            className="text-left rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4 hover:border-[#176B45] transition-colors"
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-medium text-[#758279] dark:text-[#9AA89F]">
                {kpi.label}
              </span>
              {kpi.icon}
            </div>
            <div className="text-2xl font-bold font-mono-num text-[#26332C] dark:text-white">
              {kpi.value}
            </div>
          </button>
        ))}
      </div>

      {/* System Status + Supplementary Weather */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#176B45]" />
              <h2 className="text-base font-bold text-[#26332C] dark:text-white">
                {t('systemStatus')}
              </h2>
            </div>
            <span
              className={`text-xs font-semibold ${
                summary.overallStatus === 'alert'
                  ? 'text-red-600'
                  : summary.overallStatus === 'attention'
                    ? 'text-amber-600'
                    : 'text-[#176B45] dark:text-[#6EE7B7]'
              }`}
            >
              {statusLabel}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-sm">
            <div className="border-t border-neutral-100 dark:border-neutral-800 pt-3">
              <p className="text-xs text-[#758279] dark:text-[#9AA89F]">Latest Motion Event</p>
              <p className="font-medium mt-1">
                {summary.latestMotionEvent
                  ? `${summary.latestMotionEvent.deviceName} · ${
                      summary.latestMotionEvent.eventType === 'motion_detected'
                        ? 'Motion Detected'
                        : summary.latestMotionEvent.eventType === 'no_motion'
                          ? 'Area Clear'
                          : summary.latestMotionEvent.eventType === 'sensor_error'
                            ? 'Sensor Error'
                            : 'System Reset'
                    }`
                  : 'No motion events logged'}
              </p>
            </div>
            <div className="border-t border-neutral-100 dark:border-neutral-800 pt-3">
              <p className="text-xs text-[#758279] dark:text-[#9AA89F]">Device Connection</p>
              <p className="font-medium font-mono-num mt-1">
                {summary.connectedDevices} Online · {summary.offlineDevices ?? 0} Offline
              </p>
            </div>
            <div className="border-t border-neutral-100 dark:border-neutral-800 pt-3">
              <p className="text-xs text-[#758279] dark:text-[#9AA89F]">Simulated Solar & Battery</p>
              <p className="font-medium font-mono-num mt-1">
                {summary.avgBatteryLevel}% Avg Charge (Simulated)
              </p>
            </div>
            <div className="border-t border-neutral-100 dark:border-neutral-800 pt-3 sm:col-span-2 md:col-span-3">
              <p className="text-xs text-[#758279] dark:text-[#9AA89F]">Last Activity Timestamp</p>
              <p className="font-mono-num text-xs mt-1">
                {summary.lastActivityAt
                  ? new Date(summary.lastActivityAt).toLocaleString()
                  : 'No recorded activity'}
              </p>
            </div>
          </div>
        </div>

        {(settings?.showWeatherWidget ?? true) && weather && (
          <div className="lg:col-span-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <CloudSun className="w-5 h-5 text-[#E7B84B]" />
                <h2 className="text-sm font-bold text-[#26332C] dark:text-white">
                  Field Weather Context
                </h2>
              </div>
              <span className="text-[11px] text-[#758279] dark:text-[#9AA89F]">
                Supplementary API
              </span>
            </div>
            <p className="text-xs text-[#758279] dark:text-[#9AA89F]">{weather.locationName}</p>
            <div className="mt-3 flex items-baseline gap-3">
              <span className="text-3xl font-bold font-mono-num text-[#26332C] dark:text-white">
                {weather.temperatureC}°C
              </span>
              <span className="text-xs text-[#176B45] dark:text-[#6EE7B7] font-medium">
                {weather.condition}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800 text-xs">
              <div>
                <p className="text-[#758279] dark:text-[#9AA89F]">Humidity</p>
                <p className="font-mono-num font-semibold">{weather.humidityPercent}%</p>
              </div>
              <div>
                <p className="text-[#758279] dark:text-[#9AA89F]">Wind</p>
                <p className="font-mono-num font-semibold">{weather.windSpeedKmh} km/h</p>
              </div>
              <div>
                <p className="text-[#758279] dark:text-[#9AA89F]">Irradiance</p>
                <p className="font-mono-num font-semibold">{weather.solarRadiationWm2} W/m²</p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Analytics Charts Grid */}
      {(settings?.showAnalyticsWidget ?? true) && analytics && (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
          <BarChartCard
            title="Daily Motion Activity (7 Days)"
            subtitle="Simulated PIR trigger counts by day"
            data={analytics.dailyMotion.map((d) => ({ label: d.label, value: d.count }))}
            color="#176B45"
          />
          <BarChartCard
            title="Weekly Motion Activity"
            subtitle="4-week simulated detection distribution"
            data={analytics.weeklyMotion.map((d) => ({ label: d.label, value: d.count }))}
            color="#2E8B57"
          />
          <BarChartCard
            title="Monthly Motion Activity"
            subtitle="Monthly simulated motion trends"
            data={analytics.monthlyMotion.map((d) => ({ label: d.label, value: d.count }))}
            color="#E7B84B"
          />
          <LineChartCard
            title="Battery Percentage History (Simulated)"
            subtitle="Average state-of-charge progression"
            points={analytics.batteryHistory.map((b) => ({
              label: b.label,
              value: b.batteryPercentage,
            }))}
            unit="%"
            strokeColor="#176B45"
            maxY={100}
          />
          <LineChartCard
            title="Solar Charging Voltage History (Simulated)"
            subtitle="PV panel input trend (V)"
            points={analytics.solarHistory.map((b) => ({
              label: b.label,
              value: b.solarVoltage,
            }))}
            unit="V"
            strokeColor="#E7B84B"
            maxY={22}
          />
          <DonutChartCard
            title="Alert Distribution"
            subtitle="Recorded alert categories"
            segments={analytics.alertDistribution.map((a, idx) => ({
              label: a.alertType,
              value: a.count,
              color: alertColors[idx % alertColors.length],
            }))}
          />
        </div>
      )}

      {/* Recent Activity Table */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="text-base font-bold text-[#26332C] dark:text-white">
            {t('recentActivity')}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('monitoring')}
            className="text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] hover:underline"
          >
            View Live Monitor
          </button>
        </div>

        {summary.recentActivity.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#758279] dark:text-[#9AA89F]">
            {t('noData')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-[#758279] dark:text-[#9AA89F]">
                  <th className="py-3 px-5 font-medium">Event Description</th>
                  <th className="py-3 px-4 font-medium">Farm</th>
                  <th className="py-3 px-4 font-medium">Device</th>
                  <th className="py-3 px-4 font-medium">Date & Time</th>
                  <th className="py-3 px-5 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {summary.recentActivity.map((ev) => (
                  <tr
                    key={ev.id}
                    className="hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822] transition-colors"
                  >
                    <td className="py-3 px-5 text-[#26332C] dark:text-[#EDF2EE] max-w-md">
                      {ev.description}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#758279] dark:text-[#9AA89F] whitespace-nowrap">
                      {ev.farmName}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono-num whitespace-nowrap">
                      {ev.deviceName}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono-num text-[#758279] dark:text-[#9AA89F] whitespace-nowrap">
                      {new Date(ev.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-5 text-right text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          ev.status === 'active'
                            ? 'text-amber-600'
                            : ev.status === 'attention'
                              ? 'text-red-600'
                              : 'text-[#176B45] dark:text-[#6EE7B7]'
                        }
                      >
                        {ev.status === 'active'
                          ? 'Active Warning'
                          : ev.status === 'attention'
                            ? 'Attention'
                            : 'Cleared'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
