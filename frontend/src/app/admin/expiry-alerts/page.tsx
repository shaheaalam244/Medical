'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CalendarClock,
  CalendarDays,
  Clock,
  Download,
  ExternalLink,
  IndianRupee,
  MoreVertical,
  Pill,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, formatInr } from '@/lib/api';
import { STALE_TIMES, adminKeys, useAdminContext } from '@/lib/adminQuery';
import {
  AdminPageContainer,
  EmptyState,
  FormField,
  LoadingSkeleton,
  SelectInput,
  StatusBadge,
  TextInput,
} from '@/components/admin/AdminUI';

interface ExpiryBatchRow {
  id: string;
  productId: string;
  medicineName: string;
  strength: string;
  salt: string;
  manufacturer: string;
  imageUrl: string;
  sku: string;
  packSize: string;
  unit: string;
  categorySlug: string;
  supplierName: string;
  batchNo: string;
  mfgDate: string | null;
  expiryDate: string;
  quantity: number;
  status: string;
  version: number;
  daysRemaining: number;
  isExpired: boolean;
  sellingPricePaise: number;
  purchasePricePaise?: number;
  stockValuePaise?: number;
}

interface ExpirySummary {
  expiredCount: number;
  within7Count: number;
  within30Count: number;
  within90Count: number;
  valuationIncomplete: boolean;
  canViewFinancials: boolean;
  stockAtRiskPaise?: number;
  expiredStockValuePaise?: number;
}

interface ExpiryResponse {
  items: ExpiryBatchRow[];
  nearestUpcoming: ExpiryBatchRow[];
  suppliers: string[];
  lastCheckedAt: string;
  summary: ExpirySummary;
}

interface BatchDetailPayload {
  batch: ExpiryBatchRow & {
    purchasePricePaise?: number;
    stockValuePaise?: number;
  };
  movements: {
    id: string;
    delta: number;
    previousQuantity: number;
    newQuantity: number;
    reason: string;
    referenceType: string;
    performedBy: string;
    createdAt: string;
  }[];
  returns: {
    id: string;
    supplierName: string;
    returnQuantity: number;
    returnDate: string;
    returnReason: string;
    expectedCreditPaise: number;
    actualCreditPaise: number;
    status: string;
  }[];
}

interface AlertSettings {
  enabled: boolean;
  intervals: number[];
  dashboardAlerts: boolean;
  emailAlerts: boolean;
  recipients: string;
  defaultFilter: string;
  dailySummary: boolean;
}

const COPY = {
  en: {
    lastChecked: 'Last checked:',
    downloadReport: 'Download Report',
    alertSettings: 'Alert Settings',
    cardExpired: 'Expired',
    card7: 'Within 7 Days',
    card30: 'Within 30 Days',
    card90: 'Within 90 Days',
    cardRisk: 'Stock at Risk (90d)',
    expiredVal: 'Expired value:',
    incompleteVal: 'Incomplete valuation (missing purchase price)',
    searchPlaceholder: 'Search medicine, SKU or batch number...',
    clearFilters: 'Clear filters',
    exportBtn: 'Export',
    colMedicine: 'Medicine',
    colBatch: 'Batch number',
    colQty: 'Available quantity',
    colExpiry: 'Expiry date',
    colDays: 'Days remaining',
    colValue: 'Stock value',
    colStatus: 'Status',
    colActions: 'Actions',
    manage: 'Manage',
    noUpcomingTitle: 'No upcoming expiries',
    noUpcomingDesc: (label: string) => `No batches are expiring within ${label}.`,
    viewNext90: 'View next 90 days',
    viewAllBatches: 'View all batches',
    nextUpcomingTitle: 'Next upcoming expiries',
    outsideFilterNote: 'Outside the selected filter window',
    noSearchTitle: 'No matching batches found',
    noSearchDesc: 'Try adjusting your search or clearing active filters.',
  },
  hi: {
    lastChecked: 'अंतिम जांच:',
    downloadReport: 'रिपोर्ट डाउनलोड करें',
    alertSettings: 'अलर्ट सेटिंग्स',
    cardExpired: 'एक्सपायर हो चुके',
    card7: '7 दिनों में',
    card30: '30 दिनों में',
    card90: '90 दिनों में',
    cardRisk: 'जोखिम वाला स्टॉक (90 दिन)',
    expiredVal: 'एक्सपायर स्टॉक मूल्य:',
    incompleteVal: 'अधूरा मूल्यांकन (खरीद मूल्य अनुपस्थित)',
    searchPlaceholder: 'दवा, SKU या बैच नंबर खोजें...',
    clearFilters: 'फ़िल्टर हटाएँ',
    exportBtn: 'निर्यात',
    colMedicine: 'दवा',
    colBatch: 'बैच नंबर',
    colQty: 'उपलब्ध मात्रा',
    colExpiry: 'एक्सपायरी तिथि',
    colDays: 'शेष दिन',
    colValue: 'स्टॉक मूल्य',
    colStatus: 'स्थिति',
    colActions: 'कार्रवाई',
    manage: 'प्रबंधित करें',
    noUpcomingTitle: 'कोई आगामी एक्सपायरी नहीं',
    noUpcomingDesc: (label: string) => `${label} के भीतर कोई बैच एक्सपायर नहीं हो रहा है।`,
    viewNext90: 'अगले 90 दिन देखें',
    viewAllBatches: 'सभी बैच देखें',
    nextUpcomingTitle: 'आगामी एक्सपायरी बैच',
    outsideFilterNote: 'चयनित फ़िल्टर से बाहर के निकटतम बैच',
    noSearchTitle: 'कोई मेल खाने वाला बैच नहीं मिला',
    noSearchDesc: 'अपनी खोज बदलें या फ़िल्टर हटाएँ।',
  },
} as const;

function formatDaysText(daysRemaining: number, isExpired: boolean): string {
  if (isExpired || daysRemaining < 0) {
    const abs = Math.abs(daysRemaining);
    return abs === 0 ? 'Expired today' : `Expired ${abs} day${abs === 1 ? '' : 's'} ago`;
  }
  if (daysRemaining === 0) return 'Expires today';
  return `${daysRemaining} day${daysRemaining === 1 ? '' : 's'} left`;
}

function ExpiryAlertsContent() {
  const ctx = useAdminContext();
  const lang = ctx?.lang ?? 'en';
  const t = COPY[lang];

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const period = searchParams.get('period') || '30';
  const startDate = searchParams.get('startDate') || '';
  const endDate = searchParams.get('endDate') || '';
  const category = searchParams.get('category') || '';
  const supplier = searchParams.get('supplier') || '';
  const batchStatus = searchParams.get('batchStatus') || 'active';
  const urlQ = searchParams.get('q') || '';
  const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
  const limit = [20, 50, 100].includes(Number(searchParams.get('limit')))
    ? Number(searchParams.get('limit'))
    : 20;

  const [searchInput, setSearchInput] = useState(urlQ);
  const [debouncedQ, setDebouncedQ] = useState(urlQ);
  const [reportMenuOpen, setReportMenuOpen] = useState(false);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(
    searchParams.get('batchId') || null
  );
  const [drawerTab, setDrawerTab] = useState<'overview' | 'edit' | 'return' | 'dispose'>('overview');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Drawer form states
  const [editBatchForm, setEditBatchForm] = useState({
    batchNo: '',
    supplierName: '',
    expiryDate: '',
    quantity: '',
    status: 'active',
    reason: 'Batch correction',
  });
  const [returnForm, setReturnForm] = useState({
    supplierName: '',
    returnQuantity: '1',
    returnReason: 'Near expiry / expired',
    expectedCreditRupees: '0',
    referenceNumber: '',
    notes: '',
    status: 'return_pending',
  });
  const [disposeReason, setDisposeReason] = useState('Expired stock safely disposed');
  const [alertSettings, setAlertSettings] = useState<AlertSettings | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setSearchInput(urlQ);
      setDebouncedQ(urlQ);
    });
  }, [urlQ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveBatchId(null);
        setSettingsOpen(false);
        setReportMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const updateUrl = (updates: Record<string, string | number | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v === null || v === '' || (k === 'page' && v === 1)) {
        params.delete(k);
      } else {
        params.set(k, String(v));
      }
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      if (debouncedQ !== searchInput) {
        setDebouncedQ(searchInput);
        updateUrl({ q: searchInput.trim() || null, page: 1 });
      }
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const categoriesQuery = useQuery({
    queryKey: adminKeys.categories(),
    queryFn: async ({ signal }) => {
      const res = await apiFetch<{ items: { slug: string; name: string }[] }>('/admin/categories', {
        signal,
      });
      return res.ok && res.data ? res.data.items : [];
    },
    staleTime: STALE_TIMES.categories,
  });

  const expiryQuery = useQuery({
    queryKey: adminKeys.expiryAlerts({
      period,
      startDate,
      endDate,
      category,
      supplier,
      batchStatus,
      q: debouncedQ,
      page,
      limit,
    }),
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        period,
        batchStatus,
        page: String(page),
        limit: String(limit),
      });
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      if (category) params.set('category', category);
      if (supplier) params.set('supplier', supplier);
      if (debouncedQ.trim()) params.set('q', debouncedQ.trim());

      const res = await apiFetch<ExpiryResponse>(`/admin/expiry-alerts?${params.toString()}`, {
        signal,
      });
      if (!res.ok || !res.data) throw new Error(res.error?.message || 'Failed to load expiry alerts');
      return {
        ...res.data,
        meta: res.meta || { page, limit, total: 0, totalPages: 1 },
      };
    },
    staleTime: STALE_TIMES.inventory,
    placeholderData: (prev) => prev,
  });

  const batchDetailQuery = useQuery({
    queryKey: ['admin', 'expiry-batch-detail', activeBatchId],
    queryFn: async ({ signal }) => {
      const res = await apiFetch<BatchDetailPayload>(`/admin/expiry-alerts/batch/${activeBatchId}`, {
        signal,
      });
      if (!res.ok || !res.data) throw new Error(res.error?.message || 'Failed to load batch');
      return res.data;
    },
    enabled: Boolean(activeBatchId),
  });

  const settingsQuery = useQuery({
    queryKey: ['admin', 'expiry-alert-settings'],
    queryFn: async ({ signal }) => {
      const res = await apiFetch<{ settings: AlertSettings }>('/admin/expiry-alerts/settings', {
        signal,
      });
      return res.data?.settings || null;
    },
    enabled: settingsOpen,
  });

  useEffect(() => {
    if (batchDetailQuery.data?.batch) {
      const b = batchDetailQuery.data.batch;
      queueMicrotask(() => {
        setEditBatchForm({
          batchNo: b.batchNo,
          supplierName: b.supplierName || '',
          expiryDate: b.expiryDate ? new Date(b.expiryDate).toISOString().slice(0, 10) : '',
          quantity: String(b.quantity),
          status: b.status,
          reason: 'Batch correction',
        });
        setReturnForm((p) => ({
          ...p,
          supplierName: b.supplierName || b.manufacturer || '',
          returnQuantity: String(Math.max(1, b.quantity)),
        }));
      });
    }
  }, [batchDetailQuery.data?.batch]);

  useEffect(() => {
    if (settingsQuery.data) {
      queueMicrotask(() => setAlertSettings(settingsQuery.data));
    }
  }, [settingsQuery.data]);

  const invalidateExpiry = () => {
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'expiry-alerts'] });
    queryClient.invalidateQueries({ queryKey: ['admin', 'expiry-batch-detail'] });
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'stock'] });
    queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
    queryClient.invalidateQueries({ queryKey: adminKeys.notifications() });
  };

  const updateBatchMutation = useMutation({
    mutationFn: async () => {
      if (!activeBatchId || !batchDetailQuery.data?.batch) return;
      const res = await apiFetch(`/admin/expiry-alerts/batch/${activeBatchId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          batchNo: editBatchForm.batchNo,
          supplierName: editBatchForm.supplierName,
          expiryDate: editBatchForm.expiryDate,
          quantity: Number.parseInt(editBatchForm.quantity, 10) || 0,
          status: editBatchForm.status,
          reason: editBatchForm.reason,
          version: batchDetailQuery.data.batch.version,
        }),
      });
      if (!res.ok) throw new Error(res.error?.message || 'Failed to update batch');
    },
    onSuccess: () => {
      setToast({ type: 'ok', text: 'Batch details updated.' });
      setDrawerTab('overview');
      invalidateExpiry();
    },
    onError: (e: Error) => setToast({ type: 'err', text: e.message }),
  });

  const quarantineMutation = useMutation({
    mutationFn: async (batch: { id: string; version: number }) => {
      const res = await apiFetch(`/admin/expiry-alerts/batch/${batch.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'quarantined', version: batch.version }),
      });
      if (!res.ok) throw new Error(res.error?.message || 'Failed to quarantine batch');
    },
    onSuccess: () => {
      setToast({ type: 'ok', text: 'Batch quarantined and excluded from saleable stock.' });
      invalidateExpiry();
    },
    onError: (e: Error) => setToast({ type: 'err', text: e.message }),
  });

  const supplierReturnMutation = useMutation({
    mutationFn: async () => {
      if (!activeBatchId) return;
      const res = await apiFetch('/admin/expiry-alerts/supplier-returns', {
        method: 'POST',
        body: JSON.stringify({
          batchId: activeBatchId,
          supplierName: returnForm.supplierName,
          returnQuantity: Number.parseInt(returnForm.returnQuantity, 10) || 1,
          returnReason: returnForm.returnReason,
          expectedCreditPaise: Math.round(Number(returnForm.expectedCreditRupees || '0') * 100),
          referenceNumber: returnForm.referenceNumber,
          notes: returnForm.notes,
          status: returnForm.status,
        }),
      });
      if (!res.ok) throw new Error(res.error?.message || 'Failed to record supplier return');
    },
    onSuccess: () => {
      setToast({ type: 'ok', text: 'Supplier return recorded and stock adjusted.' });
      setDrawerTab('overview');
      invalidateExpiry();
    },
    onError: (e: Error) => setToast({ type: 'err', text: e.message }),
  });

  const disposeMutation = useMutation({
    mutationFn: async () => {
      if (!activeBatchId) return;
      const res = await apiFetch(`/admin/expiry-alerts/batch/${activeBatchId}/dispose`, {
        method: 'POST',
        body: JSON.stringify({ reason: disposeReason }),
      });
      if (!res.ok) throw new Error(res.error?.message || 'Failed to record disposal');
    },
    onSuccess: () => {
      setToast({ type: 'ok', text: 'Batch disposal recorded.' });
      setActiveBatchId(null);
      invalidateExpiry();
    },
    onError: (e: Error) => setToast({ type: 'err', text: e.message }),
  });

  const saveSettingsMutation = useMutation({
    mutationFn: async () => {
      if (!alertSettings) return;
      const res = await apiFetch('/admin/expiry-alerts/settings', {
        method: 'PUT',
        body: JSON.stringify(alertSettings),
      });
      if (!res.ok) throw new Error(res.error?.message || 'Failed to save settings');
    },
    onSuccess: () => {
      setToast({ type: 'ok', text: 'Expiry alert settings saved.' });
      setSettingsOpen(false);
    },
  });

  const data = expiryQuery.data;
  const summary = data?.summary;
  const items = data?.items || [];
  const nearestUpcoming = data?.nearestUpcoming || [];
  const meta = data?.meta || { page: 1, limit: 20, total: 0, totalPages: 1 };
  const hasFilters = Boolean(
    debouncedQ.trim() || category || supplier || batchStatus !== 'active' || period !== '30'
  );

  const periodLabel =
    period === 'expired'
      ? 'expired batches'
      : period === '7'
        ? 'the next 7 days'
        : period === '15'
          ? 'the next 15 days'
          : period === '30'
            ? 'the next 30 days'
            : period === '60'
              ? 'the next 60 days'
              : period === '90'
                ? 'the next 90 days'
                : 'the selected period';

  return (
    <AdminPageContainer variant="full" className="space-y-5">
      {/* 1. Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[#657572]">
          <span>
            {t.lastChecked}{' '}
            <b className="text-[#172B29]">
              {data?.lastCheckedAt
                ? new Date(data.lastCheckedAt).toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '—'}
            </b>
          </span>
          <button
            type="button"
            onClick={() => expiryQuery.refetch()}
            title="Refresh expiry alerts"
            className="p-1.5 rounded-lg border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-[#007D69]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${expiryQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={() => setReportMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 h-[40px] px-3.5 rounded-xl border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29]"
            >
              <Download className="w-4 h-4 text-[#007D69]" />
              <span>{t.downloadReport}</span>
            </button>
            {reportMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-52 bg-white border border-[#E2E9E6] rounded-xl shadow-lg py-1.5 z-30 text-xs">
                {[
                  { label: 'Upcoming Expiry (PDF)', href: '/api/v1/admin/expiry-alerts/report?format=pdf&reportType=upcoming' },
                  { label: 'Expired Batches (PDF)', href: '/api/v1/admin/expiry-alerts/report?format=pdf&reportType=expired' },
                  { label: 'Stock at Risk (Excel)', href: '/api/v1/admin/expiry-alerts/report?format=excel&reportType=at_risk' },
                  { label: 'Supplier Returns (Excel)', href: '/api/v1/admin/expiry-alerts/report?format=excel&reportType=returns' },
                  { label: 'Disposal History (Excel)', href: '/api/v1/admin/expiry-alerts/report?format=excel&reportType=disposals' },
                  { label: 'Export Current CSV', href: '/api/v1/admin/expiry-alerts/report?format=csv&reportType=upcoming' },
                ].map((r) => (
                  <a
                    key={r.label}
                    href={r.href}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setReportMenuOpen(false)}
                    className="block px-3.5 py-2 hover:bg-[#F5F7F8] text-[#172B29]"
                  >
                    {r.label}
                  </a>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 h-[40px] px-3.5 rounded-xl border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29]"
          >
            <Settings className="w-4 h-4 text-[#007D69]" />
            <span>{t.alertSettings}</span>
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            toast.type === 'ok'
              ? 'bg-[#D7F5E9] border-[#007D69]/20 text-[#103C36]'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2. Five Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <button
          type="button"
          onClick={() => updateUrl({ period: 'expired', page: 1 })}
          className={`text-left bg-white border rounded-[14px] p-4 transition-colors ${
            period === 'expired' ? 'border-[#C43D42] ring-1 ring-[#C43D42]/20' : 'border-[#E2E9E6] hover:border-[#C43D42]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#536563]">{t.cardExpired}</span>
            <span className="w-8 h-8 rounded-lg bg-rose-100 text-[#C43D42] flex items-center justify-center">
              <AlertCircle className="w-4 h-4" />
            </span>
          </div>
          <p className="text-[26px] font-bold text-[#C43D42] mt-2 tabular-nums">
            {summary?.expiredCount ?? 0}
          </p>
        </button>

        <button
          type="button"
          onClick={() => updateUrl({ period: '7', page: 1 })}
          className={`text-left bg-white border rounded-[14px] p-4 transition-colors ${
            period === '7' ? 'border-orange-500 ring-1 ring-orange-200' : 'border-[#E2E9E6] hover:border-orange-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#536563]">{t.card7}</span>
            <span className="w-8 h-8 rounded-lg bg-orange-100 text-orange-700 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <p className="text-[26px] font-bold text-orange-700 mt-2 tabular-nums">
            {summary?.within7Count ?? 0}
          </p>
        </button>

        <button
          type="button"
          onClick={() => updateUrl({ period: '30', page: 1 })}
          className={`text-left bg-white border rounded-[14px] p-4 transition-colors ${
            period === '30' ? 'border-[#B7791F] ring-1 ring-amber-200' : 'border-[#E2E9E6] hover:border-[#B7791F]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#536563]">{t.card30}</span>
            <span className="w-8 h-8 rounded-lg bg-amber-100 text-[#B7791F] flex items-center justify-center">
              <CalendarClock className="w-4 h-4" />
            </span>
          </div>
          <p className="text-[26px] font-bold text-[#B7791F] mt-2 tabular-nums">
            {summary?.within30Count ?? 0}
          </p>
        </button>

        <button
          type="button"
          onClick={() => updateUrl({ period: '90', page: 1 })}
          className={`text-left bg-white border rounded-[14px] p-4 transition-colors ${
            period === '90' ? 'border-[#007D69] ring-1 ring-[#007D69]/20' : 'border-[#E2E9E6] hover:border-[#007D69]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#536563]">{t.card90}</span>
            <span className="w-8 h-8 rounded-lg bg-[#D7F5E9] text-[#007D69] flex items-center justify-center">
              <CalendarDays className="w-4 h-4" />
            </span>
          </div>
          <p className="text-[26px] font-bold text-[#007D69] mt-2 tabular-nums">
            {summary?.within90Count ?? 0}
          </p>
        </button>

        <button
          type="button"
          onClick={() => updateUrl({ period: '90', page: 1 })}
          className="col-span-2 md:col-span-1 text-left bg-white border border-[#E2E9E6] hover:border-[#103C36] rounded-[14px] p-4 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#536563]">{t.cardRisk}</span>
            <span className="w-8 h-8 rounded-lg bg-[#E5F6F1] text-[#103C36] flex items-center justify-center">
              <IndianRupee className="w-4 h-4" />
            </span>
          </div>
          {summary?.canViewFinancials ? (
            <div className="mt-1.5">
              <p className="text-[22px] font-bold text-[#103C36] tabular-nums">
                {formatInr(summary.stockAtRiskPaise || 0)}
              </p>
              <p className="text-[11px] text-[#657572]">
                {t.expiredVal} {formatInr(summary.expiredStockValuePaise || 0)}
              </p>
              {summary.valuationIncomplete && (
                <p className="text-[10px] text-[#B7791F] mt-0.5">{t.incompleteVal}</p>
              )}
            </div>
          ) : (
            <p className="text-xs text-[#657572] mt-3">Authorised managers only</p>
          )}
        </button>
      </div>

      {/* 3. Compact Single-Row Filter Toolbar */}
      <div className="bg-white border border-[#E2E9E6] rounded-[14px] p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#657572] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className="w-full h-[40px] pl-9 pr-8 rounded-xl border border-[#DCE6E1] text-sm bg-white focus:outline-none focus:border-[#007D69]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedQ('');
                  updateUrl({ q: null, page: 1 });
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#657572]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={period}
            onChange={(e) => updateUrl({ period: e.target.value, page: 1 })}
            aria-label="Expiry period"
            className="h-[40px] px-3 rounded-xl border border-[#DCE6E1] text-xs font-medium bg-white text-[#172B29]"
          >
            <option value="upcoming">All upcoming</option>
            <option value="expired">Expired</option>
            <option value="7">Next 7 days</option>
            <option value="15">Next 15 days</option>
            <option value="30">Next 30 days</option>
            <option value="60">Next 60 days</option>
            <option value="90">Next 90 days</option>
            <option value="custom">Custom date range</option>
            <option value="all">All batches</option>
          </select>

          {period === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={startDate}
                onChange={(e) => updateUrl({ startDate: e.target.value || null, page: 1 })}
                className="h-[40px] px-2.5 rounded-xl border border-[#DCE6E1] text-xs"
              />
              <input
                type="date"
                value={endDate}
                onChange={(e) => updateUrl({ endDate: e.target.value || null, page: 1 })}
                className="h-[40px] px-2.5 rounded-xl border border-[#DCE6E1] text-xs"
              />
            </div>
          )}

          <select
            value={category}
            onChange={(e) => updateUrl({ category: e.target.value || null, page: 1 })}
            aria-label="Filter by category"
            className="h-[40px] px-3 rounded-xl border border-[#DCE6E1] text-xs font-medium bg-white text-[#172B29]"
          >
            <option value="">All categories</option>
            {(categoriesQuery.data || []).map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={supplier}
            onChange={(e) => updateUrl({ supplier: e.target.value || null, page: 1 })}
            aria-label="Filter by supplier"
            className="h-[40px] px-3 rounded-xl border border-[#DCE6E1] text-xs font-medium bg-white text-[#172B29]"
          >
            <option value="">All suppliers</option>
            {(data?.suppliers || []).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={batchStatus}
            onChange={(e) => updateUrl({ batchStatus: e.target.value, page: 1 })}
            aria-label="Filter by batch status"
            className="h-[40px] px-3 rounded-xl border border-[#DCE6E1] text-xs font-medium bg-white text-[#172B29]"
          >
            <option value="active">Active</option>
            <option value="quarantined">Quarantined</option>
            <option value="recalled">Recalled</option>
            <option value="disposed">Disposed</option>
            <option value="all">All statuses</option>
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedQ('');
                updateUrl({
                  q: null,
                  category: null,
                  supplier: null,
                  batchStatus: null,
                  period: '30',
                  startDate: null,
                  endDate: null,
                  page: 1,
                });
              }}
              className="text-xs font-semibold text-[#007D69] hover:underline px-2"
            >
              {t.clearFilters}
            </button>
          )}

          <a
            href={`/api/v1/admin/expiry-alerts/report?format=csv&reportType=${period === 'expired' ? 'expired' : 'upcoming'}`}
            target="_blank"
            rel="noreferrer"
            className="h-[40px] px-3.5 rounded-xl border border-[#DCE6E1] bg-[#F5F7F8] hover:bg-white text-xs font-semibold text-[#172B29] inline-flex items-center gap-1.5 ml-auto"
          >
            <Download className="w-3.5 h-3.5 text-[#007D69]" />
            <span>{t.exportBtn}</span>
          </a>
        </div>
      </div>

      {/* 4. Table / Mobile Cards / Compact Positive Empty State */}
      {expiryQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : expiryQuery.isError ? (
        <EmptyState
          title="Unable to load expiry alerts"
          description={(expiryQuery.error as Error)?.message || 'Please retry.'}
          action={
            <button
              type="button"
              onClick={() => expiryQuery.refetch()}
              className="px-4 py-2 rounded-xl bg-[#007D69] text-white text-xs font-semibold"
            >
              Retry
            </button>
          }
        />
      ) : items.length === 0 ? (
        debouncedQ.trim() ? (
          <EmptyState
            icon={Search}
            title={t.noSearchTitle}
            description={t.noSearchDesc}
            action={
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedQ('');
                  updateUrl({ q: null, page: 1 });
                }}
                className="px-4 py-2 rounded-xl border border-[#E2E9E6] text-xs font-semibold text-[#172B29]"
              >
                {t.clearFilters}
              </button>
            }
          />
        ) : (
          <div className="space-y-4">
            <div className="bg-white border border-[#E2E9E6] rounded-[14px] p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-[#E5F6F1] text-[#007D69] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#172B29]">{t.noUpcomingTitle}</h3>
                  <p className="text-xs text-[#657572]">{t.noUpcomingDesc(periodLabel)}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {period !== '90' && (
                  <button
                    type="button"
                    onClick={() => updateUrl({ period: '90', page: 1 })}
                    className="h-[38px] px-3.5 rounded-xl bg-[#007D69] text-white text-xs font-semibold"
                  >
                    {t.viewNext90}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => updateUrl({ period: 'all', page: 1 })}
                  className="h-[38px] px-3.5 rounded-xl border border-[#E2E9E6] text-xs font-semibold text-[#172B29] hover:bg-[#F5F7F8]"
                >
                  {t.viewAllBatches}
                </button>
              </div>
            </div>

            {/* Nearest 5 Upcoming Expiries Outside Window */}
            {nearestUpcoming.length > 0 && (
              <div className="bg-white border border-[#E2E9E6] rounded-[14px] overflow-hidden">
                <div className="px-4 py-3 border-b border-[#E2E9E6] flex items-center justify-between">
                  <h4 className="text-sm font-bold text-[#172B29]">{t.nextUpcomingTitle}</h4>
                  <span className="text-[11px] text-[#657572]">{t.outsideFilterNote}</span>
                </div>
                <div className="divide-y divide-[#E2E9E6]">
                  {nearestUpcoming.map((b) => (
                    <div
                      key={b.id}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#172B29]">
                          {b.medicineName} {b.strength}
                        </p>
                        <p className="text-[#657572]">
                          Batch {b.batchNo} · {b.quantity} {b.unit}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[#536563]">
                          {new Date(b.expiryDate).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                        <StatusBadge tone="neutral">{formatDaysText(b.daysRemaining, b.isExpired)}</StatusBadge>
                        <button
                          type="button"
                          onClick={() => setActiveBatchId(b.id)}
                          className="text-[#007D69] font-semibold hover:underline"
                        >
                          {t.manage}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-white border border-[#E2E9E6] rounded-[14px] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-[#F5F8F7] border-b border-[#E2E9E6] text-xs font-semibold text-[#586B66]">
                  <tr>
                    <th className="py-3.5 px-4">{t.colMedicine}</th>
                    <th className="py-3.5 px-3">{t.colBatch}</th>
                    <th className="py-3.5 px-3 text-right">{t.colQty}</th>
                    <th className="py-3.5 px-3">{t.colExpiry}</th>
                    <th className="py-3.5 px-3">{t.colDays}</th>
                    {summary?.canViewFinancials && (
                      <th className="py-3.5 px-3 text-right">{t.colValue}</th>
                    )}
                    <th className="py-3.5 px-3">{t.colStatus}</th>
                    <th className="py-3.5 px-4 text-right">{t.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E9E6]">
                  {items.map((b) => {
                    const statusTone =
                      b.isExpired || b.daysRemaining < 0
                        ? 'danger'
                        : b.daysRemaining <= 7
                          ? 'warning'
                          : b.daysRemaining <= 30
                            ? 'warning'
                            : 'success';
                    return (
                      <tr key={b.id} className="hover:bg-[#F5FAF8] h-[66px]">
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-lg border border-[#E2E9E6] bg-[#F5F8F7] flex items-center justify-center overflow-hidden shrink-0">
                              {b.imageUrl ? (
                                <Image
                                  src={b.imageUrl}
                                  alt={b.medicineName}
                                  width={36}
                                  height={36}
                                  unoptimized
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <Pill className="w-4 h-4 text-[#007D69]" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-[#172B29] truncate">
                                {b.medicineName} {b.strength}
                              </p>
                              <p className="text-xs text-[#657572] truncate">
                                {b.supplierName || b.manufacturer}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-xs font-semibold text-[#172B29] whitespace-nowrap">
                          {b.batchNo}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-[#172B29] whitespace-nowrap">
                          {b.quantity} {b.unit}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-[#536563] whitespace-nowrap">
                          {new Date(b.expiryDate).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="py-2.5 px-3 text-xs font-semibold whitespace-nowrap">
                          <span
                            className={
                              b.isExpired
                                ? 'text-[#C43D42]'
                                : b.daysRemaining <= 7
                                  ? 'text-orange-700'
                                  : b.daysRemaining <= 30
                                    ? 'text-[#B7791F]'
                                    : 'text-[#007D69]'
                            }
                          >
                            {formatDaysText(b.daysRemaining, b.isExpired)}
                          </span>
                        </td>
                        {summary?.canViewFinancials && (
                          <td className="py-2.5 px-3 text-right text-xs font-semibold text-[#172B29] whitespace-nowrap">
                            {b.purchasePricePaise ? formatInr(b.stockValuePaise || 0) : '—'}
                          </td>
                        )}
                        <td className="py-2.5 px-3">
                          <StatusBadge tone={statusTone}>
                            {b.status === 'active'
                              ? b.isExpired
                                ? 'Expired'
                                : b.daysRemaining <= 7
                                  ? 'Critical'
                                  : b.daysRemaining <= 30
                                    ? 'Soon'
                                    : 'Upcoming'
                              : b.status}
                          </StatusBadge>
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setDrawerTab('overview');
                                setActiveBatchId(b.id);
                              }}
                              className="h-[32px] px-3 rounded-lg border border-[#E2E9E6] text-xs font-semibold text-[#007D69] hover:bg-[#E5F6F1]"
                            >
                              {t.manage}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDrawerTab('return');
                                setActiveBatchId(b.id);
                              }}
                              title="Supplier Return / Actions"
                              className="p-1.5 rounded-lg border border-[#E2E9E6] text-[#536563] hover:bg-[#F5F7F8]"
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination (20, 50, 100) */}
            <div className="px-4 py-3 border-t border-[#E2E9E6] flex flex-wrap items-center justify-between gap-3 text-xs text-[#657572]">
              <div className="flex items-center gap-2">
                <span>
                  Page {meta.page ?? 1} of {meta.totalPages ?? 1} ({meta.total ?? 0} batches)
                </span>
                <select
                  value={limit}
                  onChange={(e) => updateUrl({ limit: Number(e.target.value), page: 1 })}
                  aria-label="Rows per page"
                  className="h-8 px-2 rounded-lg border border-[#E2E9E6] bg-white text-xs"
                >
                  {[20, 50, 100].map((n) => (
                    <option key={n} value={n}>
                      {n} / page
                    </option>
                  ))}
                </select>
              </div>
              {(meta.totalPages ?? 1) > 1 && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={(meta.page ?? 1) <= 1}
                    onClick={() => updateUrl({ page: (meta.page ?? 1) - 1 })}
                    className="px-3 py-1.5 rounded-lg border border-[#E2E9E6] disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={(meta.page ?? 1) >= (meta.totalPages ?? 1)}
                    onClick={() => updateUrl({ page: (meta.page ?? 1) + 1 })}
                    className="px-3 py-1.5 rounded-lg border border-[#E2E9E6] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Mobile Compact Batch Cards */}
          <div className="md:hidden space-y-3">
            {items.map((b) => (
              <div
                key={b.id}
                className="bg-white border border-[#E2E9E6] rounded-[14px] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm text-[#172B29]">
                      {b.medicineName} {b.strength}
                    </p>
                    <p className="text-xs text-[#657572]">
                      Batch {b.batchNo} · {b.quantity} {b.unit}
                    </p>
                  </div>
                  <StatusBadge tone={b.isExpired ? 'danger' : b.daysRemaining <= 30 ? 'warning' : 'success'}>
                    {formatDaysText(b.daysRemaining, b.isExpired)}
                  </StatusBadge>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerTab('overview');
                    setActiveBatchId(b.id);
                  }}
                  className="w-full h-[40px] rounded-xl bg-[#E5F6F1] text-[#007D69] text-xs font-bold"
                >
                  {t.manage}
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {/* 5. Right-Side Manage Batch Drawer */}
      {activeBatchId && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex justify-end"
          onClick={() => setActiveBatchId(null)}
        >
          <div
            className="bg-white w-full max-w-lg h-full flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E2E9E6] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#172B29]">Manage Batch</h3>
              <button type="button" onClick={() => setActiveBatchId(null)} className="p-1.5 rounded-lg hover:bg-[#F5F7F8]">
                <X className="w-4 h-4" />
              </button>
            </div>

            {batchDetailQuery.isLoading || !batchDetailQuery.data ? (
              <div className="p-5">
                <LoadingSkeleton rows={5} />
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-5 space-y-5 text-sm">
                {/* Product & Batch Header */}
                <div className="flex items-start gap-3.5">
                  <div className="w-14 h-14 rounded-xl border border-[#E2E9E6] bg-[#F5F8F7] flex items-center justify-center overflow-hidden shrink-0">
                    {batchDetailQuery.data.batch.imageUrl ? (
                      <Image
                        src={batchDetailQuery.data.batch.imageUrl}
                        alt={batchDetailQuery.data.batch.medicineName}
                        width={56}
                        height={56}
                        unoptimized
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Pill className="w-6 h-6 text-[#007D69]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-base text-[#172B29]">
                      {batchDetailQuery.data.batch.medicineName} {batchDetailQuery.data.batch.strength}
                    </p>
                    <p className="text-xs text-[#657572]">{batchDetailQuery.data.batch.salt}</p>
                    <p className="text-xs text-[#536563] mt-0.5">
                      Batch <b className="font-mono">{batchDetailQuery.data.batch.batchNo}</b> ·{' '}
                      {batchDetailQuery.data.batch.quantity} {batchDetailQuery.data.batch.unit}
                    </p>
                  </div>
                </div>

                {/* Drawer Tabs */}
                <div className="flex flex-wrap gap-1.5 border-b border-[#E2E9E6] pb-3">
                  {[
                    { k: 'overview', l: 'Details & History' },
                    { k: 'edit', l: 'Correct Details' },
                    { k: 'return', l: 'Supplier Return' },
                    { k: 'dispose', l: 'Dispose' },
                  ].map((tab) => (
                    <button
                      key={tab.k}
                      type="button"
                      onClick={() => setDrawerTab(tab.k as typeof drawerTab)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        drawerTab === tab.k
                          ? 'bg-[#007D69] text-white'
                          : 'bg-[#F5F7F8] text-[#536563] hover:text-[#172B29]'
                      }`}
                    >
                      {tab.l}
                    </button>
                  ))}
                </div>

                {drawerTab === 'overview' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3 text-xs bg-[#F5F8F7] rounded-xl p-3.5">
                      <div>
                        <span className="text-[#657572] block">Manufacturer</span>
                        <b className="text-[#172B29]">{batchDetailQuery.data.batch.manufacturer}</b>
                      </div>
                      <div>
                        <span className="text-[#657572] block">Supplier</span>
                        <b className="text-[#172B29]">{batchDetailQuery.data.batch.supplierName || '—'}</b>
                      </div>
                      <div>
                        <span className="text-[#657572] block">Expiry Date</span>
                        <b className="text-[#172B29]">
                          {new Date(batchDetailQuery.data.batch.expiryDate).toLocaleDateString('en-IN')}
                        </b>
                      </div>
                      <div>
                        <span className="text-[#657572] block">Selling Price</span>
                        <b className="text-[#172B29]">
                          {formatInr(batchDetailQuery.data.batch.sellingPricePaise)}
                        </b>
                      </div>
                      {typeof batchDetailQuery.data.batch.purchasePricePaise === 'number' && (
                        <>
                          <div>
                            <span className="text-[#657572] block">Purchase Price</span>
                            <b className="text-[#172B29]">
                              {formatInr(batchDetailQuery.data.batch.purchasePricePaise)}
                            </b>
                          </div>
                          <div>
                            <span className="text-[#657572] block">Total Stock Value</span>
                            <b className="text-[#007D69]">
                              {formatInr(batchDetailQuery.data.batch.stockValuePaise || 0)}
                            </b>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/admin/medicines/${batchDetailQuery.data.batch.productId}/edit`}
                        className="inline-flex items-center gap-1.5 h-[36px] px-3 rounded-lg border border-[#E2E9E6] text-xs font-semibold text-[#172B29]"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#007D69]" />
                        <span>View Medicine</span>
                      </Link>
                      {batchDetailQuery.data.batch.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm('Quarantine this batch and exclude it from saleable stock?')) {
                              quarantineMutation.mutate({
                                id: batchDetailQuery.data!.batch.id,
                                version: batchDetailQuery.data!.batch.version,
                              });
                            }
                          }}
                          className="inline-flex items-center gap-1.5 h-[36px] px-3 rounded-lg border border-rose-200 text-xs font-semibold text-[#C43D42] hover:bg-rose-50"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Quarantine Batch</span>
                        </button>
                      )}
                    </div>

                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[#536563] mb-2">
                        Stock Movements
                      </h4>
                      {batchDetailQuery.data.movements.length === 0 ? (
                        <p className="text-xs text-[#657572]">No movements recorded.</p>
                      ) : (
                        <div className="divide-y divide-[#E2E9E6] border border-[#E2E9E6] rounded-xl text-xs">
                          {batchDetailQuery.data.movements.slice(0, 8).map((m) => (
                            <div key={m.id} className="p-2.5 flex justify-between gap-2">
                              <div>
                                <p className="font-semibold text-[#172B29]">
                                  {m.previousQuantity} → {m.newQuantity} ({m.delta >= 0 ? `+${m.delta}` : m.delta})
                                </p>
                                <p className="text-[#657572]">{m.reason} · {m.performedBy}</p>
                              </div>
                              <span className="text-[11px] text-[#657572]">
                                {new Date(m.createdAt).toLocaleDateString('en-IN')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {drawerTab === 'edit' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      updateBatchMutation.mutate();
                    }}
                    className="space-y-3"
                  >
                    <FormField label="Batch Number" required>
                      <TextInput
                        required
                        value={editBatchForm.batchNo}
                        onChange={(e) => setEditBatchForm((p) => ({ ...p, batchNo: e.target.value }))}
                      />
                    </FormField>
                    <FormField label="Supplier Name">
                      <TextInput
                        value={editBatchForm.supplierName}
                        onChange={(e) => setEditBatchForm((p) => ({ ...p, supplierName: e.target.value }))}
                      />
                    </FormField>
                    <FormField label="Expiry Date" required>
                      <TextInput
                        type="date"
                        required
                        value={editBatchForm.expiryDate}
                        onChange={(e) => setEditBatchForm((p) => ({ ...p, expiryDate: e.target.value }))}
                      />
                    </FormField>
                    <FormField label="Quantity" required>
                      <TextInput
                        type="number"
                        min="0"
                        required
                        value={editBatchForm.quantity}
                        onChange={(e) => setEditBatchForm((p) => ({ ...p, quantity: e.target.value }))}
                      />
                    </FormField>
                    <FormField label="Batch Status">
                      <SelectInput
                        value={editBatchForm.status}
                        onChange={(e) => setEditBatchForm((p) => ({ ...p, status: e.target.value }))}
                      >
                        <option value="active">Active</option>
                        <option value="quarantined">Quarantined</option>
                        <option value="recalled">Recalled</option>
                      </SelectInput>
                    </FormField>
                    <button
                      type="submit"
                      disabled={updateBatchMutation.isPending}
                      className="h-[42px] px-5 rounded-xl bg-[#007D69] text-white text-xs font-semibold"
                    >
                      {updateBatchMutation.isPending ? 'Saving...' : 'Save Batch Details'}
                    </button>
                  </form>
                )}

                {drawerTab === 'return' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      supplierReturnMutation.mutate();
                    }}
                    className="space-y-3"
                  >
                    <FormField label="Supplier Name" required>
                      <TextInput
                        required
                        value={returnForm.supplierName}
                        onChange={(e) => setReturnForm((p) => ({ ...p, supplierName: e.target.value }))}
                      />
                    </FormField>
                    <div className="grid grid-cols-2 gap-3">
                      <FormField
                        label={`Return Qty (Max ${batchDetailQuery.data.batch.quantity})`}
                        required
                      >
                        <TextInput
                          type="number"
                          min="1"
                          max={batchDetailQuery.data.batch.quantity}
                          required
                          value={returnForm.returnQuantity}
                          onChange={(e) => setReturnForm((p) => ({ ...p, returnQuantity: e.target.value }))}
                        />
                      </FormField>
                      <FormField label="Expected Credit (₹)">
                        <TextInput
                          type="number"
                          min="0"
                          step="0.01"
                          value={returnForm.expectedCreditRupees}
                          onChange={(e) =>
                            setReturnForm((p) => ({ ...p, expectedCreditRupees: e.target.value }))
                          }
                        />
                      </FormField>
                    </div>
                    <FormField label="Return Status">
                      <SelectInput
                        value={returnForm.status}
                        onChange={(e) => setReturnForm((p) => ({ ...p, status: e.target.value }))}
                      >
                        <option value="return_pending">Return pending</option>
                        <option value="returned">Returned</option>
                        <option value="credit_pending">Credit pending</option>
                        <option value="credit_received">Credit received</option>
                        <option value="return_rejected">Return rejected</option>
                      </SelectInput>
                    </FormField>
                    <FormField label="Return Reason" required>
                      <TextInput
                        required
                        value={returnForm.returnReason}
                        onChange={(e) => setReturnForm((p) => ({ ...p, returnReason: e.target.value }))}
                      />
                    </FormField>
                    <FormField label="Reference Number">
                      <TextInput
                        value={returnForm.referenceNumber}
                        onChange={(e) => setReturnForm((p) => ({ ...p, referenceNumber: e.target.value }))}
                      />
                    </FormField>
                    <button
                      type="submit"
                      disabled={supplierReturnMutation.isPending || batchDetailQuery.data.batch.quantity <= 0}
                      className="inline-flex items-center gap-1.5 h-[42px] px-5 rounded-xl bg-[#007D69] text-white text-xs font-semibold disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>
                        {supplierReturnMutation.isPending ? 'Recording...' : 'Record Supplier Return'}
                      </span>
                    </button>
                  </form>
                )}

                {drawerTab === 'dispose' && (
                  <div className="space-y-3">
                    <p className="text-xs text-[#536563]">
                      Recording disposal marks this batch as disposed, sets remaining quantity to 0, and preserves full audit history.
                    </p>
                    <FormField label="Disposal Reason" required>
                      <TextInput
                        required
                        value={disposeReason}
                        onChange={(e) => setDisposeReason(e.target.value)}
                      />
                    </FormField>
                    <button
                      type="button"
                      disabled={disposeMutation.isPending}
                      onClick={() => {
                        if (window.confirm('Confirm disposal of this batch? Inventory history will be preserved.')) {
                          disposeMutation.mutate();
                        }
                      }}
                      className="inline-flex items-center gap-1.5 h-[42px] px-5 rounded-xl bg-[#C43D42] text-white text-xs font-semibold"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{disposeMutation.isPending ? 'Recording...' : 'Confirm Disposal'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. Alert Settings Drawer */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex justify-end"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md h-full flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E2E9E6] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#172B29]">Expiry Alert Settings</h3>
              <button type="button" onClick={() => setSettingsOpen(false)} className="p-1.5 rounded-lg hover:bg-[#F5F7F8]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
              {!alertSettings ? (
                <LoadingSkeleton rows={4} />
              ) : (
                <>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alertSettings.enabled}
                      onChange={(e) => setAlertSettings({ ...alertSettings, enabled: e.target.checked })}
                      className="w-4 h-4 accent-[#007D69]"
                    />
                    <span>Enable expiry reminders</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alertSettings.dashboardAlerts}
                      onChange={(e) =>
                        setAlertSettings({ ...alertSettings, dashboardAlerts: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#007D69]"
                    />
                    <span>Show dashboard &amp; sidebar alerts</span>
                  </label>
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alertSettings.emailAlerts}
                      onChange={(e) =>
                        setAlertSettings({ ...alertSettings, emailAlerts: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#007D69]"
                    />
                    <span>Send email notifications</span>
                  </label>
                  <FormField label="Notification Recipients (comma-separated emails)">
                    <TextInput
                      value={alertSettings.recipients}
                      onChange={(e) => setAlertSettings({ ...alertSettings, recipients: e.target.value })}
                    />
                  </FormField>
                  <FormField label="Default Expiry Filter">
                    <SelectInput
                      value={alertSettings.defaultFilter}
                      onChange={(e) =>
                        setAlertSettings({ ...alertSettings, defaultFilter: e.target.value })
                      }
                    >
                      <option value="7">Next 7 days</option>
                      <option value="30">Next 30 days</option>
                      <option value="60">Next 60 days</option>
                      <option value="90">Next 90 days</option>
                      <option value="expired">Expired</option>
                    </SelectInput>
                  </FormField>
                  <p className="text-xs text-[#657572]">
                    Note: Disabling reminders never disables automatic exclusion of expired stock from public availability.
                  </p>
                  <button
                    type="button"
                    disabled={saveSettingsMutation.isPending}
                    onClick={() => saveSettingsMutation.mutate()}
                    className="w-full h-[42px] rounded-xl bg-[#007D69] text-white text-xs font-semibold"
                  >
                    {saveSettingsMutation.isPending ? 'Saving...' : 'Save Settings'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </AdminPageContainer>
  );
}

export default function AdminExpiryAlertsPage() {
  return (
    <Suspense fallback={<LoadingSkeleton rows={6} />}>
      <ExpiryAlertsContent />
    </Suspense>
  );
}
