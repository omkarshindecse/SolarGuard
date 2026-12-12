import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Edit2, Eye, MapPin, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Alert, Device, Farm, MotionEvent } from '../shared/types';

interface FarmDetailPayload {
  farm: Farm;
  devices: Device[];
  events: MotionEvent[];
  alerts: Alert[];
}

export const FarmsPage: React.FC<{ adminAll?: boolean }> = ({ adminAll = false }) => {
  const { apiFetch, notify, t } = useApp();
  const [farms, setFarms] = useState<Farm[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [selectedFarmDetail, setSelectedFarmDetail] = useState<FarmDetailPayload | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingFarm, setEditingFarm] = useState<Farm | null>(null);
  const [form, setForm] = useState({
    name: '',
    location: '',
    cropType: '',
    sizeAcres: '2.5',
    description: '',
    status: 'active' as 'active' | 'inactive',
  });
  const [saving, setSaving] = useState(false);

  const loadFarms = useCallback(async () => {
    try {
      const res = await apiFetch<{ farms: Farm[] }>(
        `/api/farms${adminAll ? '?all=1' : ''}`
      );
      setFarms(res.farms);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load farms');
    } finally {
      setLoading(false);
    }
  }, [adminAll, apiFetch, notify]);

  useEffect(() => {
    loadFarms();
  }, [loadFarms]);

  const openAddModal = () => {
    setEditingFarm(null);
    setForm({
      name: '',
      location: '',
      cropType: '',
      sizeAcres: '2.5',
      description: '',
      status: 'active',
    });
    setModalOpen(true);
  };

  const openEditModal = (farm: Farm) => {
    setEditingFarm(farm);
    setForm({
      name: farm.name,
      location: farm.location,
      cropType: farm.cropType,
      sizeAcres: String(farm.sizeAcres),
      description: farm.description,
      status: farm.status,
    });
    setModalOpen(true);
  };

  const handleSaveFarm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        sizeAcres: Number(form.sizeAcres),
      };
      if (editingFarm) {
        await apiFetch(`/api/farms/${editingFarm.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        notify('success', `Updated farm "${form.name}".`);
      } else {
        await apiFetch('/api/farms', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify('success', `Added farm "${form.name}".`);
      }
      setModalOpen(false);
      await loadFarms();
      if (selectedFarmDetail && editingFarm?.id === selectedFarmDetail.farm.id) {
        await openDetail(editingFarm.id);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save farm.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteFarm = async (farm: Farm) => {
    try {
      await apiFetch(`/api/farms/${farm.id}`, { method: 'DELETE' });
      notify('success', `Deleted farm "${farm.name}".`);
      if (selectedFarmDetail?.farm.id === farm.id) setSelectedFarmDetail(null);
      await loadFarms();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const openDetail = async (farmId: number) => {
    try {
      const detail = await apiFetch<FarmDetailPayload>(`/api/farms/${farmId}`);
      setSelectedFarmDetail(detail);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load farm details.');
    }
  };

  const filtered = farms.filter((f) => {
    const q = search.trim().toLowerCase();
    const matchText =
      !q ||
      f.name.toLowerCase().includes(q) ||
      f.location.toLowerCase().includes(q) ||
      f.cropType.toLowerCase().includes(q) ||
      (f.farmerName ?? '').toLowerCase().includes(q);
    const matchStatus = statusFilter === 'all' || f.status === statusFilter;
    return matchText && matchStatus;
  });

  if (selectedFarmDetail) {
    const { farm, devices, events, alerts } = selectedFarmDetail;
    const avgBat =
      devices.length > 0
        ? Math.round(devices.reduce((a, b) => a + b.batteryPercentage, 0) / devices.length)
        : 0;

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setSelectedFarmDetail(null)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#176B45] dark:text-[#6EE7B7] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to All Farms
        </button>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <p className="text-xs text-[#758279] dark:text-[#9AA89F]">
                {farm.location} · {farm.cropType} · {farm.sizeAcres} acres · Registered{' '}
                {new Date(farm.createdAt).toLocaleDateString()}
              </p>
              <h1 className="text-2xl font-bold text-[#26332C] dark:text-white mt-1">
                {farm.name}
              </h1>
              <p className="text-sm text-[#758279] dark:text-[#9AA89F] mt-2 max-w-2xl">
                {farm.description || 'No description provided.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openEditModal(farm)}
                className="rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-1.5 text-xs font-medium hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
              >
                Edit Farm
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-5 border-t border-neutral-100 dark:border-neutral-800">
            <div>
              <p className="text-xs text-[#758279] dark:text-[#9AA89F]">Assigned Devices</p>
              <p className="text-xl font-bold font-mono-num mt-0.5">{devices.length}</p>
            </div>
            <div>
              <p className="text-xs text-[#758279] dark:text-[#9AA89F]">Avg Simulated Battery</p>
              <p className="text-xl font-bold font-mono-num mt-0.5">{avgBat}%</p>
            </div>
            <div>
              <p className="text-xs text-[#758279] dark:text-[#9AA89F]">Recent Events</p>
              <p className="text-xl font-bold font-mono-num mt-0.5">{events.length}</p>
            </div>
            <div>
              <p className="text-xs text-[#758279] dark:text-[#9AA89F]">Recorded Alerts</p>
              <p className="text-xl font-bold font-mono-num mt-0.5">{alerts.length}</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5">
            <h2 className="text-sm font-bold mb-3">Assigned SolarGuard Devices</h2>
            {devices.length === 0 ? (
              <p className="text-xs text-[#758279]">No devices assigned to this farm yet.</p>
            ) : (
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {devices.map((d) => (
                  <div key={d.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-sm">{d.name}</p>
                      <p className="text-[#758279] font-mono-num">{d.deviceCode}</p>
                    </div>
                    <div className="text-right font-mono-num">
                      <p className="font-semibold">{d.batteryPercentage}% Bat</p>
                      <p className="text-[#176B45] dark:text-[#6EE7B7] capitalize">
                        {d.status.replace('_', ' ')}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5">
            <h2 className="text-sm font-bold mb-3">Recent Farm Events & Alerts</h2>
            {events.length === 0 ? (
              <p className="text-xs text-[#758279]">No motion events recorded for this farm.</p>
            ) : (
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {events.slice(0, 6).map((ev) => (
                  <div key={ev.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{ev.deviceName}</span>
                      <span className="font-mono-num text-[#758279]">
                        {new Date(ev.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[#758279] dark:text-[#9AA89F] mt-0.5">{ev.description}</p>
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
            {adminAll ? t('navAdminFarms') : t('navFarms')}
          </h1>
          <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5">
            Manage protected agricultural fields, crop profiles, and assigned SolarGuard devices.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white hover:bg-[#125537] whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          {t('addFarm')}
        </button>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#758279] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search farm name, crop, or location..."
            aria-label="Search farms"
            className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#176B45]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-neutral-200/70 dark:bg-neutral-800/70 self-start">
          {(['all', 'active', 'inactive'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                statusFilter === st
                  ? 'bg-white dark:bg-[#141E19] text-[#26332C] dark:text-white shadow-sm'
                  : 'text-[#758279] dark:text-[#9AA89F]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="h-48 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-10 text-center">
          <MapPin className="w-8 h-8 text-[#758279] mx-auto mb-2" />
          <p className="text-sm font-semibold">No farms match your filter</p>
          <p className="text-xs text-[#758279] mt-1">
            Add your first agricultural field to begin assigning SolarGuard protection nodes.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-4 rounded-lg bg-[#176B45] px-4 py-2 text-xs font-semibold text-white"
          >
            {t('addFarm')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((farm) => (
            <div
              key={farm.id}
              className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F] mb-1.5">
                  <span className="truncate">{farm.location}</span>
                  <span
                    className={`font-semibold capitalize ${
                      farm.status === 'active'
                        ? 'text-[#176B45] dark:text-[#6EE7B7]'
                        : 'text-[#758279]'
                    }`}
                  >
                    {farm.status}
                  </span>
                </div>
                <h2 className="text-base font-bold text-[#26332C] dark:text-white">{farm.name}</h2>
                <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-1">
                  Crop: {farm.cropType} · <span className="font-mono-num">{farm.sizeAcres}</span> acres
                  {adminAll && farm.farmerName ? ` · ${farm.farmerName}` : ''}
                </p>
                <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-2 line-clamp-2">
                  {farm.description || 'Protected agricultural plot.'}
                </p>
              </div>

              <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2 text-xs">
                <span className="font-mono-num text-[#758279] dark:text-[#9AA89F]">
                  {farm.deviceCount ?? 0} {(farm.deviceCount ?? 0) === 1 ? 'device' : 'devices'} ·{' '}
                  {farm.avgBattery ?? 0}% avg
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openDetail(farm.id)}
                    aria-label={`View details for ${farm.name}`}
                    className="p-1.5 rounded-md hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822] text-[#176B45] dark:text-[#6EE7B7]"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(farm)}
                    aria-label={`Edit ${farm.name}`}
                    className="p-1.5 rounded-md hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteFarm(farm)}
                    aria-label={`Delete ${farm.name}`}
                    className="p-1.5 rounded-md hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Farm Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="farm-modal-title"
            className="w-full max-w-lg rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6 shadow-xl"
          >
            <h2 id="farm-modal-title" className="text-lg font-bold">
              {editingFarm ? 'Edit Farm Record' : 'Register New Farm'}
            </h2>

            <form onSubmit={handleSaveFarm} className="mt-4 space-y-4">
              <div>
                <label htmlFor="farm-name" className="block text-xs font-medium mb-1">
                  Farm Name
                </label>
                <input
                  id="farm-name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Sunrise Grape Vineyard"
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="farm-location" className="block text-xs font-medium mb-1">
                    Location
                  </label>
                  <input
                    id="farm-location"
                    type="text"
                    required
                    value={form.location}
                    onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                    placeholder="Nashik, Maharashtra"
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="farm-crop" className="block text-xs font-medium mb-1">
                    Crop Type
                  </label>
                  <input
                    id="farm-crop"
                    type="text"
                    required
                    value={form.cropType}
                    onChange={(e) => setForm((p) => ({ ...p, cropType: e.target.value }))}
                    placeholder="Maize & Grapes"
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="farm-size" className="block text-xs font-medium mb-1">
                    Farm Size (Acres)
                  </label>
                  <input
                    id="farm-size"
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={form.sizeAcres}
                    onChange={(e) => setForm((p) => ({ ...p, sizeAcres: e.target.value }))}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="farm-status" className="block text-xs font-medium mb-1">
                    Status
                  </label>
                  <select
                    id="farm-status"
                    value={form.status}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, status: e.target.value as 'active' | 'inactive' }))
                    }
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="farm-desc" className="block text-xs font-medium mb-1">
                  Description
                </label>
                <textarea
                  id="farm-desc"
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Perimeter notes and protection coverage..."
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
