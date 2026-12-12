import React, { useCallback, useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Download, FileText, Printer } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AnalyticsPayload, Device, Farm } from '../shared/types';
import { BarChartCard, DonutChartCard, LineChartCard } from './Charts';

export const AnalyticsReportsPage: React.FC<{ mode: 'analytics' | 'reports'; adminAll?: boolean }> = ({
  mode,
  adminAll = false,
}) => {
  const { apiFetch, downloadFile, notify, user, t } = useApp();
  const [farms, setFarms] = useState<Farm[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState({
    farmId: '',
    deviceId: '',
    eventType: 'all',
    from: '',
    to: '',
  });

  const loadMetadata = useCallback(async () => {
    try {
      const qs = adminAll ? '?all=1' : '';
      const [fRes, dRes] = await Promise.all([
        apiFetch<{ farms: Farm[] }>(`/api/farms${qs}`),
        apiFetch<{ devices: Device[] }>(`/api/devices${qs}`),
      ]);
      setFarms(fRes.farms);
      setDevices(dRes.devices);
    } catch {
      // Handled by main load
    }
  }, [adminAll, apiFetch]);

  const loadAnalytics = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (adminAll) qs.set('all', '1');
      if (filters.farmId) qs.set('farmId', filters.farmId);
      if (filters.deviceId) qs.set('deviceId', filters.deviceId);
      if (filters.eventType !== 'all') qs.set('eventType', filters.eventType);
      if (filters.from) qs.set('from', filters.from);
      if (filters.to) qs.set('to', filters.to);

      const res = await apiFetch<AnalyticsPayload>(`/api/analytics?${qs.toString()}`);
      setData(res);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [adminAll, apiFetch, filters, notify]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const handleExportCsv = async () => {
    const qs = new URLSearchParams();
    if (adminAll) qs.set('all', '1');
    if (filters.farmId) qs.set('farmId', filters.farmId);
    if (filters.deviceId) qs.set('deviceId', filters.deviceId);
    if (filters.eventType !== 'all') qs.set('eventType', filters.eventType);
    if (filters.from) qs.set('from', filters.from);
    if (filters.to) qs.set('to', filters.to);
    try {
      await downloadFile(`/api/analytics/export.csv?${qs.toString()}`, 'solarguard-analytics-report.csv');
      notify('success', 'CSV report downloaded.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to download CSV report.');
    }
  };

  const handleDownloadPdf = () => {
    if (!data) return;
    const doc = new jsPDF();
    const selectedFarm = farms.find((f) => String(f.id) === filters.farmId);
    const periodLabel =
      filters.from || filters.to
        ? `${filters.from || 'Start'} to ${filters.to || 'Present'}`
        : 'All Recorded Simulation History';

    // Header band
    doc.setFillColor(23, 107, 69);
    doc.rect(0, 0, 210, 28, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(18);
    doc.text('SolarGuard', 14, 13);
    doc.setFontSize(10);
    doc.text('Smart Solar-Powered Crop Protection System — Official Simulation Report', 14, 21);

    doc.setTextColor(38, 51, 44);
    doc.setFontSize(11);
    let y = 38;
    doc.text(`Prepared For: ${user?.fullName ?? 'Farmer'} (${user?.email ?? ''})`, 14, y);
    y += 6;
    doc.text(`Farm Scope: ${selectedFarm ? `${selectedFarm.name} (${selectedFarm.location})` : 'All Registered Farms'}`, 14, y);
    y += 6;
    doc.text(`Reporting Period: ${periodLabel}`, 14, y);
    y += 6;
    doc.text(`Generated Date: ${new Date().toLocaleString()}`, 14, y);
    y += 10;

    // Summary Section
    doc.setFontSize(13);
    doc.setTextColor(23, 107, 69);
    doc.text('1. Motion & Alert Summary (Simulation Mode)', 14, y);
    y += 7;
    doc.setFontSize(10);
    doc.setTextColor(38, 51, 44);
    doc.text(`Total Motion Detection Events: ${data.summary.totalMotionEvents}`, 16, y);
    y += 6;
    doc.text(
      `Total Alerts Recorded: ${data.summary.totalAlerts} (Resolved: ${data.summary.resolvedAlerts})`,
      16,
      y
    );
    y += 6;
    doc.text(
      `Average Simulated Battery Level: ${data.summary.averageBattery}% | Calculated Uptime: ${data.summary.averageUptimePercent}%`,
      16,
      y
    );
    y += 11;

    // Farm-wise activity
    doc.setFontSize(13);
    doc.setTextColor(23, 107, 69);
    doc.text('2. Farm Activity Breakdown', 14, y);
    y += 7;
    doc.setFontSize(10);
    doc.setTextColor(38, 51, 44);
    data.farmActivity.forEach((f) => {
      doc.text(
        `- ${f.farmName}: ${f.motionCount} motion detections, ${f.alertCount} alerts`,
        16,
        y
      );
      y += 6;
    });
    y += 5;

    // Device & Battery Summary
    doc.setFontSize(13);
    doc.setTextColor(23, 107, 69);
    doc.text('3. Device & Simulated Battery Summary', 14, y);
    y += 7;
    doc.setFontSize(10);
    doc.setTextColor(38, 51, 44);
    data.deviceActivity.forEach((d) => {
      if (y > 270) {
        doc.addPage();
        y = 20;
      }
      doc.text(
        `- ${d.deviceCode} (${d.deviceName}): ${d.motionCount} events | Uptime ${d.uptimePercent}% | Battery ${d.batteryPercentage}%`,
        16,
        y
      );
      y += 6;
    });

    doc.setFontSize(8);
    doc.setTextColor(117, 130, 121);
    doc.text(
      'Note: Telemetry in this software edition reflects the SolarGuard Simulation Engine.',
      14,
      286
    );

    doc.save('solarguard-crop-protection-report.pdf');
    notify('success', 'PDF report downloaded.');
  };

  const alertColors = ['#176B45', '#D97706', '#DC2626', '#2E8B57', '#E7B84B'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#26332C] dark:text-white">
            {mode === 'reports' ? t('navReports') : t('navAnalytics')}
          </h1>
          <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5">
            Database-backed motion analytics, simulated battery logs, and exportable farm reports.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#141E19] px-3.5 py-2 text-xs font-semibold hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
          >
            <Download className="w-3.5 h-3.5" />
            {t('exportCsv')}
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B45] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#125537]"
          >
            <FileText className="w-3.5 h-3.5" />
            {t('downloadPdf')}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#141E19] px-3.5 py-2 text-xs font-semibold hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
          >
            <Printer className="w-3.5 h-3.5" />
            {t('printReport')}
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="no-print rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label htmlFor="flt-farm" className="block text-[11px] font-medium text-[#758279] mb-1">
            Farm
          </label>
          <select
            id="flt-farm"
            value={filters.farmId}
            onChange={(e) => setFilters((p) => ({ ...p, farmId: e.target.value }))}
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-2.5 py-1.5 text-xs"
          >
            <option value="">All Farms</option>
            {farms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="flt-dev" className="block text-[11px] font-medium text-[#758279] mb-1">
            Device
          </label>
          <select
            id="flt-dev"
            value={filters.deviceId}
            onChange={(e) => setFilters((p) => ({ ...p, deviceId: e.target.value }))}
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-2.5 py-1.5 text-xs"
          >
            <option value="">All Devices</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.deviceCode} — {d.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="flt-type" className="block text-[11px] font-medium text-[#758279] mb-1">
            Event Type
          </label>
          <select
            id="flt-type"
            value={filters.eventType}
            onChange={(e) => setFilters((p) => ({ ...p, eventType: e.target.value }))}
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Event Types</option>
            <option value="motion_detected">Motion Detected</option>
            <option value="no_motion">No Motion</option>
            <option value="sensor_error">Sensor Error</option>
            <option value="system_reset">System Reset</option>
          </select>
        </div>
        <div>
          <label htmlFor="flt-from" className="block text-[11px] font-medium text-[#758279] mb-1">
            From Date
          </label>
          <input
            id="flt-from"
            type="date"
            value={filters.from}
            onChange={(e) => setFilters((p) => ({ ...p, from: e.target.value }))}
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-2.5 py-1.5 text-xs font-mono-num"
          />
        </div>
        <div>
          <label htmlFor="flt-to" className="block text-[11px] font-medium text-[#758279] mb-1">
            To Date
          </label>
          <input
            id="flt-to"
            type="date"
            value={filters.to}
            onChange={(e) => setFilters((p) => ({ ...p, to: e.target.value }))}
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-2.5 py-1.5 text-xs font-mono-num"
          />
        </div>
      </div>

      {loading || !data ? (
        <div className="h-64 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] animate-pulse" />
      ) : (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
              <p className="text-xs text-[#758279]">Motion Events</p>
              <p className="text-xl font-bold font-mono-num mt-1">
                {data.summary.totalMotionEvents}
              </p>
            </div>
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
              <p className="text-xs text-[#758279]">Total Alerts</p>
              <p className="text-xl font-bold font-mono-num mt-1">{data.summary.totalAlerts}</p>
            </div>
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
              <p className="text-xs text-[#758279]">Resolved Alerts</p>
              <p className="text-xl font-bold font-mono-num mt-1">{data.summary.resolvedAlerts}</p>
            </div>
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
              <p className="text-xs text-[#758279]">Avg Battery (Sim)</p>
              <p className="text-xl font-bold font-mono-num mt-1">{data.summary.averageBattery}%</p>
            </div>
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
              <p className="text-xs text-[#758279]">Simulated Uptime</p>
              <p className="text-xl font-bold font-mono-num mt-1">
                {data.summary.averageUptimePercent}%
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
            <BarChartCard
              title="Daily Motion Events"
              data={data.dailyMotion.map((d) => ({ label: d.label, value: d.count }))}
              color="#176B45"
            />
            <BarChartCard
              title="Farm-wise Activity"
              data={data.farmActivity.map((f) => ({ label: f.farmName, value: f.motionCount }))}
              color="#2E8B57"
            />
            <DonutChartCard
              title="Alert Statistics"
              segments={data.alertDistribution.map((a, idx) => ({
                label: a.alertType,
                value: a.count,
                color: alertColors[idx % alertColors.length],
              }))}
            />
            <LineChartCard
              title="Battery History (Simulated)"
              points={data.batteryHistory.map((b) => ({
                label: b.label,
                value: b.batteryPercentage,
              }))}
              unit="%"
              strokeColor="#176B45"
              maxY={100}
            />
            <LineChartCard
              title="Solar Charging Voltage (Simulated)"
              points={data.solarHistory.map((b) => ({
                label: b.label,
                value: b.solarVoltage,
              }))}
              unit="V"
              strokeColor="#E7B84B"
              maxY={22}
            />
            <BarChartCard
              title="Monthly Motion Trend"
              data={data.monthlyMotion.map((m) => ({ label: m.label, value: m.count }))}
              color="#176B45"
            />
          </div>

          {/* Device Activity & Uptime Table */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
              <h2 className="text-sm font-bold">Device-wise Activity & Simulated Uptime</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[#758279]">
                    <th className="py-3 px-4 font-medium">Device ID</th>
                    <th className="py-3 px-4 font-medium">Device Name</th>
                    <th className="py-3 px-4 font-medium text-right">Motion Detections</th>
                    <th className="py-3 px-4 font-medium text-right">Simulated Battery</th>
                    <th className="py-3 px-4 font-medium text-right">Calculated Uptime</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono-num">
                  {data.deviceActivity.map((d) => (
                    <tr key={d.deviceId}>
                      <td className="py-3 px-4 font-semibold">{d.deviceCode}</td>
                      <td className="py-3 px-4 font-sans font-medium">{d.deviceName}</td>
                      <td className="py-3 px-4 text-right">{d.motionCount}</td>
                      <td className="py-3 px-4 text-right">{d.batteryPercentage}%</td>
                      <td className="py-3 px-4 text-right text-[#176B45] dark:text-[#6EE7B7]">
                        {d.uptimePercent}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
