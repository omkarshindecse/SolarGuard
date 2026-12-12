import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Cpu, Edit2, Eye, Lightbulb, Plus, Search, Siren, Sliders, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type {
  BatteryLog,
  Device,
  DeviceControlMode,
  DeviceStatus,
  Farm,
  MotionEvent,
  PirSensitivity,
} from '../shared/types';

interface DeviceDetailPayload {
  device: Device;
  events: MotionEvent[];
  batteryLogs: BatteryLog[];
}

const STATUS_LABELS: Record<DeviceStatus, string> = {
  online: 'Online',
  offline: 'Offline',
  low_battery: 'Low Battery',
  sensor_error: 'Sensor Error',
  maintenance_required: 'Maintenance Required',
};

export const DevicesPage: React.FC<{ adminAll?: boolean }> = ({ adminAll = false }) => {
  const { apiFetch, notify, t } = useApp();
  const [devices, setDevices] = useState<Device[]>([]);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<'all' | DeviceControlMode>('all');
  const [detail, setDetail] = useState<DeviceDetailPayload | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Device | null>(null);
  const [form, setForm] = useState({
    deviceCode: '',
    name: '',
    farmId: '',
    hardwareType: 'SolarGuard Mk-I (Arduino Uno + HC-SR501 PIR + 12V Solar)',
    controlMode: 'manual' as DeviceControlMode,
    solarWattage: '20',
    pirSensitivity: 'medium' as PirSensitivity,
    batteryPercentage: '86',
    solarVoltage: '18.2',
    installationDate: new Date().toISOString().slice(0, 10),
    status: 'online' as DeviceStatus,
    description: '',
  });
  const [saving, setSaving] = useState(false);
  const [quickFarm, setQuickFarm] = useState({
    name: 'My First Farm',
    location: 'Nashik, Maharashtra',
    cropType: 'Tomatoes',
    sizeAcres: '2.5',
  });

  const loadData = useCallback(async () => {
    try {
      const [devRes, farmRes] = await Promise.all([
        apiFetch<{ devices: Device[] }>(`/api/devices${adminAll ? '?all=1' : ''}`),
        apiFetch<{ farms: Farm[] }>(`/api/farms${adminAll ? '?all=1' : ''}`),
      ]);
      setDevices(devRes.devices);
      setFarms(farmRes.farms);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load devices.');
    } finally {
      setLoading(false);
    }
  }, [adminAll, apiFetch, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openAdd = (defaultMode: DeviceControlMode = 'manual') => {
    setEditing(null);
    const prefix = defaultMode === 'manual' ? 'SG-MAN' : 'SG-FLD';
    const nextCode = `${prefix}-${String(devices.length + 101)}`;
    setForm({
      deviceCode: nextCode,
      name: '',
      farmId: farms[0] ? String(farms[0].id) : '',
      hardwareType:
        defaultMode === 'manual'
          ? 'Manual Deterrent Node (Solar 12V + LED Beacon + Piezo Buzzer)'
          : 'SolarGuard Mk-I (Arduino Uno + HC-SR501 PIR + 12V Solar)',
      controlMode: defaultMode,
      solarWattage: '20',
      pirSensitivity: 'medium',
      batteryPercentage: '86',
      solarVoltage: '18.2',
      installationDate: new Date().toISOString().slice(0, 10),
      status: 'online',
      description: '',
    });
    setModalOpen(true);
  };

  const openEdit = (d: Device) => {
    setEditing(d);
    setForm({
      deviceCode: d.deviceCode,
      name: d.name,
      farmId: String(d.farmId),
      hardwareType: d.hardwareType,
      controlMode: d.controlMode ?? 'auto_sim',
      solarWattage: String(d.solarWattage ?? 20),
      pirSensitivity: d.pirSensitivity ?? 'medium',
      batteryPercentage: String(d.batteryPercentage),
      solarVoltage: String(d.simulationState?.solarVoltage ?? 18.2),
      installationDate: d.installationDate,
      status: d.status,
      description: d.description,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let resolvedFarmId = Number(form.farmId);
      if (!editing && farms.length === 0) {
        const createdFarm = await apiFetch<{ id: number }>('/api/farms', {
          method: 'POST',
          body: JSON.stringify({
            name: quickFarm.name.trim(),
            location: quickFarm.location.trim(),
            cropType: quickFarm.cropType.trim(),
            sizeAcres: Number(quickFarm.sizeAcres),
            status: 'active',
          }),
        });
        resolvedFarmId = createdFarm.id;
      }

      const payload = {
        ...form,
        farmId: resolvedFarmId,
        solarWattage: Number(form.solarWattage),
        batteryPercentage: Number(form.batteryPercentage),
        solarVoltage: Number(form.solarVoltage),
      };
      if (editing) {
        await apiFetch(`/api/devices/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        notify('success', `Updated device "${form.name}".`);
      } else {
        await apiFetch('/api/devices', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify('success', `Registered device "${form.name}".`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save device.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (d: Device) => {
    try {
      await apiFetch(`/api/devices/${d.id}`, { method: 'DELETE' });
      notify('success', `Deleted device ${d.deviceCode}.`);
      if (detail?.device.id === d.id) setDetail(null);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete device.');
    }
  };

  const openDetail = async (id: number) => {
    try {
      const res = await apiFetch<DeviceDetailPayload>(`/api/devices/${id}`);
      setDetail(res);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load device details.');
    }
  };

  const toggleManualOutput = async (
    d: Device,
    target: 'led' | 'buzzer',
    nextVal: 'ON' | 'OFF'
  ) => {
    setTogglingId(d.id);
    try {
      const currentPir = d.simulationState?.pirStatus ?? 'ready';
      const needsWake =
        nextVal === 'ON' && (currentPir === 'offline' || currentPir === 'sensor_error');
      await apiFetch('/api/simulation/manual', {
        method: 'POST',
        body: JSON.stringify({
          deviceId: d.id,
          pirStatus: needsWake ? 'ready' : undefined,
          ledStatus: target === 'led' ? nextVal : d.simulationState?.ledStatus ?? 'OFF',
          buzzerStatus: target === 'buzzer' ? nextVal : d.simulationState?.buzzerStatus ?? 'OFF',
          note: `Manual ${target.toUpperCase()} switched ${nextVal} from Devices console`,
        }),
      });
      notify('success', `${d.deviceCode}: ${target.toUpperCase()} turned ${nextVal}.`);
      await loadData();
      if (detail?.device.id === d.id) {
        await openDetail(d.id);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Manual toggle failed.');
    } finally {
      setTogglingId(null);
    }
  };

  const filtered = devices.filter((d) => {
    const q = search.trim().toLowerCase();
    const matchText =
      !q ||
      d.name.toLowerCase().includes(q) ||
      d.deviceCode.toLowerCase().includes(q) ||
      (d.farmName ?? '').toLowerCase().includes(q);
    const matchStatus = statusFilter === 'all' || d.status === statusFilter;
    const matchMode = modeFilter === 'all' || (d.controlMode ?? 'auto_sim') === modeFilter;
    return matchText && matchStatus && matchMode;
  });

  if (detail) {
    const { device, events, batteryLogs } = detail;
    const sim = device.simulationState;
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setDetail(null)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to All Devices
        </button>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-mono-num text-[#758279] dark:text-[#9AA89F]">
                {device.deviceCode} · {device.farmName} · Installed {device.installationDate}
              </p>
              <h1 className="text-2xl font-bold text-[#26332C] dark:text-white mt-1">
                {device.name}
              </h1>
              <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-1">
                {device.hardwareType}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7]">
                {STATUS_LABELS[device.status]} · {device.controlMode === 'manual' ? 'Manual Control Node' : 'Auto Simulation Node'}
              </span>
              <button
                type="button"
                disabled={togglingId === device.id}
                onClick={() =>
                  toggleManualOutput(device, 'led', sim?.ledStatus === 'ON' ? 'OFF' : 'ON')
                }
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-1.5 text-xs font-medium hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
              >
                <Lightbulb className="w-3.5 h-3.5 text-[#D97706]" />
                {sim?.ledStatus === 'ON' ? 'Turn LED OFF' : 'Turn LED ON'}
              </button>
              <button
                type="button"
                disabled={togglingId === device.id}
                onClick={() =>
                  toggleManualOutput(device, 'buzzer', sim?.buzzerStatus === 'ON' ? 'OFF' : 'ON')
                }
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-1.5 text-xs font-medium hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
              >
                <Siren className="w-3.5 h-3.5 text-red-600" />
                {sim?.buzzerStatus === 'ON' ? 'Mute Buzzer' : 'Sound Buzzer'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-4 mt-6 pt-5 border-t border-neutral-100 dark:border-neutral-800 text-xs">
            <div>
              <p className="text-[#758279]">PIR Sensor</p>
              <p className="font-semibold text-sm mt-0.5 capitalize">
                {sim?.pirStatus.replace('_', ' ') ?? 'ready'}
              </p>
            </div>
            <div>
              <p className="text-[#758279]">Flashing LED</p>
              <p className="font-semibold font-mono-num text-sm mt-0.5">{sim?.ledStatus ?? 'OFF'}</p>
            </div>
            <div>
              <p className="text-[#758279]">Buzzer</p>
              <p className="font-semibold font-mono-num text-sm mt-0.5">
                {sim?.buzzerStatus ?? 'OFF'}
              </p>
            </div>
            <div>
              <p className="text-[#758279]">Simulated Battery</p>
              <p className="font-semibold font-mono-num text-sm mt-0.5">
                {device.batteryPercentage}% ({sim?.batteryVoltage ?? 12.6}V)
              </p>
            </div>
            <div>
              <p className="text-[#758279]">Solar Panel Input</p>
              <p className="font-semibold font-mono-num text-sm mt-0.5">
                {sim?.solarVoltage ?? 18.1}V · {device.solarWattage ?? 20}W
              </p>
            </div>
            <div>
              <p className="text-[#758279]">PIR Sensitivity</p>
              <p className="font-semibold text-sm mt-0.5 capitalize">
                {device.pirSensitivity ?? 'medium'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5">
            <h2 className="text-sm font-bold mb-3">Device Motion & Event History</h2>
            {events.length === 0 ? (
              <p className="text-xs text-[#758279]">No motion events logged for this device.</p>
            ) : (
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
                {events.slice(0, 10).map((ev) => (
                  <div key={ev.id} className="py-2.5">
                    <div className="flex justify-between gap-2 font-mono-num text-[#758279]">
                      <span className="font-semibold text-[#26332C] dark:text-[#EDF2EE]">
                        {ev.eventType.replace('_', ' ')}
                      </span>
                      <span>{new Date(ev.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="mt-1 text-[#758279] dark:text-[#9AA89F]">{ev.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5">
            <h2 className="text-sm font-bold mb-3">Simulated Battery & Solar Logs</h2>
            {batteryLogs.length === 0 ? (
              <p className="text-xs text-[#758279]">No battery logs recorded yet.</p>
            ) : (
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800 text-xs font-mono-num">
                {batteryLogs.slice(0, 10).map((log) => (
                  <div key={log.id} className="py-2.5 flex items-center justify-between gap-2">
                    <span>
                      {log.batteryPercentage}% · {log.batteryVoltage}V (Solar {log.solarVoltage}V)
                    </span>
                    <span className="text-[#758279]">
                      {new Date(log.recordedAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#26332C] dark:text-white">
            {adminAll ? t('navAdminDevices') : t('navDevices')}
          </h1>
          <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5">
            Register, assign, and monitor SolarGuard crop protection nodes (Simulation Mode).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openAdd('manual')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#176B45] text-[#176B45] dark:text-[#6EE7B7] dark:border-[#6EE7B7]/40 px-3.5 py-2 text-xs font-semibold hover:bg-[#176B45]/10 whitespace-nowrap shrink-0"
          >
            <Sliders className="w-4 h-4" />
            Add Manual Device
          </button>
          <button
            type="button"
            onClick={() => openAdd('auto_sim')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#125537] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {t('registerDevice')}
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
            placeholder="Search device ID, name, or farm..."
            aria-label="Search devices"
            className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#176B45]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter devices by control mode"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'all' | DeviceControlMode)}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] px-3 py-2 text-xs font-medium"
          >
            <option value="all">All Control Modes</option>
            <option value="manual">Manual Control</option>
            <option value="auto_sim">Auto Simulated</option>
          </select>
          <select
            aria-label="Filter devices by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] px-3 py-2 text-xs font-medium"
          >
            <option value="all">All Statuses</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
            <option value="low_battery">Low Battery</option>
            <option value="sensor_error">Sensor Error</option>
            <option value="maintenance_required">Maintenance Required</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="h-48 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-10 text-center space-y-3">
          <Cpu className="w-8 h-8 text-[#758279] mx-auto" />
          <p className="text-sm font-semibold">No devices found</p>
          <p className="text-xs text-[#758279]">
            {farms.length === 0
              ? 'No farms registered yet. Add a manual device now and we will set up your first farm automatically.'
              : 'Register a SolarGuard node or add a manual device to begin monitoring.'}
          </p>
          <button
            type="button"
            onClick={() => openAdd('manual')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#125537]"
          >
            <Sliders className="w-3.5 h-3.5" />
            Add Manual Device
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-[#758279] dark:text-[#9AA89F]">
                  <th className="py-3 px-4 font-medium">Device ID</th>
                  <th className="py-3 px-4 font-medium">Device Name</th>
                  <th className="py-3 px-4 font-medium">Assigned Farm</th>
                  <th className="py-3 px-4 font-medium">Mode</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Battery (Sim)</th>
                  <th className="py-3 px-4 font-medium">Manual Quick Switch</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {filtered.map((d) => {
                  const ledOn = d.simulationState?.ledStatus === 'ON';
                  const buzOn = d.simulationState?.buzzerStatus === 'ON';
                  return (
                    <tr
                      key={d.id}
                      className="hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822] transition-colors"
                    >
                      <td className="py-3 px-4 font-mono-num text-xs font-semibold">
                        {d.deviceCode}
                      </td>
                      <td className="py-3 px-4 font-medium">{d.name}</td>
                      <td className="py-3 px-4 text-xs text-[#758279] dark:text-[#9AA89F]">
                        {d.farmName}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {d.controlMode === 'manual' ? 'Manual' : 'Auto Sim'}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span
                          className={
                            d.status === 'online'
                              ? 'text-[#176B45] dark:text-[#6EE7B7]'
                              : d.status === 'low_battery'
                                ? 'text-amber-600'
                                : 'text-red-600'
                          }
                        >
                          {STATUS_LABELS[d.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-xs">
                        {d.batteryPercentage}%
                      </td>
                      <td className="py-3 px-4">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={togglingId === d.id}
                            onClick={() => toggleManualOutput(d, 'led', ledOn ? 'OFF' : 'ON')}
                            aria-label={`Toggle LED for ${d.name}`}
                            className={`px-2 py-1 rounded text-[11px] font-mono-num font-semibold border ${
                              ledOn
                                ? 'border-[#E7B84B] bg-[#E7B84B]/20 text-amber-800 dark:text-[#E7B84B]'
                                : 'border-neutral-200 dark:border-neutral-700 text-[#758279]'
                            }`}
                          >
                            LED {ledOn ? 'ON' : 'OFF'}
                          </button>
                          <button
                            type="button"
                            disabled={togglingId === d.id}
                            onClick={() => toggleManualOutput(d, 'buzzer', buzOn ? 'OFF' : 'ON')}
                            aria-label={`Toggle Buzzer for ${d.name}`}
                            className={`px-2 py-1 rounded text-[11px] font-mono-num font-semibold border ${
                              buzOn
                                ? 'border-red-400 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                                : 'border-neutral-200 dark:border-neutral-700 text-[#758279]'
                            }`}
                          >
                            BUZ {buzOn ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetail(d.id)}
                            aria-label={`Inspect ${d.name}`}
                            className="p-1.5 rounded-md hover:bg-neutral-100 dark:hover:bg-neutral-800 text-[#176B45] dark:text-[#6EE7B7]"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(d)}
                            aria-label={`Edit ${d.name}`}
                            className="p-1.5 rounded-md hover:bg-neutral-100 dark:hover:bg-neutral-800"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(d)}
                            aria-label={`Delete ${d.name}`}
                            className="p-1.5 rounded-md hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="device-modal-title"
            className="w-full max-w-lg rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6 shadow-xl"
          >
            <h2 id="device-modal-title" className="text-lg font-bold">
              {editing ? 'Update Device' : 'Register SolarGuard Device'}
            </h2>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="dev-code" className="block text-xs font-medium mb-1">
                    Device ID / Code
                  </label>
                  <input
                    id="dev-code"
                    type="text"
                    required
                    disabled={!!editing}
                    value={form.deviceCode}
                    onChange={(e) => setForm((p) => ({ ...p, deviceCode: e.target.value }))}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm font-mono-num disabled:opacity-60"
                  />
                </div>
                <div>
                  <label htmlFor="dev-name" className="block text-xs font-medium mb-1">
                    Device Name
                  </label>
                  <input
                    id="dev-name"
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="West Orchard Post"
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                  />
                </div>
              </div>
              {!editing && farms.length === 0 ? (
                <div className="rounded-lg border border-[#176B45]/30 bg-[#176B45]/5 p-3 space-y-2.5">
                  <p className="text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7]">
                    Create Your First Farm Plot (Auto-Assigned)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="qf-name" className="block text-[11px] font-medium mb-1">
                        Farm Name *
                      </label>
                      <input
                        id="qf-name"
                        type="text"
                        required
                        value={quickFarm.name}
                        onChange={(e) => setQuickFarm((p) => ({ ...p, name: e.target.value }))}
                        className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0D1411] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="qf-loc" className="block text-[11px] font-medium mb-1">
                        Location *
                      </label>
                      <input
                        id="qf-loc"
                        type="text"
                        required
                        value={quickFarm.location}
                        onChange={(e) => setQuickFarm((p) => ({ ...p, location: e.target.value }))}
                        className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0D1411] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="qf-crop" className="block text-[11px] font-medium mb-1">
                        Primary Crop *
                      </label>
                      <input
                        id="qf-crop"
                        type="text"
                        required
                        value={quickFarm.cropType}
                        onChange={(e) => setQuickFarm((p) => ({ ...p, cropType: e.target.value }))}
                        className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0D1411] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="qf-acres" className="block text-[11px] font-medium mb-1">
                        Area (Acres) *
                      </label>
                      <input
                        id="qf-acres"
                        type="number"
                        step="0.5"
                        min="0.5"
                        required
                        value={quickFarm.sizeAcres}
                        onChange={(e) => setQuickFarm((p) => ({ ...p, sizeAcres: e.target.value }))}
                        className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0D1411] px-2.5 py-1.5 text-xs font-mono-num"
                      />
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {farms.length > 0 && (
                  <div>
                    <label htmlFor="dev-farm" className="block text-xs font-medium mb-1">
                      Assigned Farm
                    </label>
                    <select
                      id="dev-farm"
                      required
                      value={form.farmId}
                      onChange={(e) => setForm((p) => ({ ...p, farmId: e.target.value }))}
                      className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                    >
                      {farms.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label htmlFor="dev-date" className="block text-xs font-medium mb-1">
                    Installation Date
                  </label>
                  <input
                    id="dev-date"
                    type="date"
                    required
                    value={form.installationDate}
                    onChange={(e) => setForm((p) => ({ ...p, installationDate: e.target.value }))}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm font-mono-num"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="dev-mode" className="block text-xs font-medium mb-1">
                    Control Mode
                  </label>
                  <select
                    id="dev-mode"
                    value={form.controlMode}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, controlMode: e.target.value as DeviceControlMode }))
                    }
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                  >
                    <option value="manual">Manual Control</option>
                    <option value="auto_sim">Auto Simulation</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="dev-watt" className="block text-xs font-medium mb-1">
                    Solar Panel (W)
                  </label>
                  <input
                    id="dev-watt"
                    type="number"
                    min="5"
                    max="200"
                    value={form.solarWattage}
                    onChange={(e) => setForm((p) => ({ ...p, solarWattage: e.target.value }))}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="dev-sens" className="block text-xs font-medium mb-1">
                    PIR Sensitivity
                  </label>
                  <select
                    id="dev-sens"
                    value={form.pirSensitivity}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, pirSensitivity: e.target.value as PirSensitivity }))
                    }
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                  >
                    <option value="low">Low (3–4m)</option>
                    <option value="medium">Medium (5–7m)</option>
                    <option value="high">High (7–10m)</option>
                  </select>
                </div>
              </div>
              {!editing && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="dev-bat" className="block text-xs font-medium mb-1">
                      Initial Battery (%)
                    </label>
                    <input
                      id="dev-bat"
                      type="number"
                      min="5"
                      max="100"
                      value={form.batteryPercentage}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, batteryPercentage: e.target.value }))
                      }
                      className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label htmlFor="dev-solarv" className="block text-xs font-medium mb-1">
                      Initial Solar Input (V)
                    </label>
                    <input
                      id="dev-solarv"
                      type="number"
                      step="0.1"
                      min="0"
                      max="25"
                      value={form.solarVoltage}
                      onChange={(e) => setForm((p) => ({ ...p, solarVoltage: e.target.value }))}
                      className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm font-mono-num"
                    />
                  </div>
                </div>
              )}
              <div>
                <label htmlFor="dev-hw" className="block text-xs font-medium mb-1">
                  Hardware Type
                </label>
                <input
                  id="dev-hw"
                  type="text"
                  required
                  value={form.hardwareType}
                  onChange={(e) => setForm((p) => ({ ...p, hardwareType: e.target.value }))}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                />
              </div>
              {editing && (
                <div>
                  <label htmlFor="dev-status" className="block text-xs font-medium mb-1">
                    Status
                  </label>
                  <select
                    id="dev-status"
                    value={form.status}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, status: e.target.value as DeviceStatus }))
                    }
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                  >
                    <option value="online">Online</option>
                    <option value="offline">Offline</option>
                    <option value="low_battery">Low Battery</option>
                    <option value="sensor_error">Sensor Error</option>
                    <option value="maintenance_required">Maintenance Required</option>
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="dev-desc" className="block text-xs font-medium mb-1">
                  Description
                </label>
                <textarea
                  id="dev-desc"
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Mounting position and coverage angle..."
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-neutral-300 dark:border-neutral-700 px-4 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#125537] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : t('saveChanges')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
