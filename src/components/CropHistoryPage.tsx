import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Download,
  Edit2,
  IndianRupee,
  Plus,
  ShieldCheck,
  Sprout,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { calculateCropFinancials } from '../shared/simulationRules';
import type {
  CropAnalyticsPayload,
  CropCycle,
  CropSeason,
  CropStatus,
  Farm,
} from '../shared/types';
import { BarChartCard, LineChartCard } from './Charts';

function formatInr(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}₹${Math.abs(Math.round(amount)).toLocaleString('en-IN')}`;
}

export const CropHistoryPage: React.FC<{ adminAll?: boolean }> = ({ adminAll = false }) => {
  const { apiFetch, downloadFile, notify, t } = useApp();
  const [data, setData] = useState<CropAnalyticsPayload | null>(null);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [loading, setLoading] = useState(true);

  const [farmFilter, setFarmFilter] = useState<string>('');
  const [seasonFilter, setSeasonFilter] = useState<'all' | CropSeason>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CropStatus>('all');
  const [trendCrop, setTrendCrop] = useState<string>('Grapes');

  // Interactive Sell Price & Profit Margin Analyzer state
  const [calcAcres, setCalcAcres] = useState(4.5);
  const [calcYield, setCalcYield] = useState(85);
  const [calcCost, setCalcCost] = useState(140000);
  const [calcPrice, setCalcPrice] = useState(3450);
  const [calcProtectedPct, setCalcProtectedPct] = useState(18);

  // Crop Cycle Modal
  const [cropModalOpen, setCropModalOpen] = useState(false);
  const [editingCrop, setEditingCrop] = useState<CropCycle | null>(null);
  const [savingCrop, setSavingCrop] = useState(false);
  const [cropForm, setCropForm] = useState({
    farmId: '',
    cropName: '',
    variety: '',
    season: 'Kharif' as CropSeason,
    sowingDate: new Date().toISOString().slice(0, 10),
    harvestDate: '',
    areaAcres: '2.5',
    yieldQuintals: '45',
    inputCostInr: '65000',
    sellPricePerQuintalInr: '2600',
    lossPreventedPercent: '18',
    mandiName: 'Nashik APMC',
    status: 'harvested' as CropStatus,
    notes: '',
  });

  // Mandi Price Modal
  const [priceModalOpen, setPriceModalOpen] = useState(false);
  const [savingPrice, setSavingPrice] = useState(false);
  const [priceForm, setPriceForm] = useState({
    cropName: 'Grapes',
    mandiName: 'Nashik APMC',
    modalPriceInr: '3500',
    minPriceInr: '3050',
    maxPriceInr: '3950',
    recordedDate: new Date().toISOString().slice(0, 10),
  });
  const [quickFarm, setQuickFarm] = useState({
    name: 'My First Farm',
    location: 'Nashik, Maharashtra',
  });

  const loadData = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (adminAll) qs.set('all', '1');
      if (farmFilter) qs.set('farmId', farmFilter);
      if (seasonFilter !== 'all') qs.set('season', seasonFilter);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (trendCrop) qs.set('cropName', trendCrop);

      const [cropRes, farmRes] = await Promise.all([
        apiFetch<CropAnalyticsPayload>(`/api/crops/analytics?${qs.toString()}`),
        apiFetch<{ farms: Farm[] }>(`/api/farms${adminAll ? '?all=1' : ''}`),
      ]);
      setData(cropRes);
      setFarms(farmRes.farms);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load crop history.');
    } finally {
      setLoading(false);
    }
  }, [adminAll, apiFetch, farmFilter, notify, seasonFilter, statusFilter, trendCrop]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const availableTrendCrops = useMemo(() => {
    const names = new Set<string>();
    data?.marketPrices.forEach((p) => names.add(p.cropName));
    data?.cycles.forEach((c) => names.add(c.cropName));
    if (names.size === 0) names.add('Grapes');
    return Array.from(names);
  }, [data?.cycles, data?.marketPrices]);

  const calcResult = useMemo(
    () =>
      calculateCropFinancials({
        areaAcres: calcAcres,
        yieldQuintals: calcYield,
        inputCostInr: calcCost,
        sellPricePerQuintalInr: calcPrice,
        lossPreventedPercent: calcProtectedPct,
      }),
    [calcAcres, calcYield, calcCost, calcPrice, calcProtectedPct]
  );

  const modalPreview = useMemo(
    () =>
      calculateCropFinancials({
        areaAcres: Number(cropForm.areaAcres || 1),
        yieldQuintals: Number(cropForm.yieldQuintals || 0),
        inputCostInr: Number(cropForm.inputCostInr || 0),
        sellPricePerQuintalInr: Number(cropForm.sellPricePerQuintalInr || 0),
        lossPreventedPercent: Number(cropForm.lossPreventedPercent || 0),
      }),
    [
      cropForm.areaAcres,
      cropForm.inputCostInr,
      cropForm.lossPreventedPercent,
      cropForm.sellPricePerQuintalInr,
      cropForm.yieldQuintals,
    ]
  );

  const openAddCrop = () => {
    setEditingCrop(null);
    setCropForm({
      farmId: farms[0] ? String(farms[0].id) : '',
      cropName: '',
      variety: '',
      season: 'Kharif',
      sowingDate: new Date().toISOString().slice(0, 10),
      harvestDate: '',
      areaAcres: '2.5',
      yieldQuintals: '45',
      inputCostInr: '65000',
      sellPricePerQuintalInr: '2600',
      lossPreventedPercent: '18',
      mandiName: 'Nashik APMC',
      status: 'harvested',
      notes: '',
    });
    setCropModalOpen(true);
  };

  const openEditCrop = (c: CropCycle) => {
    setEditingCrop(c);
    setCropForm({
      farmId: String(c.farmId),
      cropName: c.cropName,
      variety: c.variety,
      season: c.season,
      sowingDate: c.sowingDate,
      harvestDate: c.harvestDate ?? '',
      areaAcres: String(c.areaAcres),
      yieldQuintals: String(c.yieldQuintals),
      inputCostInr: String(c.inputCostInr),
      sellPricePerQuintalInr: String(c.sellPricePerQuintalInr),
      lossPreventedPercent: String(c.lossPreventedPercent),
      mandiName: c.mandiName,
      status: c.status,
      notes: c.notes,
    });
    setCropModalOpen(true);
  };

  const handleSaveCrop = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCrop(true);
    try {
      let resolvedFarmId = Number(cropForm.farmId);
      if (!editingCrop && farms.length === 0) {
        const createdFarm = await apiFetch<{ id: number }>('/api/farms', {
          method: 'POST',
          body: JSON.stringify({
            name: quickFarm.name.trim() || 'My First Farm',
            location: quickFarm.location.trim() || 'Nashik, Maharashtra',
            cropType: cropForm.cropName.trim() || 'Mixed Crops',
            sizeAcres: Number(cropForm.areaAcres || 2),
            status: 'active',
          }),
        });
        resolvedFarmId = createdFarm.id;
      }

      const payload = {
        farmId: resolvedFarmId,
        cropName: cropForm.cropName.trim(),
        variety: cropForm.variety.trim(),
        season: cropForm.season,
        sowingDate: cropForm.sowingDate,
        harvestDate: cropForm.harvestDate ? cropForm.harvestDate : null,
        areaAcres: Number(cropForm.areaAcres),
        yieldQuintals: Number(cropForm.yieldQuintals),
        inputCostInr: Number(cropForm.inputCostInr),
        sellPricePerQuintalInr: Number(cropForm.sellPricePerQuintalInr),
        lossPreventedPercent: Number(cropForm.lossPreventedPercent),
        mandiName: cropForm.mandiName.trim(),
        status: cropForm.status,
        notes: cropForm.notes.trim(),
      };
      if (editingCrop) {
        await apiFetch(`/api/crops/${editingCrop.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        notify('success', `Crop cycle "${payload.cropName}" updated.`);
      } else {
        await apiFetch('/api/crops', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify('success', `Crop cycle "${payload.cropName}" added.`);
      }
      setCropModalOpen(false);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save crop cycle.');
    } finally {
      setSavingCrop(false);
    }
  };

  const handleDeleteCrop = async (c: CropCycle) => {
    try {
      await apiFetch(`/api/crops/${c.id}`, { method: 'DELETE' });
      notify('success', `Deleted crop record "${c.cropName}".`);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete crop record.');
    }
  };

  const handleSavePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrice(true);
    try {
      await apiFetch('/api/market-prices', {
        method: 'POST',
        body: JSON.stringify({
          cropName: priceForm.cropName.trim(),
          mandiName: priceForm.mandiName.trim(),
          modalPriceInr: Number(priceForm.modalPriceInr),
          minPriceInr: Number(priceForm.minPriceInr),
          maxPriceInr: Number(priceForm.maxPriceInr),
          recordedDate: priceForm.recordedDate,
        }),
      });
      notify('success', `Logged ${priceForm.cropName} mandi price at ₹${priceForm.modalPriceInr}/Qtl.`);
      setTrendCrop(priceForm.cropName.trim());
      setPriceModalOpen(false);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to log market price.');
    } finally {
      setSavingPrice(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      await downloadFile(
        `/api/crops/export.csv${adminAll ? '?all=1' : ''}`,
        'solarguard-crop-history-prices.csv'
      );
      notify('success', 'Crop history & sell prices CSV downloaded.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to export crop CSV.');
    }
  };

  if (loading) {
    return (
      <div className="h-64 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] animate-pulse" />
    );
  }

  const summary = data?.summary;
  const cycles = data?.cycles ?? [];
  const marketPrices = data?.marketPrices ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#26332C] dark:text-white">
            {t('navCropHistory')}
          </h1>
          <p className="text-xs text-[#758279] dark:text-[#9AA89F] mt-0.5">
            Track seasonal crop cycles, harvest yield, mandi sell prices, profit margins, and crop value protected by SolarGuard.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPriceModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#141E19] px-3.5 py-2 text-xs font-semibold hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822] whitespace-nowrap shrink-0"
          >
            <IndianRupee className="w-3.5 h-3.5 text-[#E7B84B]" />
            Log Mandi Price
          </button>

          <button
            type="button"
            onClick={openAddCrop}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B45] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#125537] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Crop Cycle
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#141E19] px-3.5 py-2 text-xs font-semibold hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822] whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {t('exportCsv')}
          </button>
        </div>
      </div>

      {/* 5 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
          <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F]">
            <span>Crop Cycles</span>
            <Sprout className="w-4 h-4 text-[#176B45]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono-num text-[#26332C] dark:text-white">
            {summary?.totalCycles ?? 0}
          </p>
          <p className="text-[11px] text-[#758279] mt-1 font-mono-num">
            {summary?.soldCycles ?? 0} sold at mandi
          </p>
        </div>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
          <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F]">
            <span>Harvest Yield</span>
            <TrendingUp className="w-4 h-4 text-[#2E8B57]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono-num text-[#26332C] dark:text-white">
            {summary?.totalYieldQuintals ?? 0} Qtl
          </p>
          <p className="text-[11px] text-[#758279] mt-1 font-mono-num">
            Avg Price: {formatInr(summary?.avgSellPriceInr ?? 0)}/Qtl
          </p>
        </div>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
          <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F]">
            <span>Gross Revenue</span>
            <IndianRupee className="w-4 h-4 text-[#E7B84B]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono-num text-[#26332C] dark:text-white">
            {formatInr(summary?.totalRevenueInr ?? 0)}
          </p>
          <p className="text-[11px] text-[#758279] mt-1 font-mono-num">
            Input Cost: {formatInr(summary?.totalInputCostInr ?? 0)}
          </p>
        </div>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
          <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F]">
            <span>Net Profit</span>
            <Calculator className="w-4 h-4 text-[#176B45]" />
          </div>
          <p
            className={`mt-2 text-2xl font-bold font-mono-num ${
              (summary?.totalNetProfitInr ?? 0) >= 0
                ? 'text-[#176B45] dark:text-[#6EE7B7]'
                : 'text-red-600'
            }`}
          >
            {formatInr(summary?.totalNetProfitInr ?? 0)}
          </p>
          <p className="text-[11px] text-[#758279] mt-1">Revenue minus input costs</p>
        </div>

        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4">
          <div className="flex items-center justify-between text-xs text-[#758279] dark:text-[#9AA89F]">
            <span>Value Protected</span>
            <ShieldCheck className="w-4 h-4 text-[#176B45]" />
          </div>
          <p className="mt-2 text-2xl font-bold font-mono-num text-[#176B45] dark:text-[#6EE7B7]">
            {formatInr(summary?.totalProtectedValueInr ?? 0)}
          </p>
          <p className="text-[11px] text-[#758279] mt-1">Estimated bird/pest loss saved</p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div>
          <label htmlFor="crop-farm-filter" className="block font-medium mb-1">
            Filter by Farm
          </label>
          <select
            id="crop-farm-filter"
            value={farmFilter}
            onChange={(e) => setFarmFilter(e.target.value)}
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-xs"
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
          <label htmlFor="crop-season-filter" className="block font-medium mb-1">
            Season
          </label>
          <select
            id="crop-season-filter"
            value={seasonFilter}
            onChange={(e) => setSeasonFilter(e.target.value as 'all' | CropSeason)}
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-xs"
          >
            <option value="all">All Seasons</option>
            <option value="Kharif">Kharif</option>
            <option value="Rabi">Rabi</option>
            <option value="Zaid">Zaid</option>
            <option value="Perennial">Perennial</option>
          </select>
        </div>

        <div>
          <label htmlFor="crop-status-filter" className="block font-medium mb-1">
            Cycle Status
          </label>
          <select
            id="crop-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | CropStatus)}
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="growing">Growing</option>
            <option value="harvested">Harvested</option>
            <option value="sold">Sold</option>
          </select>
        </div>

        <div>
          <label htmlFor="crop-trend-select" className="block font-medium mb-1">
            Price Trend Crop
          </label>
          <select
            id="crop-trend-select"
            value={trendCrop}
            onChange={(e) => setTrendCrop(e.target.value)}
            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 text-xs"
          >
            {availableTrendCrops.map((cName) => (
              <option key={cName} value={cName}>
                {cName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <BarChartCard
          title="Revenue by Crop (₹)"
          subtitle="Gross harvest sales per crop across filtered cycles"
          data={(data?.revenueByCrop ?? []).map((item) => ({
            label: item.cropName,
            value: Math.round(item.revenueInr / 1000),
          }))}
          valueLabel="k INR"
          color="#176B45"
          emptyText="No revenue records for the selected filters."
        />

        <LineChartCard
          title={`Mandi Sell Price Trend — ${trendCrop} (₹/Qtl)`}
          subtitle="Historical modal sell price progression across APMC markets"
          points={(data?.priceTrend ?? []).map((pt) => ({
            label: pt.label,
            value: pt.value,
          }))}
          unit=" ₹/Qtl"
          strokeColor="#E7B84B"
        />
      </div>

      {/* Interactive Sell Price & Profit Margin Analyzer */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-[#176B45]" />
          <div>
            <h2 className="text-base font-bold text-[#26332C] dark:text-white">
              Sell Price & Profit Margin Analyzer
            </h2>
            <p className="text-xs text-[#758279] dark:text-[#9AA89F]">
              Model target mandi sell price, break-even threshold, and SolarGuard crop protection savings before selling.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div>
            <label htmlFor="calc-acres" className="block font-medium mb-1">
              Planted Area (Acres)
            </label>
            <input
              id="calc-acres"
              type="number"
              min={0.5}
              step={0.5}
              value={calcAcres}
              onChange={(e) => setCalcAcres(Number(e.target.value))}
              className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
            />
          </div>

          <div>
            <label htmlFor="calc-yield" className="block font-medium mb-1">
              Expected Yield (Qtl)
            </label>
            <input
              id="calc-yield"
              type="number"
              min={1}
              step={1}
              value={calcYield}
              onChange={(e) => setCalcYield(Number(e.target.value))}
              className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
            />
          </div>

          <div>
            <label htmlFor="calc-cost" className="block font-medium mb-1">
              Total Input Cost (₹)
            </label>
            <input
              id="calc-cost"
              type="number"
              min={0}
              step={1000}
              value={calcCost}
              onChange={(e) => setCalcCost(Number(e.target.value))}
              className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
            />
          </div>

          <div>
            <label htmlFor="calc-price" className="block font-medium mb-1">
              Target Sell Price (₹/Qtl)
            </label>
            <input
              id="calc-price"
              type="number"
              min={0}
              step={50}
              value={calcPrice}
              onChange={(e) => setCalcPrice(Number(e.target.value))}
              className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
            />
          </div>

          <div>
            <label htmlFor="calc-loss-saved" className="block font-medium mb-1">
              Loss Prevented (%)
            </label>
            <input
              id="calc-loss-saved"
              type="number"
              min={0}
              max={60}
              step={1}
              value={calcProtectedPct}
              onChange={(e) => setCalcProtectedPct(Number(e.target.value))}
              className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-800 text-xs">
          <div className="rounded-lg bg-[#F8FAF7] dark:bg-[#0D1411] p-3">
            <p className="text-[#758279]">Projected Revenue</p>
            <p className="font-mono-num font-bold text-sm mt-0.5">
              {formatInr(calcResult.totalRevenueInr)}
            </p>
          </div>
          <div className="rounded-lg bg-[#F8FAF7] dark:bg-[#0D1411] p-3">
            <p className="text-[#758279]">Net Profit</p>
            <p
              className={`font-mono-num font-bold text-sm mt-0.5 ${
                calcResult.netProfitInr >= 0 ? 'text-[#176B45] dark:text-[#6EE7B7]' : 'text-red-600'
              }`}
            >
              {formatInr(calcResult.netProfitInr)}
            </p>
          </div>
          <div className="rounded-lg bg-[#F8FAF7] dark:bg-[#0D1411] p-3">
            <p className="text-[#758279]">Profit Margin</p>
            <p className="font-mono-num font-bold text-sm mt-0.5">{calcResult.profitMarginPercent}%</p>
          </div>
          <div className="rounded-lg bg-[#F8FAF7] dark:bg-[#0D1411] p-3">
            <p className="text-[#758279]">Break-Even Price</p>
            <p className="font-mono-num font-bold text-sm mt-0.5">
              {formatInr(calcResult.breakEvenPricePerQuintalInr)}/Qtl
            </p>
          </div>
          <div className="rounded-lg bg-[#F8FAF7] dark:bg-[#0D1411] p-3">
            <p className="text-[#758279]">Profit / Acre</p>
            <p className="font-mono-num font-bold text-sm mt-0.5">
              {formatInr(calcResult.profitPerAcreInr)}
            </p>
          </div>
          <div className="rounded-lg bg-[#176B45]/10 dark:bg-[#176B45]/25 p-3">
            <p className="text-[#176B45] dark:text-[#6EE7B7]">Value Protected</p>
            <p className="font-mono-num font-bold text-sm mt-0.5 text-[#176B45] dark:text-[#6EE7B7]">
              {formatInr(calcResult.protectedValueInr)}
            </p>
          </div>
        </div>
      </div>

      {/* Crop History Table */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="text-base font-bold">Crop Cycle & Harvest History</h2>
          <span className="text-xs font-mono-num text-[#758279]">{cycles.length} records</span>
        </div>

        {cycles.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#758279]">
            No crop cycles match these filters. Click "Add Crop Cycle" to record a harvest or ongoing crop.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[#758279]">
                  <th className="py-3 px-4 font-medium">Crop & Variety</th>
                  <th className="py-3 px-4 font-medium">Farm · Season</th>
                  <th className="py-3 px-4 font-medium">Dates</th>
                  <th className="py-3 px-4 font-medium text-right">Area / Yield</th>
                  <th className="py-3 px-4 font-medium text-right">Sell Price</th>
                  <th className="py-3 px-4 font-medium text-right">Revenue / Profit</th>
                  <th className="py-3 px-4 font-medium">Mandi · Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {cycles.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F8FAF7] dark:hover:bg-[#1B2822]/50">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#26332C] dark:text-white">{c.cropName}</p>
                      <p className="text-[11px] text-[#758279]">{c.variety || 'Standard'}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium">{c.farmName}</p>
                      <p className="text-[11px] text-[#758279]">{c.season}</p>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-[#758279]">
                      <p>{c.sowingDate}</p>
                      <p className="text-[11px]">{c.harvestDate || 'In field'}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num">
                      <p>{c.areaAcres} ac</p>
                      <p className="text-[11px] text-[#758279]">{c.yieldQuintals} Qtl</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold">
                      {c.sellPricePerQuintalInr > 0
                        ? `${formatInr(c.sellPricePerQuintalInr)}/Qtl`
                        : 'Pending'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num">
                      <p>{formatInr(c.totalRevenueInr)}</p>
                      <p
                        className={`text-[11px] font-semibold ${
                          c.netProfitInr >= 0
                            ? 'text-[#176B45] dark:text-[#6EE7B7]'
                            : 'text-red-600'
                        }`}
                      >
                        Net {formatInr(c.netProfitInr)}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-[#26332C] dark:text-white">{c.mandiName}</p>
                      <p className="text-[11px] capitalize text-[#758279]">
                        {c.status} · Saved {c.lossPreventedPercent}%
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditCrop(c)}
                          aria-label={`Edit ${c.cropName}`}
                          className="p-1.5 rounded-md border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCrop(c)}
                          aria-label={`Delete ${c.cropName}`}
                          className="p-1.5 rounded-md border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Regional Mandi Prices Table */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold">Mandi Sell Price Directory</h2>
            <p className="text-xs text-[#758279]">
              Reference APMC benchmarks alongside your farmer-logged mandi sale rates.
            </p>
          </div>
          <span className="text-xs font-mono-num text-[#758279]">{marketPrices.length} quotes</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-[#758279]">
                <th className="py-2.5 px-4 font-medium">Crop</th>
                <th className="py-2.5 px-4 font-medium">Mandi / Market</th>
                <th className="py-2.5 px-4 font-medium text-right">Min (₹/Qtl)</th>
                <th className="py-2.5 px-4 font-medium text-right">Modal (₹/Qtl)</th>
                <th className="py-2.5 px-4 font-medium text-right">Max (₹/Qtl)</th>
                <th className="py-2.5 px-4 font-medium">Date</th>
                <th className="py-2.5 px-4 font-medium">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono-num">
              {marketPrices.slice(0, 15).map((mp) => (
                <tr key={mp.id}>
                  <td className="py-2.5 px-4 font-sans font-semibold">{mp.cropName}</td>
                  <td className="py-2.5 px-4 font-sans text-[#758279]">{mp.mandiName}</td>
                  <td className="py-2.5 px-4 text-right">{formatInr(mp.minPriceInr)}</td>
                  <td className="py-2.5 px-4 text-right font-semibold text-[#176B45] dark:text-[#6EE7B7]">
                    {formatInr(mp.modalPriceInr)}
                  </td>
                  <td className="py-2.5 px-4 text-right">{formatInr(mp.maxPriceInr)}</td>
                  <td className="py-2.5 px-4 text-[#758279]">{mp.recordedDate}</td>
                  <td className="py-2.5 px-4 font-sans capitalize text-[#758279]">
                    {mp.sourceType === 'user' ? 'User Logged' : 'APMC Reference'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Crop Cycle Modal */}
      {cropModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="crop-modal-title"
            className="w-full max-w-2xl rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6 shadow-xl my-8"
          >
            <h2 id="crop-modal-title" className="text-lg font-bold">
              {editingCrop ? 'Edit Crop Cycle' : 'Add Crop Cycle'}
            </h2>
            <form onSubmit={handleSaveCrop} className="mt-4 space-y-3 text-xs">
              {!editingCrop && farms.length === 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-[#176B45]/30 bg-[#176B45]/5 p-3">
                  <div>
                    <label htmlFor="crop-qf-name" className="block font-medium mb-1">
                      New Farm Name *
                    </label>
                    <input
                      id="crop-qf-name"
                      type="text"
                      required
                      value={quickFarm.name}
                      onChange={(e) => setQuickFarm((p) => ({ ...p, name: e.target.value }))}
                      className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0D1411] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="crop-qf-loc" className="block font-medium mb-1">
                      Farm Location *
                    </label>
                    <input
                      id="crop-qf-loc"
                      type="text"
                      required
                      value={quickFarm.location}
                      onChange={(e) => setQuickFarm((p) => ({ ...p, location: e.target.value }))}
                      className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0D1411] px-3 py-2"
                    />
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {farms.length > 0 && (
                  <div>
                    <label htmlFor="crop-farm" className="block font-medium mb-1">
                      Farm *
                    </label>
                    <select
                      id="crop-farm"
                      required
                      value={cropForm.farmId}
                      onChange={(e) => setCropForm({ ...cropForm, farmId: e.target.value })}
                      className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2"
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
                  <label htmlFor="crop-name" className="block font-medium mb-1">
                    Crop Name *
                  </label>
                  <input
                    id="crop-name"
                    type="text"
                    required
                    placeholder="e.g. Tomatoes"
                    value={cropForm.cropName}
                    onChange={(e) => setCropForm({ ...cropForm, cropName: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2"
                  />
                </div>

                <div>
                  <label htmlFor="crop-variety" className="block font-medium mb-1">
                    Variety
                  </label>
                  <input
                    id="crop-variety"
                    type="text"
                    placeholder="e.g. Thompson Seedless"
                    value={cropForm.variety}
                    onChange={(e) => setCropForm({ ...cropForm, variety: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="crop-season" className="block font-medium mb-1">
                    Season
                  </label>
                  <select
                    id="crop-season"
                    value={cropForm.season}
                    onChange={(e) =>
                      setCropForm({ ...cropForm, season: e.target.value as CropSeason })
                    }
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2"
                  >
                    <option value="Kharif">Kharif</option>
                    <option value="Rabi">Rabi</option>
                    <option value="Zaid">Zaid</option>
                    <option value="Perennial">Perennial</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="crop-status" className="block font-medium mb-1">
                    Status
                  </label>
                  <select
                    id="crop-status"
                    value={cropForm.status}
                    onChange={(e) =>
                      setCropForm({ ...cropForm, status: e.target.value as CropStatus })
                    }
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2"
                  >
                    <option value="growing">Growing</option>
                    <option value="harvested">Harvested</option>
                    <option value="sold">Sold</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="crop-sowing" className="block font-medium mb-1">
                    Sowing Date
                  </label>
                  <input
                    id="crop-sowing"
                    type="date"
                    required
                    value={cropForm.sowingDate}
                    onChange={(e) => setCropForm({ ...cropForm, sowingDate: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
                  />
                </div>

                <div>
                  <label htmlFor="crop-harvest" className="block font-medium mb-1">
                    Harvest Date
                  </label>
                  <input
                    id="crop-harvest"
                    type="date"
                    value={cropForm.harvestDate}
                    onChange={(e) => setCropForm({ ...cropForm, harvestDate: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label htmlFor="crop-acres" className="block font-medium mb-1">
                    Area (Acres)
                  </label>
                  <input
                    id="crop-acres"
                    type="number"
                    min={0.1}
                    step={0.1}
                    required
                    value={cropForm.areaAcres}
                    onChange={(e) => setCropForm({ ...cropForm, areaAcres: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
                  />
                </div>

                <div>
                  <label htmlFor="crop-yield" className="block font-medium mb-1">
                    Yield (Qtl)
                  </label>
                  <input
                    id="crop-yield"
                    type="number"
                    min={0}
                    step={0.5}
                    value={cropForm.yieldQuintals}
                    onChange={(e) => setCropForm({ ...cropForm, yieldQuintals: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
                  />
                </div>

                <div>
                  <label htmlFor="crop-cost" className="block font-medium mb-1">
                    Input Cost (₹)
                  </label>
                  <input
                    id="crop-cost"
                    type="number"
                    min={0}
                    step={500}
                    value={cropForm.inputCostInr}
                    onChange={(e) => setCropForm({ ...cropForm, inputCostInr: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
                  />
                </div>

                <div>
                  <label htmlFor="crop-price" className="block font-medium mb-1">
                    Sell Price (₹/Qtl)
                  </label>
                  <input
                    id="crop-price"
                    type="number"
                    min={0}
                    step={50}
                    value={cropForm.sellPricePerQuintalInr}
                    onChange={(e) =>
                      setCropForm({ ...cropForm, sellPricePerQuintalInr: e.target.value })
                    }
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
                  />
                </div>

                <div>
                  <label htmlFor="crop-saved" className="block font-medium mb-1">
                    Loss Saved (%)
                  </label>
                  <input
                    id="crop-saved"
                    type="number"
                    min={0}
                    max={60}
                    value={cropForm.lossPreventedPercent}
                    onChange={(e) =>
                      setCropForm({ ...cropForm, lossPreventedPercent: e.target.value })
                    }
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="crop-mandi" className="block font-medium mb-1">
                    Mandi / Market Name
                  </label>
                  <input
                    id="crop-mandi"
                    type="text"
                    value={cropForm.mandiName}
                    onChange={(e) => setCropForm({ ...cropForm, mandiName: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2"
                  />
                </div>

                <div>
                  <label htmlFor="crop-notes" className="block font-medium mb-1">
                    Notes
                  </label>
                  <input
                    id="crop-notes"
                    type="text"
                    placeholder="e.g. Zero bird damage after installing SolarGuard unit"
                    value={cropForm.notes}
                    onChange={(e) => setCropForm({ ...cropForm, notes: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2"
                  />
                </div>
              </div>

              <div className="rounded-lg bg-[#F8FAF7] dark:bg-[#0D1411] p-3 flex flex-wrap items-center justify-between gap-3 font-mono-num">
                <span>Revenue: {formatInr(modalPreview.totalRevenueInr)}</span>
                <span>Net Profit: {formatInr(modalPreview.netProfitInr)}</span>
                <span>Break-Even: {formatInr(modalPreview.breakEvenPricePerQuintalInr)}/Qtl</span>
                <span className="text-[#176B45] dark:text-[#6EE7B7]">
                  Protected: {formatInr(modalPreview.protectedValueInr)}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCropModalOpen(false)}
                  className="rounded-lg border border-neutral-300 dark:border-neutral-700 px-4 py-2 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCrop}
                  className="rounded-lg bg-[#176B45] px-4 py-2 font-semibold text-white hover:bg-[#125537] disabled:opacity-50"
                >
                  {savingCrop ? 'Saving...' : editingCrop ? 'Update Crop Cycle' : 'Save Crop Cycle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Log Mandi Price Modal */}
      {priceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="mandi-modal-title"
            className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#141E19] p-6 shadow-xl"
          >
            <h2 id="mandi-modal-title" className="text-lg font-bold">
              Log Mandi Sell Price
            </h2>
            <form onSubmit={handleSavePrice} className="mt-4 space-y-3 text-xs">
              <div>
                <label htmlFor="mp-crop" className="block font-medium mb-1">
                  Crop Name *
                </label>
                <input
                  id="mp-crop"
                  type="text"
                  required
                  value={priceForm.cropName}
                  onChange={(e) => setPriceForm({ ...priceForm, cropName: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="mp-mandi" className="block font-medium mb-1">
                  Mandi / APMC Market *
                </label>
                <input
                  id="mp-mandi"
                  type="text"
                  required
                  value={priceForm.mandiName}
                  onChange={(e) => setPriceForm({ ...priceForm, mandiName: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="mp-min" className="block font-medium mb-1">
                    Min (₹/Qtl)
                  </label>
                  <input
                    id="mp-min"
                    type="number"
                    min={1}
                    required
                    value={priceForm.minPriceInr}
                    onChange={(e) => setPriceForm({ ...priceForm, minPriceInr: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="mp-modal" className="block font-medium mb-1">
                    Modal (₹/Qtl)
                  </label>
                  <input
                    id="mp-modal"
                    type="number"
                    min={1}
                    required
                    value={priceForm.modalPriceInr}
                    onChange={(e) => setPriceForm({ ...priceForm, modalPriceInr: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="mp-max" className="block font-medium mb-1">
                    Max (₹/Qtl)
                  </label>
                  <input
                    id="mp-max"
                    type="number"
                    min={1}
                    required
                    value={priceForm.maxPriceInr}
                    onChange={(e) => setPriceForm({ ...priceForm, maxPriceInr: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="mp-date" className="block font-medium mb-1">
                  Quote Date
                </label>
                <input
                  id="mp-date"
                  type="date"
                  required
                  value={priceForm.recordedDate}
                  onChange={(e) => setPriceForm({ ...priceForm, recordedDate: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-[#F8FAF7] dark:bg-[#0D1411] px-3 py-2 font-mono-num"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPriceModalOpen(false)}
                  className="rounded-lg border border-neutral-300 dark:border-neutral-700 px-4 py-2 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPrice}
                  className="rounded-lg bg-[#176B45] px-4 py-2 font-semibold text-white hover:bg-[#125537] disabled:opacity-50"
                >
                  {savingPrice ? 'Saving...' : 'Save Market Price'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
