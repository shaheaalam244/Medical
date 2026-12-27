'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Boxes,
  Calendar,
  CalendarClock,
  ChevronDown,
  ClipboardCheck,
  Download,
  Eye,
  IndianRupee,
  Package,
  PackageMinus,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, formatInr } from '@/lib/api';
import { STALE_TIMES, useAdminContext } from '@/lib/adminQuery';
import { AdminPageContainer, LoadingSkeleton, StatusBadge } from '@/components/admin/AdminUI';

interface AnalyticsPayload {
  summary: {
    totalMedicines: number;
    inStockCount: number;
    lowStockCount: number;
    outOfStockCount: number;
    expiringSoonCount: number;
    expiredBatchesCount: number;
    canViewFinancials: boolean;
    stockValuePaise?: number;
  };
  movementsChart: { label: string; received: number; reduced: number; adjustments: number }[];
  reportCounts: Record<string, number>;
  recentReports: {
    id: string;
    reportType: string;
    reportName: string;
    format: string;
    dateRangeLabel: string;
    fromDate: string;
    toDate: string;
    recordCount: number;
    status: string;
    generatedBy: string;
    createdAt: string;
  }[];
}

interface PreviewPayload {
  title: string;
  dateRangeLabel: string;
  columns: string[];
  rows: (string | number)[][];
  totalRecords: number;
}

type DatePreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'this_month'
  | 'last_month'
  | 'fy'
  | 'custom';

function computeDateRange(preset: DatePreset, customFrom: string, customTo: string) {
  const now = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  if (preset === 'today') return { from: iso(now), to: iso(now), label: 'Today' };
  if (preset === 'yesterday') {
    const y = new Date(now.getTime() - 86400000);
    return { from: iso(y), to: iso(y), label: 'Yesterday' };
  }
  if (preset === '7d') {
    const s = new Date(now.getTime() - 7 * 86400000);
    return { from: iso(s), to: iso(now), label: 'Last 7 Days' };
  }
  if (preset === 'this_month') {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: iso(s), to: iso(now), label: 'This Month' };
  }
  if (preset === 'last_month') {
    const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const e = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: iso(s), to: iso(e), label: 'Last Month' };
  }
  if (preset === 'fy') {
    const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return { from: `${fyStartYear}-04-01`, to: iso(now), label: 'This Financial Year' };
  }
  if (preset === 'custom') {
    return {
      from: customFrom,
      to: customTo,
      label: customFrom && customTo ? `${customFrom} to ${customTo}` : 'Custom Range',
    };
  }
  const s = new Date(now.getTime() - 30 * 86400000);
  return { from: iso(s), to: iso(now), label: 'Last 30 Days' };
}

const REPORT_CARDS = [
  {
    id: 'inventory',
    category: 'inventory',
    titleEn: 'Inventory Report',
    titleHi: 'स्टॉक रिपोर्ट',
    descEn: 'View all medicines and available stock quantities.',
    descHi: 'सभी दवाइयों और उपलब्ध स्टॉक मात्रा की सूची देखें।',
    icon: Boxes,
    iconBg: 'bg-[#E5F6F1]',
    iconColor: 'text-[#007D69]',
    formats: ['pdf', 'xlsx', 'csv'] as const,
    previewable: true,
  },
  {
    id: 'price_list',
    category: 'pricing',
    titleEn: 'Medicine Price List',
    titleHi: 'दवाओं की मूल्य सूची',
    descEn: 'Compare medicine MRP and selling prices.',
    descHi: 'दवाइयों के MRP और बिक्री मूल्य की तुलना करें।',
    icon: IndianRupee,
    iconBg: 'bg-[#EAF2FF]',
    iconColor: 'text-[#3569CE]',
    formats: ['pdf', 'xlsx', 'csv', 'print'] as const,
    previewable: true,
  },
  {
    id: 'low_stock',
    category: 'inventory',
    titleEn: 'Low Stock Report',
    titleHi: 'कम स्टॉक की रिपोर्ट',
    descEn: 'Find medicines that need restocking.',
    descHi: 'वे दवाइयाँ देखें जिन्हें फिर से मंगवाने की आवश्यकता है।',
    icon: PackageMinus,
    iconBg: 'bg-[#FFF4DE]',
    iconColor: 'text-[#B97810]',
    formats: ['pdf', 'xlsx', 'csv'] as const,
    previewable: true,
  },
  {
    id: 'expiry',
    category: 'expiry',
    titleEn: 'Expiry Report',
    titleHi: 'एक्सपायरी रिपोर्ट',
    descEn: 'Track expired and upcoming medicine batches.',
    descHi: 'एक्सपायर और आगामी एक्सपायरी बैच ट्रैक करें।',
    icon: CalendarClock,
    iconBg: 'bg-orange-50',
    iconColor: 'text-orange-700',
    formats: ['pdf', 'xlsx', 'csv'] as const,
    previewable: true,
  },
  {
    id: 'stock_movement',
    category: 'inventory',
    titleEn: 'Stock Movement',
    titleHi: 'स्टॉक में बदलाव',
    descEn: 'Track stock additions, reductions and adjustments.',
    descHi: 'स्टॉक जोड़ने, घटाने और सुधार के रिकॉर्ड देखें।',
    icon: ArrowLeftRight,
    iconBg: 'bg-teal-50',
    iconColor: 'text-[#007D69]',
    formats: ['pdf', 'xlsx', 'csv'] as const,
    previewable: true,
  },
  {
    id: 'price_history',
    category: 'pricing',
    titleEn: 'Price History',
    titleHi: 'कीमत में बदलाव',
    descEn: 'Review changes in medicine prices over time.',
    descHi: 'समय के साथ दवा की कीमतों में हुए बदलाव देखें।',
    icon: TrendingUp,
    iconBg: 'bg-[#EAF2FF]',
    iconColor: 'text-[#3569CE]',
    formats: ['pdf', 'xlsx', 'csv'] as const,
    previewable: true,
  },
  {
    id: 'weekly_review',
    category: 'store',
    titleEn: 'Weekly Review History',
    titleHi: 'साप्ताहिक जांच का रिकॉर्ड',
    descEn: 'View previous weekly stock verification records.',
    descHi: 'पिछली साप्ताहिक स्टॉक जांच का विवरण देखें।',
    icon: ClipboardCheck,
    iconBg: 'bg-[#E5F6F1]',
    iconColor: 'text-[#007D69]',
    formats: ['pdf', 'xlsx'] as const,
    previewable: true,
  },
  {
    id: 'store_summary',
    category: 'store',
    titleEn: 'Store & Licence Summary',
    titleHi: 'स्टोर और लाइसेंस की जानकारी',
    descEn: 'Download pharmacy, licence and pharmacist details.',
    descHi: 'स्टोर, दवा लाइसेंस और फार्मासिस्ट का विवरण डाउनलोड करें।',
    icon: ShieldCheck,
    iconBg: 'bg-[#E5F6F1]',
    iconColor: 'text-[#103B35]',
    formats: ['pdf', 'print'] as const,
    previewable: true,
  },
  {
    id: 'qr_poster',
    category: 'store',
    titleEn: 'Store QR Poster',
    titleHi: 'स्टोर QR पोस्टर',
    descEn: 'Download a printable QR poster for your counter.',
    descHi: 'अपने काउंटर के लिए प्रिंट करने योग्य QR पोस्टर डाउनलोड करें।',
    icon: QrCode,
    iconBg: 'bg-teal-50',
    iconColor: 'text-[#007D69]',
    formats: ['png', 'svg', 'pdf', 'print'] as const,
    previewable: false,
  },
] as const;

export default function AdminReportsPage() {
  const ctx = useAdminContext();
  const lang = ctx?.lang ?? 'en';

  const [preset, setPreset] = useState<DatePreset>('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');

  const [reportCat, setReportCat] = useState<'all' | 'inventory' | 'pricing' | 'expiry' | 'store'>('all');
  const [reportSearch, setReportSearch] = useState('');
  const [openDownloadId, setOpenDownloadId] = useState<string | null>(null);
  const [allHistory, setAllHistory] = useState(false);

  // Preview Modal state
  const [previewType, setPreviewType] = useState<string | null>(null);
  const [previewQ, setPreviewQ] = useState('');
  const [previewPage, setPreviewPage] = useState(1);
  const [previewExpiryPeriod, setPreviewExpiryPeriod] = useState('30');

  const range = useMemo(
    () => computeDateRange(preset, customFrom, customTo),
    [preset, customFrom, customTo]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewType(null);
        setDateMenuOpen(false);
        setOpenDownloadId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const analyticsQuery = useQuery({
    queryKey: ['admin', 'reports-analytics', range.from, range.to, granularity, allHistory],
    queryFn: async ({ signal }) => {
      const p = new URLSearchParams({
        from: range.from,
        to: range.to,
        granularity,
      });
      if (allHistory) p.set('allHistory', '1');
      const res = await apiFetch<AnalyticsPayload>(`/admin/reports/analytics?${p.toString()}`, {
        signal,
      });
      if (!res.ok || !res.data) throw new Error(res.error?.message || 'Failed to load analytics');
      return res.data;
    },
    staleTime: STALE_TIMES.dashboard,
  });

  const previewQuery = useQuery({
    queryKey: ['admin', 'reports-preview', previewType, range.from, range.to, previewQ, previewPage, previewExpiryPeriod],
    queryFn: async ({ signal }) => {
      const p = new URLSearchParams({
        type: previewType!,
        from: range.from,
        to: range.to,
        page: String(previewPage),
        limit: '25',
      });
      if (previewQ.trim()) p.set('q', previewQ.trim());
      if (previewType === 'expiry') p.set('expiryPeriod', previewExpiryPeriod);
      const res = await apiFetch<PreviewPayload>(`/admin/reports/preview?${p.toString()}`, {
        signal,
      });
      if (!res.ok || !res.data) throw new Error(res.error?.message || 'Failed to load preview');
      return {
        ...res.data,
        meta: res.meta || { page: previewPage, totalPages: 1, total: res.data.totalRecords },
      };
    },
    enabled: Boolean(previewType),
  });

  const buildDownloadUrl = (id: string, format: string) => {
    if (id === 'qr_poster') {
      if (format === 'png') return '/api/v1/admin/qr?format=png&download=1';
      if (format === 'svg') return '/api/v1/admin/qr?format=svg&download=1';
      if (format === 'pdf') return '/api/v1/admin/qr?format=pdf';
      return '/admin/qr';
    }
    if (id === 'store_summary' && format === 'pdf') {
      return '/api/v1/admin/reports/pdf?type=inspection_summary';
    }
    const p = new URLSearchParams({
      type: id,
      format,
      from: range.from,
      to: range.to,
    });
    if (id === 'expiry') p.set('expiryPeriod', previewExpiryPeriod);
    return `/api/v1/admin/reports/download?${p.toString()}`;
  };

  const filteredCards = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    return REPORT_CARDS.filter((c) => {
      if (reportCat !== 'all' && c.category !== reportCat) return false;
      if (
        q &&
        !c.titleEn.toLowerCase().includes(q) &&
        !c.titleHi.includes(q) &&
        !c.descEn.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [reportCat, reportSearch]);

  const data = analyticsQuery.data;
  const summary = data?.summary;
  const doughnutData = summary
    ? [
        { name: 'In stock', value: summary.inStockCount, color: '#007D69' },
        { name: 'Low stock', value: summary.lowStockCount, color: '#B97810' },
        { name: 'Out of stock', value: summary.outOfStockCount, color: '#CA4545' },
      ].filter((d) => d.value > 0)
    : [];

  return (
    <AdminPageContainer variant="full" className="space-y-6">
      {/* 1. Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#657572]">
          {lang === 'hi'
            ? 'अपनी फार्मेसी की रिपोर्ट देखें, विश्लेषण करें और डाउनलोड करें।'
            : 'View, analyse and download your pharmacy reports.'}
        </p>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Date Range Selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setDateMenuOpen((v) => !v)}
              className="inline-flex items-center gap-2 h-[40px] px-3.5 rounded-xl border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172F2D]"
            >
              <Calendar className="w-4 h-4 text-[#007D69]" />
              <span>{range.label}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#657572]" />
            </button>

            {dateMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-64 bg-white border border-[#E2E9E6] rounded-xl shadow-lg p-2 z-30 text-xs space-y-1">
                {(
                  [
                    ['today', 'Today'],
                    ['yesterday', 'Yesterday'],
                    ['7d', 'Last 7 Days'],
                    ['30d', 'Last 30 Days'],
                    ['this_month', 'This Month'],
                    ['last_month', 'Last Month'],
                    ['fy', 'This Financial Year'],
                    ['custom', 'Custom Date Range'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setPreset(key);
                      if (key !== 'custom') setDateMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg font-medium ${
                      preset === key ? 'bg-[#E5F6F1] text-[#007D69] font-semibold' : 'hover:bg-[#F5F7F8] text-[#172F2D]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                {preset === 'custom' && (
                  <div className="p-2 border-t border-[#E2E9E6] space-y-2 mt-1">
                    <input
                      type="date"
                      value={customFrom}
                      onChange={(e) => setCustomFrom(e.target.value)}
                      className="w-full h-8 px-2 rounded border border-[#DCE6E1]"
                    />
                    <input
                      type="date"
                      value={customTo}
                      onChange={(e) => setCustomTo(e.target.value)}
                      className="w-full h-8 px-2 rounded border border-[#DCE6E1]"
                    />
                    <div className="flex justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPreset('30d');
                          setCustomFrom('');
                          setCustomTo('');
                          setDateMenuOpen(false);
                        }}
                        className="px-2.5 py-1 rounded border border-[#E2E9E6] text-[#657572]"
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => setDateMenuOpen(false)}
                        className="px-3 py-1 rounded bg-[#007D69] text-white font-semibold"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <a
            href={buildDownloadUrl('inventory', 'xlsx')}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 h-[40px] px-4 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-xs font-semibold"
          >
            <Download className="w-4 h-4" />
            <span>Export Summary</span>
          </a>
        </div>
      </div>

      {/* 2. Four Summary Statistics Cards */}
      {analyticsQuery.isLoading || !summary ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => {
                setPreviewPage(1);
                setPreviewType('inventory');
              }}
              className="text-left bg-white border border-[#E2E9E6] hover:border-[#007D69] rounded-[14px] p-5 flex items-center justify-between gap-3 transition-colors"
            >
              <div>
                <p className="text-xs font-medium text-[#657572]">Total Medicines</p>
                <p className="text-[28px] font-bold text-[#172F2D] mt-1 tabular-nums">
                  {summary.totalMedicines}
                </p>
                <p className="text-[11px] text-[#657572]">Current active stock</p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-[#E5F6F1] text-[#007D69] flex items-center justify-center shrink-0">
                <Package className="w-5 h-5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setPreviewPage(1);
                setPreviewType('inventory');
              }}
              className="text-left bg-white border border-[#E2E9E6] hover:border-[#3569CE] rounded-[14px] p-5 flex items-center justify-between gap-3 transition-colors"
            >
              <div>
                <p className="text-xs font-medium text-[#657572]">Stock Value</p>
                <p className="text-[24px] sm:text-[26px] font-bold text-[#172F2D] mt-1 tabular-nums">
                  {summary.canViewFinancials
                    ? formatInr(summary.stockValuePaise || 0)
                    : 'Restricted'}
                </p>
                <p className="text-[11px] text-[#657572]">Current purchase valuation</p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-[#EAF2FF] text-[#3569CE] flex items-center justify-center shrink-0">
                <IndianRupee className="w-5 h-5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setPreviewPage(1);
                setPreviewType('low_stock');
              }}
              className="text-left bg-white border border-[#E2E9E6] hover:border-[#B97810] rounded-[14px] p-5 flex items-center justify-between gap-3 transition-colors"
            >
              <div>
                <p className="text-xs font-medium text-[#657572]">Low Stock</p>
                <p className="text-[28px] font-bold text-[#B97810] mt-1 tabular-nums">
                  {summary.lowStockCount}
                </p>
                <p className="text-[11px] text-[#657572] inline-flex items-center gap-0.5">
                  <span>View report</span>
                  <ArrowUpRight className="w-3 h-3" />
                </p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-[#FFF4DE] text-[#B97810] flex items-center justify-center shrink-0">
                <PackageMinus className="w-5 h-5" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setPreviewPage(1);
                setPreviewType('expiry');
              }}
              className="text-left bg-white border border-[#E2E9E6] hover:border-[#CA4545] rounded-[14px] p-5 flex items-center justify-between gap-3 transition-colors"
            >
              <div>
                <p className="text-xs font-medium text-[#657572]">Expiring Soon</p>
                <p className="text-[28px] font-bold text-[#CA4545] mt-1 tabular-nums">
                  {summary.expiringSoonCount}
                </p>
                <p className="text-[11px] text-[#657572]">Within next 30 days</p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-[#FDECEC] text-[#CA4545] flex items-center justify-center shrink-0">
                <CalendarClock className="w-5 h-5" />
              </div>
            </button>
          </div>

          {/* 3. Two Analytics Panels */}
          <div className="grid lg:grid-cols-[38%_minmax(0,1fr)] gap-5">
            {/* Left: Stock Overview Doughnut */}
            <div className="bg-white border border-[#E2E9E6] rounded-[14px] p-5 flex flex-col justify-between">
              <div>
                <h2 className="text-base font-bold text-[#172F2D]">Stock Overview</h2>
                <p className="text-xs text-[#657572]">Current availability breakdown</p>
              </div>
              <div className="h-[190px] relative my-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={doughnutData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={76}
                      paddingAngle={2}
                    >
                      {doughnutData.map((d) => (
                        <Cell key={d.name} fill={d.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-bold text-[#172F2D]">{summary.totalMedicines}</span>
                  <span className="text-[11px] text-[#657572]">Medicines</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-[#E2E9E6]">
                {[
                  { label: 'In stock', count: summary.inStockCount, dot: 'bg-[#007D69]' },
                  { label: 'Low stock', count: summary.lowStockCount, dot: 'bg-[#B97810]' },
                  { label: 'Out of stock', count: summary.outOfStockCount, dot: 'bg-[#CA4545]' },
                ].map((item) => {
                  const pct =
                    summary.totalMedicines > 0
                      ? Math.round((item.count / summary.totalMedicines) * 100)
                      : 0;
                  return (
                    <div key={item.label} className="space-y-0.5">
                      <div className="flex items-center gap-1.5 text-[#657572]">
                        <span className={`w-2 h-2 rounded-full ${item.dot}`} />
                        <span>{item.label}</span>
                      </div>
                      <p className="font-bold text-[#172F2D]">
                        {item.count} <span className="font-normal text-[#657572]">({pct}%)</span>
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right: Stock Movement Bar Chart */}
            <div className="bg-white border border-[#E2E9E6] rounded-[14px] p-5 flex flex-col justify-between min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-base font-bold text-[#172F2D]">Stock Movement</h2>
                  <p className="text-xs text-[#657572]">
                    Inventory transactions ({range.label})
                  </p>
                </div>
                <div className="flex gap-1 bg-[#F5F7F8] p-1 rounded-xl border border-[#E2E9E6] text-xs">
                  {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGranularity(g)}
                      className={`px-2.5 py-1 rounded-lg font-semibold capitalize ${
                        granularity === g ? 'bg-white text-[#007D69] shadow-sm' : 'text-[#657572]'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              {!data?.movementsChart || data.movementsChart.length === 0 ? (
                <div className="h-[210px] flex items-center justify-center bg-[#F5F8F7] rounded-xl text-xs text-[#657572]">
                  No stock movements recorded in {range.label.toLowerCase()}.
                </div>
              ) : (
                <div className="h-[210px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.movementsChart}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E9E6" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#657572' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#657572' }} />
                      <Tooltip />
                      <Bar dataKey="received" name="Received" fill="#007D69" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="reduced" name="Reduced" fill="#B97810" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="adjustments" name="Adjustments" fill="#3569CE" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* 4. Available Reports Grid */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-[#172F2D]">Available Reports</h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#657572] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={reportSearch}
              onChange={(e) => setReportSearch(e.target.value)}
              placeholder="Search reports..."
              aria-label="Search reports"
              className="w-full h-[38px] pl-9 pr-3 rounded-xl border border-[#E2E9E6] text-xs bg-white focus:outline-none focus:border-[#007D69]"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'All Reports'],
              ['inventory', 'Inventory'],
              ['pricing', 'Pricing'],
              ['expiry', 'Expiry'],
              ['store', 'Store & Compliance'],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setReportCat(k)}
              className={`h-[36px] px-3.5 rounded-xl text-xs font-semibold border ${
                reportCat === k
                  ? 'bg-[#007D69] text-white border-[#007D69]'
                  : 'bg-white text-[#657572] border-[#E2E9E6] hover:bg-[#F5F7F8]'
              }`}
            >
              {l}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCards.map((card) => {
            const Icon = card.icon;
            const count = data?.reportCounts?.[card.id];
            const dlOpen = openDownloadId === card.id;
            return (
              <div
                key={card.id}
                className="bg-white border border-[#E2E9E6] hover:border-[#007D69]/50 rounded-[14px] p-5 flex flex-col justify-between gap-4 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between">
                    <div
                      className={`w-11 h-11 rounded-xl ${card.iconBg} ${card.iconColor} flex items-center justify-center`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    {typeof count === 'number' && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F5F7F8] text-[#172F2D]">
                        {count} records
                      </span>
                    )}
                  </div>
                  <div>
                    <h3 className="text-[17px] font-bold text-[#172F2D]">
                      {lang === 'hi' ? card.titleHi : card.titleEn}
                    </h3>
                    <p className="text-xs text-[#657572] mt-1">
                      {lang === 'hi' ? card.descHi : card.descEn}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2E9E6]">
                  {card.previewable ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewQ('');
                        setPreviewPage(1);
                        setPreviewType(card.id);
                      }}
                      className="inline-flex items-center gap-1.5 h-[38px] px-3 rounded-xl border border-[#E2E9E6] hover:bg-[#F5F7F8] text-xs font-semibold text-[#172F2D]"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#007D69]" />
                      <span>{lang === 'hi' ? 'रिपोर्ट देखें' : 'Preview'}</span>
                    </button>
                  ) : (
                    <Link
                      href="/admin/qr"
                      className="inline-flex items-center gap-1.5 h-[38px] px-3 rounded-xl border border-[#E2E9E6] hover:bg-[#F5F7F8] text-xs font-semibold text-[#172F2D]"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#007D69]" />
                      <span>Open Poster</span>
                    </Link>
                  )}

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOpenDownloadId(dlOpen ? null : card.id)}
                      className="inline-flex items-center gap-1.5 h-[38px] px-3.5 rounded-xl bg-[#E5F6F1] hover:bg-[#D7F5E9] text-xs font-semibold text-[#007D69]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{lang === 'hi' ? 'डाउनलोड करें' : 'Download'}</span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>

                    {dlOpen && (
                      <div className="absolute right-0 bottom-11 w-44 bg-white border border-[#E2E9E6] rounded-xl shadow-lg py-1 z-20 text-xs">
                        {card.formats.map((fmt) =>
                          fmt === 'print' ? (
                            <Link
                              key={fmt}
                              href={card.id === 'price_list' ? '/print' : '/admin/qr'}
                              target="_blank"
                              onClick={() => setOpenDownloadId(null)}
                              className="flex items-center gap-2 px-3.5 py-2 hover:bg-[#F5F7F8] text-[#172F2D]"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Print</span>
                            </Link>
                          ) : (
                            <a
                              key={fmt}
                              href={buildDownloadUrl(card.id, fmt)}
                              target="_blank"
                              rel="noreferrer"
                              onClick={() => setOpenDownloadId(null)}
                              className="block px-3.5 py-2 hover:bg-[#F5F7F8] text-[#172F2D]"
                            >
                              Download {fmt.toUpperCase()}
                            </a>
                          )
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. Recent Reports Table */}
      <div className="bg-white border border-[#E2E9E6] rounded-[14px] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E9E6] flex items-center justify-between">
          <h2 className="text-base font-bold text-[#172F2D]">Recent Reports</h2>
          <button
            type="button"
            onClick={() => setAllHistory((v) => !v)}
            className="text-xs font-semibold text-[#007D69] hover:underline"
          >
            {allHistory ? 'Show Latest 5' : 'View All History'}
          </button>
        </div>

        {!data?.recentReports || data.recentReports.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#657572]">
            No reports generated yet. Use Preview or Download above to generate a report.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F8F7] text-[#586B66] border-b border-[#E2E9E6]">
                <tr>
                  <th className="py-3 px-4">Report name</th>
                  <th className="py-3 px-3">Format</th>
                  <th className="py-3 px-3">Generated date</th>
                  <th className="py-3 px-3">Generated by</th>
                  <th className="py-3 px-3 text-right">Records</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E9E6]">
                {data.recentReports.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F5FAF8]">
                    <td className="py-2.5 px-4 font-semibold text-[#172F2D]">{r.reportName}</td>
                    <td className="py-2.5 px-3 uppercase font-mono">{r.format}</td>
                    <td className="py-2.5 px-3 text-[#536563]">
                      {new Date(r.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-[#536563]">{r.generatedBy}</td>
                    <td className="py-2.5 px-3 text-right font-semibold">{r.recordCount}</td>
                    <td className="py-2.5 px-3">
                      <StatusBadge tone="success">Generated</StatusBadge>
                    </td>
                    <td className="py-2.5 px-4 text-right space-x-3">
                      <button
                        type="button"
                        onClick={() => setPreviewType(r.reportType)}
                        className="text-[#007D69] font-semibold hover:underline"
                      >
                        Preview
                      </button>
                      <a
                        href={buildDownloadUrl(r.reportType, r.format)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#172F2D] font-semibold hover:underline"
                      >
                        Download again
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 6. Report Preview Modal */}
      {previewType && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-2 sm:p-6"
          onClick={() => setPreviewType(null)}
        >
          <div
            className="bg-white w-full sm:w-[90vw] max-w-[1360px] h-[90vh] rounded-2xl border border-[#E2E9E6] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E2E9E6] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[#172F2D]">
                  {previewQuery.data?.title || 'Report Preview'}
                </h3>
                <p className="text-xs text-[#657572]">
                  {previewQuery.data?.dateRangeLabel} · {previewQuery.data?.totalRecords ?? 0} records
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewType(null)}
                className="p-2 rounded-lg hover:bg-[#F5F7F8]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-[#E2E9E6] bg-[#F5F8F7] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={previewQ}
                  onChange={(e) => {
                    setPreviewQ(e.target.value);
                    setPreviewPage(1);
                  }}
                  placeholder="Search within report..."
                  className="h-[36px] px-3 rounded-lg border border-[#DCE6E1] bg-white text-xs w-56"
                />
                {previewType === 'expiry' && (
                  <select
                    value={previewExpiryPeriod}
                    onChange={(e) => {
                      setPreviewExpiryPeriod(e.target.value);
                      setPreviewPage(1);
                    }}
                    className="h-[36px] px-2.5 rounded-lg border border-[#DCE6E1] bg-white text-xs"
                  >
                    <option value="expired">Expired</option>
                    <option value="7">Next 7 days</option>
                    <option value="30">Next 30 days</option>
                    <option value="60">Next 60 days</option>
                    <option value="90">Next 90 days</option>
                  </select>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={buildDownloadUrl(previewType, 'pdf')}
                  target="_blank"
                  rel="noreferrer"
                  className="h-[36px] px-3 rounded-lg bg-[#007D69] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF</span>
                </a>
                {previewType !== 'store_summary' && (
                  <a
                    href={buildDownloadUrl(previewType, 'xlsx')}
                    target="_blank"
                    rel="noreferrer"
                    className="h-[36px] px-3 rounded-lg border border-[#DCE6E1] bg-white text-[#172F2D] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-[#007D69]" />
                    <span>Excel</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-[36px] px-3 rounded-lg border border-[#DCE6E1] bg-white text-[#172F2D] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-5">
              {previewQuery.isLoading ? (
                <LoadingSkeleton rows={6} />
              ) : !previewQuery.data || previewQuery.data.rows.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#657572]">
                  No records match this report criteria.
                </div>
              ) : (
                <table className="w-full text-left text-xs border border-[#E2E9E6] rounded-xl overflow-hidden">
                  <thead className="bg-[#083B37] text-white sticky top-0">
                    <tr>
                      {previewQuery.data.columns.map((c) => (
                        <th key={c} className="py-3 px-3 font-semibold">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E9E6]">
                    {previewQuery.data.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-[#F5FAF8]">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="py-2.5 px-3 text-[#172F2D]">
                            {String(cell ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {(previewQuery.data?.meta?.totalPages ?? 1) > 1 && (
              <div className="px-5 py-3 border-t border-[#E2E9E6] flex items-center justify-between text-xs text-[#657572]">
                <span>
                  Page {previewQuery.data?.meta?.page ?? 1} of{' '}
                  {previewQuery.data?.meta?.totalPages ?? 1}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={previewPage <= 1}
                    onClick={() => setPreviewPage((p) => p - 1)}
                    className="px-3 py-1 rounded border border-[#E2E9E6] disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={previewPage >= (previewQuery.data?.meta?.totalPages ?? 1)}
                    onClick={() => setPreviewPage((p) => p + 1)}
                    className="px-3 py-1 rounded border border-[#E2E9E6] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </AdminPageContainer>
  );
}
