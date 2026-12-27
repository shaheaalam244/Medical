'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileWarning,
  Package,
  PackageCheck,
  PackageX,
  Pill,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import { apiFetch, formatInr } from '@/lib/api';
import { STALE_TIMES, adminKeys, useAdminContext } from '@/lib/adminQuery';
import { EmptyState, LoadingSkeleton, StatusBadge } from '@/components/admin/AdminUI';
import { MedicineImage } from '@/components/MedicineImage';
import { ReviewStatus } from '@/types/api';

const StockOverviewDonut = dynamic(
  () => import('@/components/admin/StockOverviewDonut').then((m) => m.StockOverviewDonut),
  {
    ssr: false,
    loading: () => (
      <div className="h-[175px] w-full flex items-center justify-center">
        <div className="w-[140px] h-[140px] rounded-full border-[12px] border-[#E2E8E5] animate-pulse" />
      </div>
    ),
  }
);

interface ActionMedItem {
  id: string;
  sku: string;
  medicineName: string;
  imageUrl: string;
  packSize: string;
  unit: string;
  availableQuantity?: number;
  quantity?: number;
  lowStockThreshold?: number;
  nearestExpiry: string | null;
  hasBatches: boolean;
  status: string;
  missingReason?: string;
}

interface ExpiryQueueItem {
  id: string;
  productId: string;
  medicineName: string;
  imageUrl?: string;
  packSize?: string;
  unit?: string;
  batchNo: string;
  quantity: number;
  expiryDate: string;
  isExpired: boolean;
}

interface DashboardPayload {
  metrics: {
    totalMedicines: number;
    inStockCount: number;
    lowStockCount: number;
    outOfStockCount: number;
    expiringBatchesCount: number;
    expiredBatchesCount: number;
    draftCount: number;
    missingPriceCount: number;
    incompleteDetailsCount: number;
    noBatchCount: number;
    activeInventoryVersion: number;
  };
  review: ReviewStatus;
  checklist: {
    hasStoreName: boolean;
    hasLogo: boolean;
    hasAddressAndPhone: boolean;
    hasLocation: boolean;
    hasOpeningHours: boolean;
    hasActiveLicence: boolean;
    hasActivePharmacist: boolean;
    hasPharmacistPhoto: boolean;
    hasInventory: boolean;
    hasReview: boolean;
    isPublished: boolean;
  };
  actionRequired: {
    outOfStock: { count: number; items: ActionMedItem[] };
    lowStock: { count: number; items: ActionMedItem[] };
    expiringSoon: { count: number; items: ExpiryQueueItem[] };
    expired: { count: number; items: ExpiryQueueItem[] };
    incomplete: { count: number; items: ActionMedItem[] };
  };
  recentlyUpdatedMedicines: Array<{
    id: string;
    medicineName: string;
    imageUrl: string;
    sellingPricePaise: number;
    mrpPaise: number;
    availableQuantity: number;
    unit: string;
    updatedAt: string;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    summary: string;
    actor: string;
    createdAt: string;
  }>;
}

type ActionTab = 'outOfStock' | 'lowStock' | 'expiringSoon' | 'expired' | 'incomplete';

function getGreeting(lang: 'en' | 'hi'): string {
  const hour = new Date().getHours();
  if (lang === 'hi') {
    if (hour < 12) return 'सुप्रभात';
    if (hour < 17) return 'नमस्कार';
    return 'शुभ संध्या';
  }
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatRelativeTime(dateInput: string, lang: 'en' | 'hi'): string {
  const diffMs = Date.now() - new Date(dateInput).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return lang === 'hi' ? 'अभी' : 'Just now';
  if (mins < 60) return lang === 'hi' ? `${mins} मिनट पहले` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return lang === 'hi' ? `${hrs} घंटे पहले` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return lang === 'hi' ? `${days} दिन पहले` : `${days}d ago`;
  return new Date(dateInput).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });
}

function formatExpiryMmYy(dateInput: string | null): string {
  if (!dateInput) return '—';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '—';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${mm}/${yy}`;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const ctx = useAdminContext();
  const lang = ctx?.lang ?? 'en';
  const ownerName = ctx?.user?.displayName || 'Store Owner';

  const [selectedTab, setSelectedTab] = useState<ActionTab | null>(null);

  const dashboardQuery = useQuery({
    queryKey: adminKeys.dashboard(),
    queryFn: async ({ signal }) => {
      const res = await apiFetch<DashboardPayload>('/admin/dashboard', { signal });
      if (!res.ok || !res.data) throw new Error(res.error?.message || 'Failed to load dashboard');
      return res.data;
    },
    staleTime: STALE_TIMES.dashboard,
  });

  const data = dashboardQuery.data;

  const autoTab: ActionTab = useMemo(() => {
    if (!data) return 'outOfStock';
    if (data.actionRequired.outOfStock.count > 0) return 'outOfStock';
    if (data.actionRequired.lowStock.count > 0) return 'lowStock';
    if (data.actionRequired.expiringSoon.count > 0) return 'expiringSoon';
    if (data.actionRequired.expired.count > 0) return 'expired';
    if (data.actionRequired.incomplete.count > 0) return 'incomplete';
    return 'outOfStock';
  }, [data]);

  const activeTab = selectedTab ?? autoTab;

  const todayFormatted = new Date().toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  if (dashboardQuery.isLoading) {
    return (
      <div className="space-y-5">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (dashboardQuery.isError || !data) {
    return (
      <EmptyState
        title="Unable to load dashboard"
        description={(dashboardQuery.error as Error)?.message || 'Please check your connection and retry.'}
        action={
          <button
            type="button"
            onClick={() => dashboardQuery.refetch()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#007D69] text-white text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        }
      />
    );
  }

  const m = data.metrics;
  const isPub = data.checklist.isPublished;
  const lastUpdatedText =
    data.review.lastInventoryUpdatedAtIst ||
    data.review.lastReviewedAtIst ||
    (lang === 'hi' ? 'हाल ही में अपडेट' : 'Recently updated');

  const summaryCards = [
    {
      title: lang === 'hi' ? 'कुल दवाइयाँ' : 'Total Medicines',
      val: m.totalMedicines,
      sub: m.draftCount > 0 ? `${m.draftCount} drafts` : 'Active catalog',
      href: '/admin/medicines',
      icon: Pill,
      iconCls: 'bg-[#E5F6F1] text-[#007D69]',
      numCls: 'text-[#007D69]',
      borderCls: 'border-[#E2E8E5]',
    },
    {
      title: lang === 'hi' ? 'उपलब्ध (In Stock)' : 'In Stock',
      val: m.inStockCount,
      sub: 'Healthy levels',
      href: '/admin/stock?filter=in_stock',
      icon: PackageCheck,
      iconCls: 'bg-emerald-50 text-[#15805D]',
      numCls: 'text-[#15805D]',
      borderCls: 'border-[#E2E8E5]',
    },
    {
      title: lang === 'hi' ? 'कम स्टॉक' : 'Low Stock',
      val: m.lowStockCount,
      sub: m.lowStockCount > 0 ? 'Needs restock' : 'All stocked',
      href: '/admin/stock?filter=low_stock',
      icon: AlertTriangle,
      iconCls: 'bg-amber-50 text-[#B7791F]',
      numCls: m.lowStockCount > 0 ? 'text-[#B7791F]' : 'text-[#172B29]',
      borderCls: m.lowStockCount > 0 ? 'border-amber-200' : 'border-[#E2E8E5]',
    },
    {
      title: lang === 'hi' ? 'स्टॉक समाप्त' : 'Out of Stock',
      val: m.outOfStockCount,
      sub: m.outOfStockCount > 0 ? 'Restock required' : 'None out of stock',
      href: '/admin/stock?filter=out_of_stock',
      icon: PackageX,
      iconCls: 'bg-rose-50 text-[#C43D42]',
      numCls: m.outOfStockCount > 0 ? 'text-[#C43D42]' : 'text-[#172B29]',
      borderCls: m.outOfStockCount > 0 ? 'border-rose-200' : 'border-[#E2E8E5]',
    },
    {
      title: lang === 'hi' ? 'जल्द समाप्त' : 'Expiring Soon',
      val: m.expiringBatchesCount,
      sub: 'Within 30 days',
      href: '/admin/expiry-alerts?period=30',
      icon: CalendarClock,
      iconCls: 'bg-orange-50 text-[#C2410C]',
      numCls: m.expiringBatchesCount > 0 ? 'text-[#C2410C]' : 'text-[#172B29]',
      borderCls: m.expiringBatchesCount > 0 ? 'border-orange-200' : 'border-[#E2E8E5]',
    },
    {
      title: lang === 'hi' ? 'एक्सपायर्ड बैच' : 'Expired Batches',
      val: m.expiredBatchesCount,
      sub: m.expiredBatchesCount > 0 ? 'Remove from sale' : 'None expired',
      href: '/admin/expiry-alerts?period=expired',
      icon: AlertCircle,
      iconCls: 'bg-rose-50 text-[#C43D42]',
      numCls: m.expiredBatchesCount > 0 ? 'text-[#C43D42]' : 'text-[#172B29]',
      borderCls: m.expiredBatchesCount > 0 ? 'border-rose-200' : 'border-[#E2E8E5]',
    },
  ];

  const chartData = [
    { name: 'In Stock', value: m.inStockCount, color: '#15805D', filter: 'in_stock' },
    { name: 'Low Stock', value: m.lowStockCount, color: '#D97706', filter: 'low_stock' },
    { name: 'Out of Stock', value: m.outOfStockCount, color: '#DC2626', filter: 'out_of_stock' },
  ];
  const chartTotal = m.inStockCount + m.lowStockCount + m.outOfStockCount;

  const attentionList: Array<{
    key: string;
    icon: React.ComponentType<{ className?: string }>;
    text: string;
    count: number;
    btnLabel: string;
    href: string;
    toneCls: string;
  }> = [];

  if (m.outOfStockCount > 0) {
    attentionList.push({
      key: 'oos',
      icon: PackageX,
      text: `${m.outOfStockCount} medicine${m.outOfStockCount === 1 ? '' : 's'} out of stock`,
      count: m.outOfStockCount,
      btnLabel: 'Manage Stock',
      href: '/admin/stock?filter=out_of_stock',
      toneCls: 'bg-rose-50/70 border-rose-200 text-rose-900',
    });
  }
  if (m.lowStockCount > 0) {
    attentionList.push({
      key: 'low',
      icon: AlertTriangle,
      text: `${m.lowStockCount} medicine${m.lowStockCount === 1 ? '' : 's'} running low`,
      count: m.lowStockCount,
      btnLabel: 'Restock',
      href: '/admin/stock?filter=low_stock',
      toneCls: 'bg-amber-50/70 border-amber-200 text-amber-900',
    });
  }
  if (m.expiringBatchesCount > 0) {
    attentionList.push({
      key: 'expiring',
      icon: CalendarClock,
      text: `${m.expiringBatchesCount} batch${m.expiringBatchesCount === 1 ? '' : 'es'} expiring within 30 days`,
      count: m.expiringBatchesCount,
      btnLabel: 'Review',
      href: '/admin/expiry-alerts?period=30',
      toneCls: 'bg-orange-50/70 border-orange-200 text-orange-900',
    });
  }
  if (m.expiredBatchesCount > 0) {
    attentionList.push({
      key: 'expired',
      icon: AlertCircle,
      text: `${m.expiredBatchesCount} expired batch${m.expiredBatchesCount === 1 ? '' : 'es'} active`,
      count: m.expiredBatchesCount,
      btnLabel: 'Dispose / Return',
      href: '/admin/expiry-alerts?period=expired',
      toneCls: 'bg-rose-50/70 border-rose-200 text-rose-900',
    });
  }
  if (m.missingPriceCount > 0) {
    attentionList.push({
      key: 'price',
      icon: FileWarning,
      text: `${m.missingPriceCount} medicine${m.missingPriceCount === 1 ? '' : 's'} missing prices`,
      count: m.missingPriceCount,
      btnLabel: 'Update Prices',
      href: '/admin/weekly-review?filter=issues',
      toneCls: 'bg-amber-50/70 border-amber-200 text-amber-900',
    });
  }
  if (m.incompleteDetailsCount > 0) {
    attentionList.push({
      key: 'incomplete',
      icon: FileWarning,
      text: `${m.incompleteDetailsCount} incomplete medicine${m.incompleteDetailsCount === 1 ? '' : 's'}`,
      count: m.incompleteDetailsCount,
      btnLabel: 'Complete Details',
      href: '/admin/medicines',
      toneCls: 'bg-slate-50 border-slate-200 text-slate-900',
    });
  }
  if (m.noBatchCount > 0) {
    attentionList.push({
      key: 'nobatch',
      icon: Package,
      text: `${m.noBatchCount} medicine${m.noBatchCount === 1 ? '' : 's'} without batches`,
      count: m.noBatchCount,
      btnLabel: 'Add Batch',
      href: '/admin/stock?filter=out_of_stock',
      toneCls: 'bg-slate-50 border-slate-200 text-slate-900',
    });
  }

  const checklistSteps = [
    {
      done: data.checklist.hasStoreName && data.checklist.hasLogo,
      label: 'Store name & logo',
      href: '/admin/store-profile',
    },
    {
      done: data.checklist.hasAddressAndPhone,
      label: 'Contact & address',
      href: '/admin/store-profile?tab=location',
    },
    {
      done: data.checklist.hasLocation,
      label: 'Map location',
      href: '/admin/store-profile?tab=location',
    },
    {
      done: data.checklist.hasOpeningHours,
      label: 'Opening hours',
      href: '/admin/store-profile?tab=hours',
    },
    {
      done: data.checklist.hasActiveLicence,
      label: 'Drug licences',
      href: '/admin/licences',
    },
    {
      done: data.checklist.hasActivePharmacist,
      label: 'Pharmacist details',
      href: '/admin/pharmacists',
    },
  ];
  const setupCompletedCount = checklistSteps.filter((s) => s.done).length;
  const showSetupBanner = !isPub && setupCompletedCount < checklistSteps.length;

  const actionTabs: Array<{
    key: ActionTab;
    label: string;
    count: number;
    viewAllHref: string;
  }> = [
    {
      key: 'outOfStock',
      label: 'Out of Stock',
      count: data.actionRequired.outOfStock.count,
      viewAllHref: '/admin/stock?filter=out_of_stock',
    },
    {
      key: 'lowStock',
      label: 'Low Stock',
      count: data.actionRequired.lowStock.count,
      viewAllHref: '/admin/stock?filter=low_stock',
    },
    {
      key: 'expiringSoon',
      label: 'Expiring Soon',
      count: data.actionRequired.expiringSoon.count,
      viewAllHref: '/admin/expiry-alerts?period=30',
    },
    {
      key: 'expired',
      label: 'Expired',
      count: data.actionRequired.expired.count,
      viewAllHref: '/admin/expiry-alerts?period=expired',
    },
    {
      key: 'incomplete',
      label: 'Incomplete',
      count: data.actionRequired.incomplete.count,
      viewAllHref: '/admin/medicines',
    },
  ];
  const currentTabMeta = actionTabs.find((t) => t.key === activeTab) || actionTabs[0];

  return (
    <div className="space-y-5">
      {/* Row 1: Dashboard Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] sm:text-[24px] font-bold text-[#172B29] leading-tight">
              {getGreeting(lang)}, {ownerName}
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                isPub ? 'bg-[#D7F5E9] text-[#103C36]' : 'bg-amber-100 text-amber-900'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${isPub ? 'bg-[#15805D]' : 'bg-[#B7791F]'}`}
              />
              {isPub ? 'Website Active' : 'Website Inactive'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#657572] mt-1">
            <span>{todayFormatted}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#007D69]" />
              Last updated: <b className="text-[#172B29] font-medium">{lastUpdatedText}</b>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/admin/medicines/new"
            className="inline-flex items-center gap-1.5 h-[40px] px-4 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-xs font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Medicine</span>
          </Link>
          <Link
            href="/admin/stock"
            className="inline-flex items-center gap-1.5 h-[40px] px-4 rounded-xl border border-[#DCE6E1] bg-white hover:bg-[#F5F7F8] text-[#172B29] text-xs font-semibold transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#007D69]" />
            <span>Manage Stock</span>
          </Link>
          <Link
            href="/admin/medicines/bulk-upload"
            className="inline-flex items-center gap-1.5 h-[40px] px-4 rounded-xl border border-[#DCE6E1] bg-white hover:bg-[#F5F7F8] text-[#172B29] text-xs font-semibold transition-colors"
          >
            <Upload className="w-3.5 h-3.5 text-[#007D69]" />
            <span>Upload Excel</span>
          </Link>
        </div>
      </div>

      {/* Incomplete Store Setup Checklist (only shown when incomplete) */}
      {showSetupBanner && (
        <section className="bg-white border border-[#E2E8E5] rounded-[14px] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-[#172B29]">
              Complete Store Setup ({setupCompletedCount}/{checklistSteps.length})
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              {checklistSteps.map((s) => (
                <Link
                  key={s.label}
                  href={s.href}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border ${
                    s.done
                      ? 'bg-[#E5F6F1]/70 border-[#007D69]/20 text-[#103C36]'
                      : 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                  }`}
                >
                  {s.done ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#007D69]" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  )}
                  <span>{s.label}</span>
                </Link>
              ))}
            </div>
          </div>
          <Link
            href="/admin/settings"
            className="shrink-0 h-[36px] px-3.5 rounded-lg bg-[#083B37] text-white text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-center"
          >
            <span>Website Settings</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </section>
      )}

      {/* Row 2: Six Inventory Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 gap-3.5">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.title}
              href={card.href}
              className={`bg-white border ${card.borderCls} rounded-[14px] p-4 hover:border-[#007D69] hover:shadow-sm transition-all flex flex-col justify-between`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#536563]">{card.title}</span>
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${card.iconCls}`}
                >
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3">
                <p className={`text-[26px] font-bold leading-none tabular-nums ${card.numCls}`}>
                  {card.val}
                </p>
                <p className="text-[11px] text-[#657572] mt-1.5">{card.sub}</p>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Row 3: Stock Overview (40%) + Needs Attention (60%) */}
      <div className="grid grid-cols-1 lg:grid-cols-10 gap-5 items-start">
        {/* Stock Overview Donut */}
        <section className="lg:col-span-4 bg-white border border-[#E2E8E5] rounded-[14px] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[16px] font-bold text-[#172B29]">Stock Overview</h2>
            {m.draftCount > 0 && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                {m.draftCount} drafts
              </span>
            )}
          </div>

          <div className="grid sm:grid-cols-[175px_1fr] gap-4 items-center">
            <StockOverviewDonut
              chartData={chartData}
              chartTotal={chartTotal}
              onSelectFilter={(filter) => router.push(`/admin/stock?filter=${filter}`)}
            />

            <div className="space-y-2.5 text-sm">
              {chartData.map((d) => {
                const pct = chartTotal > 0 ? Math.round((d.value / chartTotal) * 100) : 0;
                return (
                  <Link
                    key={d.name}
                    href={`/admin/stock?filter=${d.filter}`}
                    className="flex items-center justify-between p-1.5 rounded-lg hover:bg-[#F5F8F7] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-[#536563]">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: d.color }}
                      />
                      <span>{d.name}</span>
                    </span>
                    <span className="text-xs font-bold text-[#172B29] tabular-nums">
                      {d.value} <span className="text-[#657572] font-normal">({pct}%)</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* Needs Attention */}
        <section className="lg:col-span-6 bg-white border border-[#E2E8E5] rounded-[14px] p-5">
          <h2 className="text-[16px] font-bold text-[#172B29] mb-3.5">Needs Attention</h2>
          {attentionList.length === 0 ? (
            <div className="flex items-center gap-3 p-4 rounded-xl bg-[#E5F6F1]/70 border border-[#007D69]/20 text-sm text-[#103C36]">
              <CheckCircle2 className="w-5 h-5 text-[#007D69] shrink-0" />
              <span className="font-medium">
                All inventory levels, prices, and batch expiries look healthy.
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              {attentionList.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.key}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border ${item.toneCls}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="text-xs sm:text-sm font-semibold truncate">{item.text}</span>
                    </div>
                    <Link
                      href={item.href}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-white border border-black/10 hover:bg-black/5 text-xs font-bold text-[#172B29] transition-colors"
                    >
                      {item.btnLabel}
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Row 4: Medicines Requiring Action (Tabbed Table) */}
      <section className="bg-white border border-[#E2E8E5] rounded-[14px] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8E5] flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[16px] font-bold text-[#172B29]">Medicines Requiring Action</h2>
          <Link
            href={currentTabMeta.viewAllHref}
            className="text-xs font-semibold text-[#007D69] hover:underline inline-flex items-center gap-1"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="px-5 pt-3 border-b border-[#E2E8E5] flex flex-wrap gap-2">
          {actionTabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setSelectedTab(tab.key)}
                className={`pb-2.5 px-2 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
                  active
                    ? 'border-[#007D69] text-[#007D69]'
                    : 'border-transparent text-[#657572] hover:text-[#172B29]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    active ? 'bg-[#D7F5E9] text-[#103C36]' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="overflow-x-auto">
          {(activeTab === 'expiringSoon' || activeTab === 'expired') ? (
            (activeTab === 'expiringSoon'
              ? data.actionRequired.expiringSoon.items
              : data.actionRequired.expired.items
            ).length === 0 ? (
              <p className="p-6 text-sm text-[#657572]">No batches in this category.</p>
            ) : (
              <table className="w-full text-left text-sm border-collapse">
                <thead className="bg-[#F5F8F7] text-xs font-semibold text-[#586B66] border-b border-[#E2E8E5]">
                  <tr>
                    <th className="py-3 px-5">Medicine</th>
                    <th className="py-3 px-3">Pack Size</th>
                    <th className="py-3 px-3 text-right">Available Stock</th>
                    <th className="py-3 px-3">Expiry</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E5]">
                  {(activeTab === 'expiringSoon'
                    ? data.actionRequired.expiringSoon.items
                    : data.actionRequired.expired.items
                  ).map((b) => (
                    <tr key={b.id} className="hover:bg-[#F5FAF8]">
                      <td className="py-2.5 px-5">
                          <div className="flex items-center gap-2.5">
                            <MedicineImage
                              variant="thumb"
                              size={36}
                              imageUrl={b.imageUrl}
                              medicineName={b.medicineName}
                              packSize={b.packSize}
                              unit={b.unit}
                            />
                          <div>
                            <p className="font-semibold text-[#172B29]">{b.medicineName}</p>
                            <p className="text-[11px] text-[#657572] font-mono">Batch {b.batchNo}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[#536563]">{b.packSize || '—'}</td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                        {b.quantity} {b.unit || 'units'}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-mono text-[#536563]">
                        {formatExpiryMmYy(b.expiryDate)}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusBadge tone={b.isExpired ? 'danger' : 'warning'}>
                          {b.isExpired ? 'Expired' : 'Expiring Soon'}
                        </StatusBadge>
                      </td>
                      <td className="py-2.5 px-5 text-right">
                        <Link
                          href={`/admin/expiry-alerts?period=${b.isExpired ? 'expired' : '30'}`}
                          className="inline-flex items-center h-[32px] px-3 rounded-lg border border-[#DCE6E1] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29]"
                        >
                          View Batch
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : (
            (() => {
              const rows =
                activeTab === 'outOfStock'
                  ? data.actionRequired.outOfStock.items
                  : activeTab === 'lowStock'
                    ? data.actionRequired.lowStock.items
                    : data.actionRequired.incomplete.items;
              if (rows.length === 0) {
                return <p className="p-6 text-sm text-[#657572]">No medicines in this category.</p>;
              }
              return (
                <table className="w-full text-left text-sm border-collapse">
                  <thead className="bg-[#F5F8F7] text-xs font-semibold text-[#586B66] border-b border-[#E2E8E5]">
                    <tr>
                      <th className="py-3 px-5">Medicine</th>
                      <th className="py-3 px-3">Pack Size</th>
                      <th className="py-3 px-3 text-right">Available Stock</th>
                      <th className="py-3 px-3">Expiry</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8E5]">
                    {rows.map((item) => {
                      const qty =
                        typeof item.quantity === 'number'
                          ? item.quantity
                          : item.availableQuantity ?? 0;
                      return (
                        <tr key={item.id} className="hover:bg-[#F5FAF8]">
                          <td className="py-2.5 px-5">
                            <div className="flex items-center gap-2.5">
                              <MedicineImage
                                variant="thumb"
                                size={36}
                                imageUrl={item.imageUrl}
                                medicineName={item.medicineName}
                                packSize={item.packSize}
                                unit={item.unit}
                              />
                              <div>
                                <p className="font-semibold text-[#172B29]">{item.medicineName}</p>
                                <p className="text-[11px] text-[#657572]">
                                  {item.missingReason || item.sku}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-xs text-[#536563]">
                            {item.packSize || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                            {qty} {item.unit}
                          </td>
                          <td className="py-2.5 px-3 text-xs font-mono text-[#536563]">
                            {formatExpiryMmYy(item.nearestExpiry)}
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusBadge
                              tone={
                                activeTab === 'outOfStock'
                                  ? 'danger'
                                  : activeTab === 'lowStock'
                                    ? 'warning'
                                    : 'neutral'
                              }
                            >
                              {activeTab === 'outOfStock'
                                ? 'Out of Stock'
                                : activeTab === 'lowStock'
                                  ? 'Low Stock'
                                  : item.status}
                            </StatusBadge>
                          </td>
                          <td className="py-2.5 px-5 text-right">
                            {activeTab === 'incomplete' ? (
                              <Link
                                href={`/admin/medicines/${item.id}/edit`}
                                className="inline-flex items-center h-[32px] px-3 rounded-lg bg-[#007D69] hover:bg-[#006653] text-white text-xs font-semibold"
                              >
                                Edit Medicine
                              </Link>
                            ) : (
                              <Link
                                href={`/admin/stock?q=${encodeURIComponent(item.sku)}`}
                                className="inline-flex items-center h-[32px] px-3 rounded-lg bg-[#007D69] hover:bg-[#006653] text-white text-xs font-semibold"
                              >
                                {item.hasBatches ? 'Manage Stock' : 'Add Stock'}
                              </Link>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              );
            })()
          )}
        </div>
      </section>

      {/* Row 5: Recently Updated Medicines (60%) + Recent Activity (40%) */}
      <div className="grid grid-cols-1 lg:grid-cols-10 gap-5 items-start">
        <section className="lg:col-span-6 bg-white border border-[#E2E8E5] rounded-[14px] p-5">
          <div className="flex items-center justify-between mb-3.5">
            <h2 className="text-[16px] font-bold text-[#172B29]">Recently Updated Medicines</h2>
            <Link
              href="/admin/medicines"
              className="text-xs font-semibold text-[#007D69] hover:underline"
            >
              View All Medicines
            </Link>
          </div>
          {data.recentlyUpdatedMedicines.length === 0 ? (
            <p className="text-sm text-[#657572]">No medicines added yet.</p>
          ) : (
            <div className="divide-y divide-[#E2E8E5]">
              {data.recentlyUpdatedMedicines.map((med) => (
                <div key={med.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <MedicineImage
                      variant="thumb"
                      size={40}
                      imageUrl={med.imageUrl}
                      medicineName={med.medicineName}
                      unit={med.unit}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#172B29] truncate">
                        {med.medicineName}
                      </p>
                      <p className="text-xs text-[#657572]">
                        {med.sellingPricePaise > 0 ? formatInr(med.sellingPricePaise) : 'Price not set'}{' '}
                        · {med.availableQuantity} {med.unit} · {formatRelativeTime(med.updatedAt, lang)}
                      </p>
                    </div>
                  </div>
                  <Link
                    href={`/admin/medicines/${med.id}/edit`}
                    className="shrink-0 h-[32px] px-3 rounded-lg border border-[#DCE6E1] hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29] inline-flex items-center"
                  >
                    Edit
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-4 bg-white border border-[#E2E8E5] rounded-[14px] p-5">
          <div className="flex items-center justify-between mb-3.5">
            <h2 className="text-[16px] font-bold text-[#172B29]">Recent Activity</h2>
            <Link
              href="/admin/activity-log"
              className="text-xs font-semibold text-[#007D69] hover:underline"
            >
              History
            </Link>
          </div>
          {data.recentActivity.length === 0 ? (
            <p className="text-sm text-[#657572]">No recent changes recorded.</p>
          ) : (
            <ol className="relative border-l border-[#E2E8E5] ml-2 space-y-4">
              {data.recentActivity.map((ev) => (
                <li key={ev.id} className="pl-4 relative">
                  <span className="w-2 h-2 rounded-full bg-[#007D69] absolute -left-[4.5px] top-1.5" />
                  <p className="text-xs font-semibold text-[#172B29] leading-snug">{ev.summary}</p>
                  <p className="text-[11px] text-[#657572] mt-0.5">
                    {formatRelativeTime(ev.createdAt, lang)} · {ev.actor}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
