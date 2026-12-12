import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  CloudMoon,
  RefreshCw,
  Sliders,
  Sun,
  Sunrise,
  Wrench,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { calculateSolarEnergyMetrics } from '../shared/simulationRules';
import type { BatteryLog, ChargingStatus } from '../shared/types';
import { LineChartCard, RadialGauge } from './Charts';

interface BatteryDeviceSummary {
  id: number;
  deviceCode: string;
  name: string;
  farmName: string;
  status: string;
  batteryPercentage: number;
  batteryVoltage: number;
  solarVoltage: number;
  solarCurrentMa: number;
  chargingStatus: ChargingStatus;
  lastCommunication: string;
  installationDate: string;
  updatedAt: string;
  isSimulated: true;
}

interface BatteryPayload {
  simulationMode: true;
  devices: BatteryDeviceSummary[];
  logs: BatteryLog[];
}

export const SolarMonitoringPage: React.FC<{ adminAll?: boolean }> = ({ adminAll = false }) => {
  const { apiFetch, notify, t } = useApp();
  const [data, setData] = useState<BatteryPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedDeviceId, setSelectedDeviceId] = useState<number | null>(null);
  const [batteryPct, setBatteryPct] = useState<number>(86);
  const [solarVoltage, setSolarVoltage] = useState<number>(18.4);
  const [solarCurrentMa, setSolarCurrentMa] = useState<number>(570);
  const [chargingStatus, setChargingStatus] = useState<ChargingStatus>('charging');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadBattery = useCallback(async () => {
    try {
      const res = await apiFetch<BatteryPayload>(`/api/battery${adminAll ? '?all=1' : ''}`);
      setData(res);
      setSelectedDeviceId((prev) => {
        if (prev && res.devices.some((d) => d.id === prev)) return prev;
        return res.devices[0]?.id ?? null;
      });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load solar monitoring.');
    } finally {
      setLoading(false);
    }
  }, [adminAll, apiFetch, notify]);

  useEffect(() => {
    loadBattery();
  }, [loadBattery]);

  const activeDevice =
    data?.devices.find((d) => d.id === selectedDeviceId) ?? data?.devices[0] ?? null;

  useEffect(() => {
    if (!activeDevice) return;
    setBatteryPct(activeDevice.batteryPercentage);
    setSolarVoltage(activeDevice.solarVoltage);
    setSolarCurrentMa(activeDevice.solarCurrentMa);
    setChargingStatus(activeDevice.chargingStatus);
    // Sync form only when switching selected device
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDevice?.id]);

  const applySunlightPreset = (preset: 'night' | 'morning' | 'peak') => {
    if (preset === 'night') {
      setSolarVoltage(0.4);
      setSolarCurrentMa(0);
      setChargingStatus(batteryPct <= 20 ? 'low_battery' : 'not_charging');
    } else if (preset === 'morning') {
      setSolarVoltage(15.8);
      setSolarCurrentMa(390);
      setChargingStatus('charging');
    } else {
      setSolarVoltage(19.2);
      setSolarCurrentMa(720);
      setChargingStatus('charging');
      setBatteryPct((b) => Math.min(100, Math.max(b, 88)));
    }
  };

  const handleLogSolarReading = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDevice) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/battery/manual', {
        method: 'POST',
        body: JSON.stringify({
          deviceId: activeDevice.id,
          batteryPercentage: Number(batteryPct),
          solarVoltage: Number(solarVoltage),
          solarCurrentMa: Number(solarCurrentMa),
          chargingStatus,
          note: note.trim() || undefined,
        }),
      });
      notify('success', `Solar reading logged for ${activeDevice.deviceCode}.`);
      setNote('');
      await loadBattery();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to log solar telemetry.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="h-64 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] animate-pulse" />
    );
  }

  const devices = data?.devices ?? [];
  const logs = data?.logs ?? [];
  const lowBatteryUnits = devices.filter((d) => d.batteryPercentage <= 25);

  const enriched = devices.map((d) => ({
    device: d,
    metrics: calculateSolarEnergyMetrics(d.solarVoltage, d.solarCurrentMa, d.batteryPercentage),
  }));

  const totalSolarWatts = Number(
    enriched.reduce((sum, item) => sum + item.metrics.solarPowerWatts, 0).toFixed(2)
  );
  const totalDailyYieldWh = Number(
    enriched.reduce((sum, item) => sum + item.metrics.estimatedDailyYieldWh, 0).toFixed(1)
  );
  const avgAutonomyHours =
    enriched.length > 0
      ? Number(
          (
            enriched.reduce((sum, item) => sum + item.metrics.batteryAutonomyHours, 0) /
            enriched.length
          ).toFixed(1)
        )
      : 0;
  const nominalCount = enriched.filter((i) => i.metrics.controllerHealth === 'Nominal').length;

  const chartLogs = [...logs].reverse().slice(-14);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#26332C] dark:text-white">{t('navSolar')}</h1>
          <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5">
            Simulated PV voltage, charge controller health, battery autonomy, and manual sunlight telemetry logging.
          </p>
        </div>
        <button
          type="button"
          onClick={loadBattery}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#141E19] px-3 py-2 text-xs font-medium self-start whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Telemetry
        </button>
      </div>

      {/* Fleet Solar Yield & Autonomy KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
          <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F]">
            <span>Fleet Solar Output (Sim)</span>
            <Zap className="w-4 h-4 text-[#E7B84B]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono-num text-[#26332C] dark:text-white">
            {totalSolarWatts} W
          </p>
          <p className="text-[11px] text-[#758279] mt-1">Instantaneous PV generation</p>
        </div>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
          <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F]">
            <span>Est. Daily Solar Yield</span>
            <Sun className="w-4 h-4 text-[#176B45]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono-num text-[#26332C] dark:text-white">
            {totalDailyYieldWh} Wh
          </p>
          <p className="text-[11px] text-[#758279] mt-1">5.2 peak sun hrs equivalent</p>
        </div>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
          <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F]">
            <span>Avg Battery Autonomy</span>
            <BatteryCharging className="w-4 h-4 text-[#2E8B57]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono-num text-[#26332C] dark:text-white">
            {avgAutonomyHours} hrs
          </p>
          <p className="text-[11px] text-[#758279] mt-1">12V 7.2Ah standby runtime</p>
        </div>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
          <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F]">
            <span>Charge Controllers Nominal</span>
            <Wrench className="w-4 h-4 text-[#176B45]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono-num text-[#26332C] dark:text-white">
            {nominalCount} / {devices.length}
          </p>
          <p className="text-[11px] text-[#758279] mt-1">PWM / MPPT status check</p>
        </div>
      </div>

      {lowBatteryUnits.length > 0 && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <p className="font-bold text-amber-900 dark:text-amber-200">
              Low Simulated Battery Warning ({lowBatteryUnits.length} unit
              {lowBatteryUnits.length > 1 ? 's' : ''})
            </p>
            <p className="text-amber-800 dark:text-amber-300">
              {lowBatteryUnits.map((u) => `${u.name} (${u.batteryPercentage}%)`).join(', ')} — Check
              solar panel shading or log a Peak Noon recharge test below.
            </p>
          </div>
        </div>
      )}

      {devices.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-10 text-center">
          <Sun className="w-8 h-8 text-[#E7B84B] mx-auto mb-2" />
          <p className="text-sm font-semibold">No solar devices registered yet</p>
          <p className="text-xs text-[#758279] mt-1">
            Add a farm and register a manual or auto-simulated SolarGuard device in Devices to monitor solar PV input and battery logs.
          </p>
        </div>
      ) : (
        <>
          {/* Radial Battery Gauges per Device */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {enriched.map(({ device: d, metrics }) => (
          <div
            key={d.id}
            className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5 flex flex-col items-center text-center"
          >
            <p className="text-[11px] font-mono-num text-[#758279] mb-3">
              {d.deviceCode} · {d.farmName}
            </p>
            <RadialGauge
              percentage={d.batteryPercentage}
              label={d.name}
              sublabel={`${d.batteryVoltage}V Bat · ${d.solarVoltage}V PV`}
            />
            <div className="w-full mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-800 grid grid-cols-2 gap-2 text-xs">
              <div>
                <p className="text-[#758279]">PV Power</p>
                <p className="font-mono-num font-semibold mt-0.5">
                  {metrics.solarPowerWatts}W ({d.solarCurrentMa}mA)
                </p>
              </div>
              <div>
                <p className="text-[#758279]">Est. Autonomy</p>
                <p className="font-mono-num font-semibold mt-0.5">{metrics.batteryAutonomyHours} hrs</p>
              </div>
            </div>
            <p className="mt-2 text-[11px] font-medium text-[#176B45] dark:text-[#6EE7B7]">
              Controller: {metrics.controllerHealth}
            </p>
            <p className="mt-1 text-[11px] font-mono-num text-[#758279]">
              Updated {new Date(d.updatedAt).toLocaleTimeString()}
            </p>
          </div>
        ))}
      </div>

      {/* Manual Solar Telemetry & Sunlight Simulator */}
      {activeDevice && (
        <form
          onSubmit={handleLogSolarReading}
          className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5 space-y-4"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#176B45]" />
              <div>
                <h2 className="text-base font-bold text-[#26332C] dark:text-white">
                  Manual Solar Reading & Sunlight Profile Simulator
                </h2>
                <p className="text-xs text-[#758279] dark:text-[#9AA89F]">
                  Test irradiance presets or manually record solar panel voltage, current, and battery level.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => applySunlightPreset('night')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-1.5 text-xs font-medium hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
              >
                <CloudMoon className="w-3.5 h-3.5" />
                Night / Cloudy (0.4V)
              </button>
              <button
                type="button"
                onClick={() => applySunlightPreset('morning')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300"
              >
                <Sunrise className="w-3.5 h-3.5" />
                Morning Sun (15.8V)
              </button>
              <button
                type="button"
                onClick={() => applySunlightPreset('peak')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#176B45]/40 bg-[#176B45]/10 px-3 py-1.5 text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7]"
              >
                <Sun className="w-3.5 h-3.5" />
                Peak Noon Sun (19.2V)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs items-end">
            <div className="lg:col-span-2">
              <label htmlFor="solar-log-device" className="block font-medium mb-1">
                Target Device
              </label>
              <select
                id="solar-log-device"
                value={activeDevice.id}
                onChange={(e) => setSelectedDeviceId(Number(e.target.value))}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-xs"
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.deviceCode} — {d.name} ({d.farmName})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="solar-log-battery" className="block font-medium mb-1">
                Battery (%)
              </label>
              <input
                id="solar-log-battery"
                type="number"
                min={0}
                max={100}
                value={batteryPct}
                onChange={(e) => setBatteryPct(Number(e.target.value))}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num text-xs"
              />
            </div>

            <div>
              <label htmlFor="solar-log-voltage" className="block font-medium mb-1">
                Solar Voltage (V)
              </label>
              <input
                id="solar-log-voltage"
                type="number"
                min={0}
                max={25}
                step={0.1}
                value={solarVoltage}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setSolarVoltage(v);
                  setSolarCurrentMa(Math.round(v >= 14 ? Math.min(900, (v - 10) * 68) : v * 12));
                }}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num text-xs"
              />
            </div>

            <div>
              <label htmlFor="solar-log-current" className="block font-medium mb-1">
                Solar Current (mA)
              </label>
              <input
                id="solar-log-current"
                type="number"
                min={0}
                max={1500}
                step={1}
                value={solarCurrentMa}
                onChange={(e) => setSolarCurrentMa(Number(e.target.value))}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num text-xs"
              />
            </div>

            <div>
              <label htmlFor="solar-log-status" className="block font-medium mb-1">
                Charging Status
              </label>
              <select
                id="solar-log-status"
                value={chargingStatus}
                onChange={(e) => setChargingStatus(e.target.value as ChargingStatus)}
                className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-xs"
              >
                <option value="charging">Charging</option>
                <option value="not_charging">Not Charging</option>
                <option value="low_battery">Low Battery</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <input
              type="text"
              aria-label="Manual solar log note"
              placeholder="Optional observation note (e.g. Dust cleaned off 20W panel)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="flex-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#125537] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Sun className="w-3.5 h-3.5" />
              {submitting ? 'Logging...' : 'Log Solar Reading'}
            </button>
          </div>
        </form>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <LineChartCard
          title="Simulated Battery Charge History (%)"
          subtitle="State-of-charge progression across recorded simulation events"
          points={chartLogs.map((l) => ({
            label: new Date(l.recordedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
            value: l.batteryPercentage,
          }))}
          unit="%"
          strokeColor="#176B45"
          maxY={100}
        />
        <LineChartCard
          title="Simulated Solar Panel Output (V)"
          subtitle="PV array terminal voltage across simulation cycles"
          points={chartLogs.map((l) => ({
            label: new Date(l.recordedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
            value: l.solarVoltage,
          }))}
          unit="V"
          strokeColor="#E7B84B"
          maxY={22}
        />
      </div>

      {/* Maintenance Reminders & Battery History Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#176B45]" />
            <h2 className="text-sm font-bold">Solar Maintenance Reminders</h2>
          </div>
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
            {devices.map((d) => (
              <div key={d.id} className="py-2.5">
                <p className="font-semibold">{d.name}</p>
                <p className="text-[#758279] mt-0.5">
                  {d.batteryPercentage <= 25
                    ? 'Inspect solar panel dust/shading and verify 12V battery terminals.'
                    : 'Panel tilt and charge controller operating within nominal simulated bounds.'}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Sun className="w-4 h-4 text-[#E7B84B]" />
              Simulated Battery & Solar Log History
            </h2>
            <BatteryCharging className="w-4 h-4 text-[#176B45]" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[#758279]">
                  <th className="py-2.5 px-4 font-medium">Device</th>
                  <th className="py-2.5 px-4 font-medium">Farm</th>
                  <th className="py-2.5 px-4 font-medium text-right">Battery %</th>
                  <th className="py-2.5 px-4 font-medium text-right">Bat V</th>
                  <th className="py-2.5 px-4 font-medium text-right">Solar V</th>
                  <th className="py-2.5 px-4 font-medium">State (Sim)</th>
                  <th className="py-2.5 px-4 font-medium">Recorded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono-num">
                {logs.slice(0, 12).map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 px-4 font-sans font-medium">{l.deviceName}</td>
                    <td className="py-2.5 px-4 font-sans text-[#758279]">{l.farmName}</td>
                    <td className="py-2.5 px-4 text-right">{l.batteryPercentage}%</td>
                    <td className="py-2.5 px-4 text-right">{l.batteryVoltage}V</td>
                    <td className="py-2.5 px-4 text-right">{l.solarVoltage}V</td>
                    <td className="py-2.5 px-4 font-sans capitalize">
                      {l.chargingStatus.replace('_', ' ')}
                    </td>
                    <td className="py-2.5 px-4 text-[#758279]">
                      {new Date(l.recordedAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
