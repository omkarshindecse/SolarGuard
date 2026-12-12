import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  BatteryWarning,
  Lightbulb,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Siren,
  Sliders,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  ChargingStatus,
  Device,
  MotionEvent,
  PirStatus,
  SimulationAction,
} from '../shared/types';

interface MonitoringPayload {
  simulationMode: true;
  devices: (Device & { farmLocation?: string; cropType?: string })[];
  events: MotionEvent[];
  unreadAlerts: number;
}

function playSimBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    // Ignore autoplay restrictions
  }
}

export const LiveMonitoringPage: React.FC<{ adminAll?: boolean }> = ({ adminAll = false }) => {
  const { apiFetch, settings, setUnreadAlerts, notify, triggerBrowserNotification, t } = useApp();
  const [data, setData] = useState<MonitoringPayload | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState<number | null>(null);
  const [pollingActive, setPollingActive] = useState(true);
  const [acting, setActing] = useState<SimulationAction | null>(null);
  const [applyingManual, setApplyingManual] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [clearHistoryOnReset, setClearHistoryOnReset] = useState(false);
  const [loading, setLoading] = useState(true);

  const [manualPir, setManualPir] = useState<PirStatus>('ready');
  const [manualLed, setManualLed] = useState<'ON' | 'OFF'>('OFF');
  const [manualBuzzer, setManualBuzzer] = useState<'ON' | 'OFF'>('OFF');
  const [manualBattery, setManualBattery] = useState<number>(86);
  const [manualSolarV, setManualSolarV] = useState<number>(18.2);
  const [manualSolarMa, setManualSolarMa] = useState<number>(540);
  const [manualCharging, setManualCharging] = useState<ChargingStatus>('charging');
  const [manualNote, setManualNote] = useState<string>('');
  const [manualDirty, setManualDirty] = useState(false);

  const loadSnapshot = useCallback(async () => {
    try {
      const res = await apiFetch<MonitoringPayload>(
        `/api/monitoring${adminAll ? '?all=1' : ''}`
      );
      setData(res);
      setUnreadAlerts(res.unreadAlerts);
      setSelectedDeviceId((prev) => {
        if (prev && res.devices.some((d) => d.id === prev)) return prev;
        return res.devices[0]?.id ?? null;
      });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Monitoring poll failed.');
    } finally {
      setLoading(false);
    }
  }, [adminAll, apiFetch, notify, setUnreadAlerts]);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  useEffect(() => {
    if (!pollingActive) return;
    const intervalMs = Math.max(2000, (settings?.pollingIntervalSec ?? 4) * 1000);
    const id = setInterval(loadSnapshot, intervalMs);
    return () => clearInterval(id);
  }, [loadSnapshot, pollingActive, settings?.pollingIntervalSec]);

  const activeDevice =
    data?.devices.find((d) => d.id === selectedDeviceId) ?? data?.devices[0] ?? null;

  const syncManualFromDevice = useCallback((device: Device | null) => {
    if (!device) return;
    const s = device.simulationState;
    setManualPir(s?.pirStatus ?? 'ready');
    setManualLed(s?.ledStatus ?? 'OFF');
    setManualBuzzer(s?.buzzerStatus ?? 'OFF');
    setManualBattery(device.batteryPercentage ?? 86);
    setManualSolarV(s?.solarVoltage ?? 18.2);
    setManualSolarMa(s?.solarCurrentMa ?? 540);
    setManualCharging(s?.chargingStatus ?? 'charging');
    setManualDirty(false);
  }, []);

  useEffect(() => {
    syncManualFromDevice(activeDevice);
    // Reset manual form cleanly whenever target unit changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDevice?.id]);

  useEffect(() => {
    if (!manualDirty && activeDevice) {
      syncManualFromDevice(activeDevice);
    }
  }, [activeDevice, activeDevice?.simulationState?.updatedAt, manualDirty, syncManualFromDevice]);

  const runSimulation = async (action: SimulationAction, clearHistory = false) => {
    if (!activeDevice) return;
    setActing(action);
    try {
      const res = await apiFetch<{
        ok: boolean;
        alertGenerated?: { alertType: string; description: string } | null;
      }>('/api/simulation/action', {
        method: 'POST',
        body: JSON.stringify({
          deviceId: activeDevice.id,
          action,
          clearHistory,
        }),
      });

      if (action === 'detect_motion' && settings?.soundAlerts) {
        playSimBeep();
      }
      if (res.alertGenerated) {
        triggerBrowserNotification(
          `SolarGuard: ${res.alertGenerated.alertType}`,
          res.alertGenerated.description
        );
      }

      notify(
        action === 'detect_motion' || action === 'low_battery' || action === 'sensor_error'
          ? 'warning'
          : 'success',
        `Simulation action "${action.replace('_', ' ')}" applied to ${activeDevice.deviceCode}.`
      );
      setManualDirty(false);
      await loadSnapshot();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Simulation failed.');
    } finally {
      setActing(null);
      setResetModalOpen(false);
    }
  };

  const applyManualOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDevice) return;
    setApplyingManual(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        alertGenerated?: { alertType: string; description: string } | null;
      }>('/api/simulation/manual', {
        method: 'POST',
        body: JSON.stringify({
          deviceId: activeDevice.id,
          pirStatus: manualPir,
          ledStatus: manualLed,
          buzzerStatus: manualBuzzer,
          batteryPercentage: Number(manualBattery),
          solarVoltage: Number(manualSolarV),
          solarCurrentMa: Number(manualSolarMa),
          chargingStatus: manualCharging,
          note: manualNote.trim() || undefined,
        }),
      });

      if ((manualBuzzer === 'ON' || manualPir === 'motion_detected') && settings?.soundAlerts) {
        playSimBeep();
      }
      if (res.alertGenerated) {
        triggerBrowserNotification(
          `SolarGuard: ${res.alertGenerated.alertType}`,
          res.alertGenerated.description
        );
      }

      notify('success', `Manual hardware & telemetry override applied to ${activeDevice.deviceCode}.`);
      setManualNote('');
      setManualDirty(false);
      await loadSnapshot();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Manual override failed.');
    } finally {
      setApplyingManual(false);
    }
  };

  if (loading) {
    return (
      <div className="h-64 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] animate-pulse" />
    );
  }

  const sim = activeDevice?.simulationState;
  const pirDisplay =
    sim?.pirStatus === 'motion_detected'
      ? 'Motion Detected'
      : sim?.pirStatus === 'no_motion'
        ? 'No Motion Detected'
        : sim?.pirStatus === 'sensor_error'
          ? 'Sensor Error'
          : sim?.pirStatus === 'offline'
            ? 'Offline'
            : 'Ready';

  return (
    <div className="space-y-6">
      {/* Header & Polling Control */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-[#26332C] dark:text-white">
              {t('navMonitoring')} & Simulation Engine
            </h1>
          </div>
          <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5">
            SIMULATION MODE · Live AJAX polling every {settings?.pollingIntervalSec ?? 4}s (Software-only, no physical Arduino connected)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPollingActive((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#141E19] px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0"
          >
            {pollingActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {pollingActive ? 'Pause Polling' : 'Resume Polling'}
          </button>
        </div>
      </div>

      {!activeDevice ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-10 text-center">
          <p className="text-sm font-semibold">No devices available for simulation</p>
          <p className="text-xs text-[#758279] mt-1">
            Register a farm and SolarGuard device first to use Live Monitoring.
          </p>
        </div>
      ) : (
        <>
          {/* Device Selector */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="sim-device-select" className="text-xs font-semibold text-[#758279]">
                Target Unit:
              </label>
              <select
                id="sim-device-select"
                value={activeDevice.id}
                onChange={(e) => setSelectedDeviceId(Number(e.target.value))}
                className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-1.5 text-sm font-medium"
              >
                {data?.devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.deviceCode} — {d.name} ({d.farmName}) · {d.controlMode === 'manual' ? 'Manual' : 'Auto Sim'}
                  </option>
                ))}
              </select>
            </div>
            <div className="text-xs text-[#758279] dark:text-[#9AA89F] font-mono-num">
              Mode: {activeDevice.controlMode === 'manual' ? 'Manual Control' : 'Auto Simulation'} ·{' '}
              {activeDevice.solarWattage ?? 20}W PV · PIR {activeDevice.pirSensitivity ?? 'medium'} ·{' '}
              Daily Detections: {sim?.dailyDetections ?? 0}
            </div>
          </div>

          {/* 5 Live Hardware Telemetry Indicators */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {/* PIR Sensor */}
            <div
              className={`rounded-xl border p-4 ${
                sim?.pirStatus === 'motion_detected'
                  ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/30'
                  : sim?.pirStatus === 'sensor_error'
                    ? 'border-red-500 bg-red-50 dark:bg-red-950/30'
                    : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19]'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F] mb-2">
                <span>PIR Sensor Status</span>
                <Radio className="w-4 h-4 text-[#176B45]" />
              </div>
              <p className="text-base font-bold text-[#26332C] dark:text-white">{pirDisplay}</p>
              <p className="text-[11px] text-[#758279] mt-1 font-mono-num">Simulated HC-SR501</p>
            </div>

            {/* Flashing LED */}
            <div
              className={`rounded-xl border p-4 ${
                sim?.ledStatus === 'ON'
                  ? 'border-[#E7B84B] bg-[#E7B84B]/15'
                  : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19]'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F] mb-2">
                <span>LED Warning Status</span>
                <Lightbulb
                  className={`w-4 h-4 ${
                    sim?.ledStatus === 'ON' ? 'text-[#D97706]' : 'text-[#758279]'
                  }`}
                />
              </div>
              <p className="text-base font-bold font-mono-num text-[#26332C] dark:text-white">
                {sim?.ledStatus ?? 'OFF'}
              </p>
              <p className="text-[11px] text-[#758279] mt-1">
                {sim?.ledStatus === 'ON' ? 'Flashing deterrent active' : 'Standby'}
              </p>
            </div>

            {/* Buzzer */}
            <div
              className={`rounded-xl border p-4 ${
                sim?.buzzerStatus === 'ON'
                  ? 'border-red-500 bg-red-50 dark:bg-red-950/30'
                  : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19]'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F] mb-2">
                <span>Buzzer Status</span>
                <Siren
                  className={`w-4 h-4 ${
                    sim?.buzzerStatus === 'ON' ? 'text-red-600' : 'text-[#758279]'
                  }`}
                />
              </div>
              <p className="text-base font-bold font-mono-num text-[#26332C] dark:text-white">
                {sim?.buzzerStatus ?? 'OFF'}
              </p>
              <p className="text-[11px] text-[#758279] mt-1">
                {sim?.buzzerStatus === 'ON' ? 'Audio alarm sounding' : 'Silent'}
              </p>
            </div>

            {/* Device Connection */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
              <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F] mb-2">
                <span>Device Link</span>
                {activeDevice.status === 'offline' ? (
                  <WifiOff className="w-4 h-4 text-red-600" />
                ) : (
                  <Wifi className="w-4 h-4 text-[#176B45]" />
                )}
              </div>
              <p className="text-base font-bold capitalize text-[#26332C] dark:text-white">
                {activeDevice.status === 'offline' ? 'Offline' : 'Online'}
              </p>
              <p className="text-[11px] text-[#758279] mt-1 font-mono-num truncate">
                {new Date(activeDevice.lastCommunication).toLocaleTimeString()}
              </p>
            </div>

            {/* Battery */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
              <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F] mb-2">
                <span>Battery (Simulated)</span>
                <BatteryCharging className="w-4 h-4 text-[#2E8B57]" />
              </div>
              <p className="text-base font-bold font-mono-num text-[#26332C] dark:text-white">
                {activeDevice.batteryPercentage}% · {sim?.batteryVoltage ?? 12.6}V
              </p>
              <p className="text-[11px] text-[#758279] mt-1 capitalize">
                {(sim?.chargingStatus ?? 'charging').replace('_', ' ')} ({sim?.solarVoltage ?? 18.2}V PV)
              </p>
            </div>
          </div>

          {/* 8-Control Simulation Engine Panel */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-bold text-[#26332C] dark:text-white">
                  Simulation Control Panel (8 Hardware Actions)
                </h2>
                <p className="text-xs text-[#758279] dark:text-[#9AA89F]">
                  Trigger preset software simulations to test motion detection, LED/buzzer
                  warnings, battery drain, solar charging, disconnections, and alerts.
                </p>
              </div>
              <span className="text-xs font-mono-num text-[#176B45] dark:text-[#6EE7B7]">
                Last Detection:{' '}
                {sim?.lastDetectionAt
                  ? new Date(sim.lastDetectionAt).toLocaleTimeString()
                  : 'None today'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <button
                type="button"
                disabled={acting !== null}
                onClick={() => runSimulation('detect_motion')}
                className="flex items-center justify-center gap-2 rounded-lg bg-[#176B45] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#125537] disabled:opacity-50"
              >
                <Radio className="w-4 h-4" />
                {t('detectMotion')}
              </button>

              <button
                type="button"
                disabled={acting !== null}
                onClick={() => runSimulation('no_motion')}
                className="flex items-center justify-center gap-2 rounded-lg border border-neutral-300 dark:border-neutral-700 px-3.5 py-2.5 text-xs font-semibold hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822] disabled:opacity-50"
              >
                {t('noMotion')}
              </button>

              <button
                type="button"
                disabled={acting !== null}
                onClick={() => runSimulation('low_battery')}
                className="flex items-center justify-center gap-2 rounded-lg border border-amber-400/60 bg-amber-50 dark:bg-amber-950/25 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/40 disabled:opacity-50"
              >
                <BatteryWarning className="w-4 h-4" />
                {t('simLowBattery')}
              </button>

              <button
                type="button"
                disabled={acting !== null}
                onClick={() => runSimulation('solar_charging')}
                className="flex items-center justify-center gap-2 rounded-lg border border-[#2E8B57]/50 bg-[#2E8B57]/10 px-3.5 py-2.5 text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] hover:bg-[#2E8B57]/20 disabled:opacity-50"
              >
                <Sun className="w-4 h-4" />
                {t('simSolarCharging')}
              </button>

              <button
                type="button"
                disabled={acting !== null}
                onClick={() => runSimulation('disconnect')}
                className="flex items-center justify-center gap-2 rounded-lg border border-red-300 dark:border-red-900 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
              >
                <WifiOff className="w-4 h-4" />
                {t('simDisconnect')}
              </button>

              <button
                type="button"
                disabled={acting !== null}
                onClick={() => runSimulation('reconnect')}
                className="flex items-center justify-center gap-2 rounded-lg border border-neutral-300 dark:border-neutral-700 px-3.5 py-2.5 text-xs font-semibold hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822] disabled:opacity-50"
              >
                <Wifi className="w-4 h-4" />
                {t('simReconnect')}
              </button>

              <button
                type="button"
                disabled={acting !== null}
                onClick={() => runSimulation('sensor_error')}
                className="flex items-center justify-center gap-2 rounded-lg border border-red-300 dark:border-red-900 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
              >
                <AlertTriangle className="w-4 h-4" />
                {t('simSensorError')}
              </button>

              <button
                type="button"
                disabled={acting !== null}
                onClick={() => setResetModalOpen(true)}
                className="flex items-center justify-center gap-2 rounded-lg border border-neutral-300 dark:border-neutral-700 px-3.5 py-2.5 text-xs font-semibold hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822] disabled:opacity-50"
              >
                <RotateCcw className="w-4 h-4" />
                {t('simReset')}
              </button>
            </div>
          </div>

          {/* Manual Hardware Override & Custom Telemetry Panel */}
          <form
            onSubmit={applyManualOverride}
            className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#176B45]" />
                <div>
                  <h2 className="text-base font-bold text-[#26332C] dark:text-white">
                    Manual Hardware Override & Custom Telemetry
                  </h2>
                  <p className="text-xs text-[#758279] dark:text-[#9AA89F]">
                    Directly set PIR state, LED & buzzer actuators, battery %, solar PV input, and log a manual operator reading.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => syncManualFromDevice(activeDevice)}
                className="text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] hover:underline self-start sm:self-center whitespace-nowrap shrink-0"
              >
                Sync from Current State
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <label htmlFor="manual-pir-select" className="block font-medium mb-1">
                  PIR Sensor State
                </label>
                <select
                  id="manual-pir-select"
                  value={manualPir}
                  onChange={(e) => {
                    const nextPir = e.target.value as PirStatus;
                    setManualPir(nextPir);
                    if (nextPir === 'offline' || nextPir === 'sensor_error') {
                      setManualLed('OFF');
                      setManualBuzzer('OFF');
                    }
                    setManualDirty(true);
                  }}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-xs"
                >
                  <option value="ready">Ready (Standby)</option>
                  <option value="motion_detected">Motion Detected</option>
                  <option value="no_motion">No Motion (Clear)</option>
                  <option value="sensor_error">Sensor Error</option>
                  <option value="offline">Offline</option>
                </select>
              </div>

              <div>
                <span className="block font-medium mb-1">Flashing LED Actuator</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={manualPir === 'offline' || manualPir === 'sensor_error'}
                    onClick={() => {
                      setManualLed('ON');
                      setManualDirty(true);
                    }}
                    className={`rounded-lg border py-2 font-semibold disabled:opacity-45 ${
                      manualLed === 'ON'
                        ? 'border-[#D97706] bg-[#E7B84B]/20 text-[#92400E] dark:text-[#FCD34D]'
                        : 'border-neutral-300 dark:border-neutral-700'
                    }`}
                  >
                    LED ON
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManualLed('OFF');
                      setManualDirty(true);
                    }}
                    className={`rounded-lg border py-2 font-semibold ${
                      manualLed === 'OFF'
                        ? 'border-[#176B45] bg-[#176B45] text-white'
                        : 'border-neutral-300 dark:border-neutral-700'
                    }`}
                  >
                    LED OFF
                  </button>
                </div>
              </div>

              <div>
                <span className="block font-medium mb-1">Piezo Buzzer Actuator</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={manualPir === 'offline' || manualPir === 'sensor_error'}
                    onClick={() => {
                      setManualBuzzer('ON');
                      setManualDirty(true);
                    }}
                    className={`rounded-lg border py-2 font-semibold disabled:opacity-45 ${
                      manualBuzzer === 'ON'
                        ? 'border-red-600 bg-red-50 dark:bg-red-950/35 text-red-700 dark:text-red-300'
                        : 'border-neutral-300 dark:border-neutral-700'
                    }`}
                  >
                    Buzzer ON
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManualBuzzer('OFF');
                      setManualDirty(true);
                    }}
                    className={`rounded-lg border py-2 font-semibold ${
                      manualBuzzer === 'OFF'
                        ? 'border-[#176B45] bg-[#176B45] text-white'
                        : 'border-neutral-300 dark:border-neutral-700'
                    }`}
                  >
                    Buzzer OFF
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="manual-charging-select" className="block font-medium mb-1">
                  Charge Controller State
                </label>
                <select
                  id="manual-charging-select"
                  value={manualCharging}
                  onChange={(e) => {
                    setManualCharging(e.target.value as ChargingStatus);
                    setManualDirty(true);
                  }}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-xs"
                >
                  <option value="charging">Charging (Solar Active)</option>
                  <option value="not_charging">Not Charging (Night / Shade)</option>
                  <option value="low_battery">Low Battery Cut-Off</option>
                </select>
              </div>
            </div>

            {(manualPir === 'offline' || manualPir === 'sensor_error') && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                Warning actuators (LED &amp; Buzzer) stay OFF while PIR sensor state is Offline or Sensor Error. Switch PIR Sensor State to Ready or Motion Detected to engage outputs.
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs items-end">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="manual-battery-input" className="font-medium">
                    Battery Level (%)
                  </label>
                  <span className="font-mono-num font-semibold text-[#176B45] dark:text-[#6EE7B7]">
                    {manualBattery}%
                  </span>
                </div>
                <input
                  id="manual-battery-input"
                  type="range"
                  min={0}
                  max={100}
                  value={manualBattery}
                  onChange={(e) => {
                    setManualBattery(Number(e.target.value));
                    setManualDirty(true);
                  }}
                  className="w-full accent-[#176B45]"
                />
              </div>

              <div>
                <label htmlFor="manual-solar-v" className="block font-medium mb-1">
                  Solar Panel Voltage (V)
                </label>
                <input
                  id="manual-solar-v"
                  type="number"
                  min={0}
                  max={25}
                  step={0.1}
                  value={manualSolarV}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setManualSolarV(v);
                    setManualSolarMa(Math.round(v >= 14 ? Math.min(900, (v - 10) * 68) : v * 12));
                    setManualDirty(true);
                  }}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num text-xs"
                />
              </div>

              <div>
                <label htmlFor="manual-solar-ma" className="block font-medium mb-1">
                  Solar Current (mA)
                </label>
                <input
                  id="manual-solar-ma"
                  type="number"
                  min={0}
                  max={1500}
                  step={1}
                  value={manualSolarMa}
                  onChange={(e) => {
                    setManualSolarMa(Number(e.target.value));
                    setManualDirty(true);
                  }}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num text-xs"
                />
              </div>

              <div>
                <label htmlFor="manual-note-input" className="block font-medium mb-1">
                  Operator Note (Optional)
                </label>
                <input
                  id="manual-note-input"
                  type="text"
                  placeholder="e.g. Manual siren test at East Gate"
                  value={manualNote}
                  onChange={(e) => {
                    setManualNote(e.target.value);
                    setManualDirty(true);
                  }}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="submit"
                disabled={applyingManual}
                className="inline-flex items-center gap-2 rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#125537] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Sliders className="w-3.5 h-3.5" />
                {applyingManual ? 'Applying Override...' : 'Apply Manual Override'}
              </button>
            </div>
          </form>

          {/* Live Monitoring Activity Timeline */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <h2 className="text-base font-bold">Live Monitoring Timeline (Simulated Events)</h2>
              <span className="text-xs font-mono-num text-[#758279]">
                Showing latest {data?.events.length ?? 0} records
              </span>
            </div>
            {data?.events.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#758279]">
                No simulated events recorded yet. Click "Detect Motion" above to trigger an event.
              </div>
            ) : (
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {data?.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[#26332C] dark:text-white">
                          {ev.deviceName}
                        </span>
                        <span className="text-[#758279]">·</span>
                        <span className="text-[#758279]">{ev.farmName}</span>
                        <span className="text-[#758279]">·</span>
                        <span className="font-mono-num text-[#176B45] dark:text-[#6EE7B7]">
                          LED: {ev.ledTriggered ? 'ON' : 'OFF'} / Buzzer:{' '}
                          {ev.buzzerTriggered ? 'ON' : 'OFF'}
                        </span>
                      </div>
                      <p className="text-[#758279] dark:text-[#9AA89F]">{ev.description}</p>
                    </div>
                    <span className="font-mono-num text-[#758279] shrink-0">
                      {new Date(ev.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Reset Confirmation Modal */}
      {resetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-sim-title"
            className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6 shadow-xl"
          >
            <h2 id="reset-sim-title" className="text-lg font-bold">
              Confirm Simulation Reset
            </h2>
            <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-2 leading-relaxed">
              This will restore <strong>{activeDevice?.name}</strong> to calibrated demo defaults
              (86% battery, 18.2V solar input, PIR ready, LED OFF, Buzzer OFF).
            </p>
            <label className="mt-4 flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={clearHistoryOnReset}
                onChange={(e) => setClearHistoryOnReset(e.target.checked)}
                className="rounded border-neutral-300 text-[#176B45] focus:ring-[#176B45]"
              />
              <span>Also clear simulated motion events & alerts for this device</span>
            </label>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="rounded-lg border border-neutral-300 dark:border-neutral-700 px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => runSimulation('reset', clearHistoryOnReset)}
                className="rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#125537]"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
