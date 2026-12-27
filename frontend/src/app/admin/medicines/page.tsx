'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  Download,
  Edit2 as Pencil,
  Eye,
  Pill,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, formatInr } from '@/lib/api';
import { STALE_TIMES, adminKeys, useAdminContext } from '@/lib/adminQuery';
import { MedicineImage } from '@/components/MedicineImage';
import {
  AdminCard,
  EmptyState,
  LoadingSkeleton,
} from '@/components/admin/AdminUI';

interface AdminMedicineRow {
  id: string;
  sku: string;
  medicineName: string;
  genericName: string;
  salt: string;
  strength: string;
  form: string;
  manufacturer: string;
  packSize: string;
  unit: string;
  categorySlug: string;
  imageUrl: string;
  mrpPaise: number;
  sellingPricePaise: number;
  purchasePricePaise: number;
  availableQuantity?: number;
  lowStockThreshold?: number;
  status: 'active' | 'archived';
  version: number;
}

interface MedicinesPayload {
  items: AdminMedicineRow[];
  recycleBinCount?: number;
}

function MedicinesContent() {
  const ctx = useAdminContext();
  const lang = ctx?.lang || 'en';
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const urlQ = searchParams.get('q') || '';
  const urlCategory = searchParams.get('category') || '';
  const urlStock = searchParams.get('stock') || 'all';
  const urlPage = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);

  const [searchInput, setSearchInput] = useState(urlQ);
  const [debouncedQ, setDebouncedQ] = useState(urlQ);
  const [selectedMed, setSelectedMed] = useState<AdminMedicineRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminMedicineRow | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(1200);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const [toast, setToast] = useState<{
    text: string;
    undoId?: string;
    undoName?: string;
  } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setSearchInput(urlQ);
      setDebouncedQ(urlQ);
    });
  }, [urlQ]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => setContainerWidth(el.clientWidth || window.innerWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!exportOpen) return;
    const close = () => setExportOpen(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [exportOpen]);

  const handleExportDownload = (reportType: string) => {
    setExportOpen(false);
    const params = new URLSearchParams({
      reportType,
      format: reportType === 'stock_update_template' ? 'xlsx' : exportFormat,
    });
    if (reportType === 'filtered') {
      if (debouncedQ.trim()) params.set('q', debouncedQ.trim());
      if (urlCategory) params.set('category', urlCategory);
      if (urlStock !== 'all') params.set('availability', urlStock);
    }
    const a = document.createElement('a');
    a.href = `/api/v1/admin/imports/export-data?${params.toString()}`;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = (text: string, undoId?: string, undoName?: string, durationMs = 4000) => {
    setToast({ text, undoId, undoName });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), durationMs);
  };

  const updateUrl = (updates: Record<string, string | number | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (
        v === null ||
        v === '' ||
        (k === 'page' && v === 1) ||
        (k === 'stock' && v === 'all')
      ) {
        params.delete(k);
      } else {
        params.set(k, String(v));
      }
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  useEffect(() => {
    const t = setTimeout(() => {
      if (debouncedQ !== searchInput) {
        setDebouncedQ(searchInput);
        updateUrl({ q: searchInput.trim() || null, page: 1 });
      }
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const categoriesQuery = useQuery({
    queryKey: adminKeys.categories(),
    queryFn: async ({ signal }) => {
      const res = await apiFetch<{ items: { id: string; slug: string; name: string }[] }>(
        '/admin/categories',
        { signal }
      );
      return res.ok && res.data ? res.data.items : [];
    },
    staleTime: STALE_TIMES.categories,
  });

  const medicinesQuery = useQuery({
    queryKey: adminKeys.medicines({
      q: debouncedQ,
      category: urlCategory,
      stock: urlStock,
      page: urlPage,
    }),
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        filter: urlStock === 'all' ? 'all' : urlStock,
        page: String(urlPage),
        limit: '25',
      });
      if (debouncedQ.trim()) params.set('q', debouncedQ.trim());
      if (urlCategory) params.set('category', urlCategory);
      const res = await apiFetch<MedicinesPayload>(`/admin/medicines?${params.toString()}`, {
        signal,
      });
      if (!res.ok) throw new Error(res.error?.message || 'Failed to load medicines');
      return {
        items: res.data?.items || [],
        recycleBinCount: res.data?.recycleBinCount ?? 0,
        meta: res.meta || { page: urlPage, limit: 25, total: 0, totalPages: 1 },
      };
    },
    staleTime: STALE_TIMES.medicines,
    placeholderData: (prev) => prev,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'medicines'] });
    queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'stock'] });
  };

  const recycleMutation = useMutation({
    mutationFn: async (med: AdminMedicineRow) => {
      const res = await apiFetch(`/admin/medicines/${med.id}/recycle`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error(res.error?.message || 'Failed to move medicine to Recycle Bin');
      return med;
    },
    onSuccess: (med) => {
      setDeleteTarget(null);
      invalidateAll();
      showToast(
        lang === 'hi'
          ? `"${med.medicineName}" को रीसायकल बिन में भेजा गया।`
          : `"${med.medicineName}" moved to Recycle Bin.`,
        med.id,
        med.medicineName,
        10000
      );
    },
  });

  const undoMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await apiFetch(`/admin/medicines/${id}/restore`, { method: 'POST' });
      if (!res.ok) throw new Error(res.error?.message || 'Unable to undo deletion');
      return res;
    },
    onSuccess: () => {
      invalidateAll();
      showToast(
        lang === 'hi' ? 'दवाई वापस बहाल कर दी गई।' : 'Medicine restored successfully.'
      );
    },
  });

  const categories = useMemo(() => categoriesQuery.data || [], [categoriesQuery.data]);
  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.slug, c.name);
    }
    return map;
  }, [categories]);

  const formatMedicineTitle = (name: string, strength: string) => {
    if (!strength) return name;
    const normName = name.toLowerCase().replace(/\s+/g, '');
    const normStrength = strength.toLowerCase().replace(/\s+/g, '');
    if (normName.includes(normStrength)) return name;
    const numericMatch = strength.trim().match(/^(\d+(?:\.\d+)?)/);
    if (numericMatch && new RegExp(`\\b${numericMatch[1]}\\b`).test(name)) {
      return name;
    }
    return `${name} ${strength}`;
  };

  const getCategoryLabel = (slug: string) => {
    if (!slug) return '';
    return categoryNameMap.get(slug) || slug.replace(/-/g, ' ');
  };

  const items = useMemo(() => medicinesQuery.data?.items || [], [medicinesQuery.data?.items]);
  const recycleBinCount = medicinesQuery.data?.recycleBinCount ?? 0;
  const rawMeta = medicinesQuery.data?.meta;
  const meta = {
    page: rawMeta?.page ?? 1,
    total: rawMeta?.total ?? 0,
    totalPages: rawMeta?.totalPages ?? 1,
  };
  const hasActiveFilters = Boolean(debouncedQ.trim() || urlCategory || urlStock !== 'all');

  const getStockBadge = (m: AdminMedicineRow) => {
    const qty = m.availableQuantity ?? 0;
    const threshold = m.lowStockThreshold ?? 5;
    if (qty <= 0) {
      return {
        className: 'bg-red-50 text-[#B33D3D] border border-red-200',
        label: lang === 'hi' ? 'स्टॉक समाप्त' : 'Out of Stock',
      };
    }
    if (qty <= threshold) {
      return {
        className: 'bg-amber-50 text-[#A05A00] border border-amber-200',
        label: lang === 'hi' ? `कम स्टॉक (${qty})` : `Low Stock (${qty})`,
      };
    }
    return {
      className: 'bg-[#E5F6F1] text-[#08765A] border border-[#BBE5D8]',
      label: lang === 'hi' ? `उपलब्ध (${qty})` : `In Stock (${qty})`,
    };
  };

  return (
    <div ref={containerRef} className="w-full max-w-full min-w-0 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#657572]">
          {lang === 'hi'
            ? 'दवाइयों के मास्टर रिकॉर्ड, मूल्य, श्रेणियाँ और उत्पाद चित्र प्रबंधित करें।'
            : 'Manage medicine master records, pricing, categories, and product images.'}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/medicines/recycle-bin"
            className="inline-flex items-center gap-2 h-[42px] px-3.5 rounded-xl border border-[#E2E8E5] bg-white hover:bg-[#F5F7F8] text-sm font-semibold text-[#172B29] transition-colors"
          >
            <Trash2 className="w-4 h-4 text-[#C43D42]" />
            <span>{lang === 'hi' ? 'रीसायकल बिन' : 'Recycle Bin'}</span>
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#F5F7F8] text-[#536563] border border-[#E2E8E5]">
              {recycleBinCount}
            </span>
          </Link>

          {/* Export Dropdown */}
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              className="inline-flex items-center gap-2 h-[42px] px-3.5 rounded-xl border border-[#E2E8E5] bg-white hover:bg-[#F5F7F8] text-sm font-semibold text-[#172B29] transition-colors"
            >
              <Download className="w-4 h-4 text-[#007D69]" />
              <span>{lang === 'hi' ? 'निर्यात' : 'Export'}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#657572]" />
            </button>

            {exportOpen && (
              <div className="absolute right-0 mt-1.5 w-64 rounded-2xl border border-[#E2E8E5] bg-white shadow-xl py-2 z-40 text-sm">
                <div className="px-3.5 py-2 border-b border-[#E2E8E5] flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#657572]">
                    {lang === 'hi' ? 'फ़ॉर्मेट' : 'Format'}
                  </span>
                  <div className="inline-flex rounded-lg border border-[#E2E8E5] p-0.5 bg-[#F6F8F9]">
                    <button
                      type="button"
                      onClick={() => setExportFormat('xlsx')}
                      className={`px-2.5 py-0.5 rounded-md text-xs font-semibold ${
                        exportFormat === 'xlsx'
                          ? 'bg-[#007D69] text-white'
                          : 'text-[#536563]'
                      }`}
                    >
                      Excel (.xlsx)
                    </button>
                    <button
                      type="button"
                      onClick={() => setExportFormat('csv')}
                      className={`px-2.5 py-0.5 rounded-md text-xs font-semibold ${
                        exportFormat === 'csv'
                          ? 'bg-[#007D69] text-white'
                          : 'text-[#536563]'
                      }`}
                    >
                      CSV
                    </button>
                  </div>
                </div>

                <div className="py-1">
                  {[
                    { key: 'all_medicines', en: 'Export All Medicines', hi: 'सभी दवाइयाँ निर्यात करें' },
                    { key: 'current_stock', en: 'Export Current Stock', hi: 'वर्तमान स्टॉक निर्यात करें' },
                    { key: 'stock_update_template', en: 'Export Stock Update Template', hi: 'स्टॉक अपडेट टेम्पलेट' },
                    { key: 'low_stock', en: 'Export Low Stock', hi: 'कम स्टॉक निर्यात करें' },
                    { key: 'out_of_stock', en: 'Export Out of Stock', hi: 'स्टॉक समाप्त निर्यात करें' },
                    { key: 'expiring', en: 'Export Expiring Medicines', hi: 'जल्द एक्सपायर होने वाली दवाइयाँ' },
                    { key: 'expired', en: 'Export Expired Batches', hi: 'एक्सपायर बैच निर्यात करें' },
                    { key: 'filtered', en: 'Export Filtered Results', hi: 'फ़िल्टर किए गए परिणाम' },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => handleExportDownload(opt.key)}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#172B29] hover:bg-[#F5FAF8] hover:text-[#007D69] transition-colors"
                    >
                      {lang === 'hi' ? opt.hi : opt.en}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <Link
            href="/admin/medicines/bulk-upload"
            className="inline-flex items-center gap-1.5 h-[42px] px-3.5 rounded-xl border border-[#007D69]/30 bg-[#E5F6F1] hover:bg-[#D7F5E9] text-[#007D69] text-sm font-semibold transition-colors"
          >
            <Upload className="w-4 h-4" />
            <span>{lang === 'hi' ? 'बल्क अपलोड' : 'Bulk Upload'}</span>
          </Link>

          <Link
            href="/admin/medicines/new"
            className="inline-flex items-center gap-1.5 h-[42px] px-4 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{lang === 'hi' ? 'दवाई जोड़ें' : 'Add Medicine'}</span>
          </Link>
        </div>
      </div>

      {/* 10-second Toast with Undo */}
      {toast && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl bg-[#0B3B36] text-white text-xs sm:text-sm font-medium flex flex-wrap items-center justify-between gap-3 shadow-md"
        >
          <span>{toast.text}</span>
          <div className="flex items-center gap-2">
            {toast.undoId && (
              <button
                type="button"
                disabled={undoMutation.isPending}
                onClick={() => undoMutation.mutate(toast.undoId!)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ACEED2] text-[#0B3B36] text-xs font-bold hover:bg-white transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'पूर्ववत करें (Undo)' : 'Undo'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-1 rounded-md text-white/80 hover:text-white"
              aria-label="Close notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <AdminCard>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-[#657572] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                lang === 'hi'
                  ? 'दवाई का नाम, सॉल्ट या SKU खोजें...'
                  : 'Search medicine, salt or SKU...'
              }
              aria-label="Search medicine, salt or SKU"
              className="w-full h-[42px] pl-10 pr-9 rounded-xl border border-[#DCE6E1] text-sm bg-white focus:outline-none focus:border-[#007D69]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedQ('');
                  updateUrl({ q: null, page: 1 });
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#657572] hover:bg-[#F5F7F8]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={urlCategory}
            onChange={(e) => updateUrl({ category: e.target.value || null, page: 1 })}
            aria-label="Filter by category"
            className="h-[42px] px-3 rounded-xl border border-[#DCE6E1] text-sm bg-white text-[#172B29]"
          >
            <option value="">{lang === 'hi' ? 'सभी श्रेणियाँ' : 'All Categories'}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={urlStock}
            onChange={(e) => updateUrl({ stock: e.target.value, page: 1 })}
            aria-label="Filter by stock status"
            className="h-[42px] px-3 rounded-xl border border-[#DCE6E1] text-sm bg-white text-[#172B29]"
          >
            <option value="all">{lang === 'hi' ? 'सभी स्टॉक स्थिति' : 'All Stock'}</option>
            <option value="in">{lang === 'hi' ? 'स्टॉक में उपलब्ध' : 'In Stock'}</option>
            <option value="low">{lang === 'hi' ? 'कम स्टॉक' : 'Low Stock'}</option>
            <option value="out">{lang === 'hi' ? 'स्टॉक समाप्त' : 'Out of Stock'}</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedQ('');
                updateUrl({ q: null, category: null, stock: null, page: 1 });
              }}
              className="text-xs font-semibold text-[#007D69] hover:underline px-2"
            >
              {lang === 'hi' ? 'फ़िल्टर हटाएँ' : 'Clear filters'}
            </button>
          )}
        </div>
      </AdminCard>

      {/* Results */}
      {medicinesQuery.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : medicinesQuery.isError ? (
        <EmptyState
          title={lang === 'hi' ? 'दवाइयाँ लोड नहीं हो सकीं' : 'Unable to load medicines'}
          description={(medicinesQuery.error as Error)?.message || 'Please retry.'}
          action={
            <button
              type="button"
              onClick={() => medicinesQuery.refetch()}
              className="px-4 py-2 rounded-xl bg-[#007D69] text-white text-xs font-semibold"
            >
              {lang === 'hi' ? 'पुनः प्रयास करें' : 'Retry'}
            </button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Pill}
          title={lang === 'hi' ? 'कोई दवाई नहीं मिली।' : 'No matching medicines found.'}
          description={
            hasActiveFilters
              ? lang === 'hi'
                ? 'खोज शब्द बदलें या फ़िल्टर हटाएँ।'
                : 'Try adjusting your search or clearing active filters.'
              : lang === 'hi'
                ? 'कैटलॉग शुरू करने के लिए अपनी पहली दवाई जोड़ें।'
                : 'Add your first medicine to start building the catalogue.'
          }
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedQ('');
                  updateUrl({ q: null, category: null, stock: null, page: 1 });
                }}
                className="px-4 py-2 rounded-xl border border-[#E2E8E5] text-xs font-semibold text-[#172B29] hover:bg-[#F5F7F8]"
              >
                {lang === 'hi' ? 'फ़िल्टर हटाएँ' : 'Clear filters'}
              </button>
            ) : (
              <Link
                href="/admin/medicines/new"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#007D69] text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                {lang === 'hi' ? 'दवाई जोड़ें' : 'Add Medicine'}
              </Link>
            )
          }
        />
      ) : (
        <div className="w-full max-w-full min-w-0 space-y-4 box-border">
          {/* Large Desktop Table (>= 920px container width): 7 columns */}
          {containerWidth >= 920 ? (
            <div className="w-full box-border bg-white border border-[#E2E8E5] rounded-[14px]">
              <table className="w-full table-auto box-border text-left border-collapse text-[14px]">
                <thead>
                  <tr className="bg-[#F5F8F7] border-b border-[#E2E8E5] text-[13px] font-semibold text-[#586B66]">
                    <th className="py-3.5 pl-4 pr-3">
                      {lang === 'hi' ? 'दवाई' : 'Medicine'}
                    </th>
                    <th className="py-3.5 px-3">
                      {lang === 'hi' ? 'निर्माता' : 'Manufacturer'}
                    </th>
                    <th className="py-3.5 px-3 whitespace-nowrap">
                      {lang === 'hi' ? 'पैक साइज़' : 'Pack Size'}
                    </th>
                    <th className="py-3.5 px-3 text-right whitespace-nowrap">MRP</th>
                    <th className="py-3.5 px-3 text-right whitespace-nowrap">
                      {lang === 'hi' ? 'बिक्री मूल्य' : 'Selling Price'}
                    </th>
                    <th className="py-3.5 px-3 w-[136px] whitespace-nowrap">
                      {lang === 'hi' ? 'स्टॉक' : 'Stock'}
                    </th>
                    <th className="py-3.5 pl-2 pr-4 w-[140px] text-right whitespace-nowrap">
                      {lang === 'hi' ? 'कार्रवाई' : 'Actions'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E5]">
                  {items.map((m) => {
                    const badge = getStockBadge(m);
                    const catLabel = getCategoryLabel(m.categorySlug);
                    return (
                      <tr key={m.id} className="hover:bg-[#F5FAF8] transition-colors">
                        <td className="py-3.5 pl-4 pr-3 align-top">
                          <div className="flex items-start gap-3 min-w-0">
                            <MedicineImage
                              variant="thumb"
                              size={44}
                              imageUrl={m.imageUrl}
                              medicineName={m.medicineName}
                              form={m.form}
                              packSize={m.packSize}
                              unit={m.unit}
                              className="rounded-xl"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-[#172B29] text-[14px] leading-snug break-words">
                                {formatMedicineTitle(m.medicineName, m.strength)}
                              </p>
                              <p className="text-[12.5px] text-[#657572] leading-snug break-words mt-0.5">
                                {m.salt}
                              </p>
                              <p className="text-[11.5px] font-mono text-[#7C8C88] mt-0.5 whitespace-nowrap">
                                {m.sku}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-[13.5px] text-[#172B29] align-middle">
                          <p className="break-words">{m.manufacturer}</p>
                          {catLabel && (
                            <p className="text-[12px] text-[#657572] capitalize mt-0.5 break-words">
                              {catLabel}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-[13.5px] text-[#172B29] align-middle whitespace-nowrap">
                          {m.packSize}
                        </td>
                        <td className="py-3.5 px-3 text-right text-[13.5px] text-[#657572] tabular-nums whitespace-nowrap align-middle">
                          {formatInr(m.mrpPaise)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-bold text-[#007D69] text-[14px] tabular-nums whitespace-nowrap align-middle">
                          {formatInr(m.sellingPricePaise)}
                        </td>
                        <td className="py-3.5 px-3 w-[136px] align-middle whitespace-nowrap">
                          <span
                            className={`inline-flex items-center w-fit whitespace-nowrap text-[12px] font-semibold px-[10px] py-[6px] rounded-[8px] leading-none ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3.5 pl-2 pr-4 w-[140px] text-right align-middle whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-[6px]">
                            <button
                              type="button"
                              onClick={() => setSelectedMed(m)}
                              title={lang === 'hi' ? 'विवरण देखें' : 'View Details'}
                              aria-label={`View ${m.medicineName}`}
                              className="w-[34px] h-[34px] rounded-lg border border-[#E2E8E5] text-[#536563] hover:bg-white hover:text-[#007D69] inline-flex items-center justify-center transition-colors shrink-0"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <Link
                              href={`/admin/medicines/${m.id}/edit`}
                              title={lang === 'hi' ? 'संपादित करें' : 'Edit Medicine'}
                              aria-label={`Edit ${m.medicineName}`}
                              className="w-[34px] h-[34px] rounded-lg border border-[#E2E8E5] text-[#007D69] hover:bg-[#E5F6F1] inline-flex items-center justify-center transition-colors shrink-0"
                            >
                              <Pencil className="w-4 h-4" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(m)}
                              title={lang === 'hi' ? 'रीसायकल बिन में भेजें' : 'Move to Recycle Bin'}
                              aria-label={`Move ${m.medicineName} to Recycle Bin`}
                              className="w-[34px] h-[34px] rounded-lg border border-[#E2E8E5] text-[#C43D42] hover:bg-red-50 hover:border-red-200 inline-flex items-center justify-center transition-colors shrink-0"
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
          ) : containerWidth >= 700 ? (
            /* Smaller Laptop Table (700px - 919px container width): 6 columns (Price combined) */
            <div className="w-full box-border bg-white border border-[#E2E8E5] rounded-[14px]">
              <table className="w-full table-auto box-border text-left border-collapse text-[14px]">
                <thead>
                  <tr className="bg-[#F5F8F7] border-b border-[#E2E8E5] text-[13px] font-semibold text-[#586B66]">
                    <th className="py-3.5 pl-4 pr-2.5">
                      {lang === 'hi' ? 'दवाई' : 'Medicine'}
                    </th>
                    <th className="py-3.5 px-2.5">
                      {lang === 'hi' ? 'निर्माता' : 'Manufacturer'}
                    </th>
                    <th className="py-3.5 px-2.5 whitespace-nowrap">
                      {lang === 'hi' ? 'पैक साइज़' : 'Pack Size'}
                    </th>
                    <th className="py-3.5 px-2.5 text-right whitespace-nowrap">
                      {lang === 'hi' ? 'मूल्य' : 'Price'}
                    </th>
                    <th className="py-3.5 px-2.5 w-[132px] whitespace-nowrap">
                      {lang === 'hi' ? 'स्टॉक' : 'Stock'}
                    </th>
                    <th className="py-3.5 pl-2 pr-4 w-[140px] text-right whitespace-nowrap">
                      {lang === 'hi' ? 'कार्रवाई' : 'Actions'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E5]">
                  {items.map((m) => {
                    const badge = getStockBadge(m);
                    const catLabel = getCategoryLabel(m.categorySlug);
                    return (
                      <tr key={m.id} className="hover:bg-[#F5FAF8] transition-colors">
                        <td className="py-3.5 pl-4 pr-2.5 align-top">
                          <div className="flex items-start gap-3 min-w-0">
                            <MedicineImage
                              variant="thumb"
                              size={44}
                              imageUrl={m.imageUrl}
                              medicineName={m.medicineName}
                              form={m.form}
                              packSize={m.packSize}
                              unit={m.unit}
                              className="rounded-xl"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-[#172B29] text-[14px] leading-snug break-words">
                                {formatMedicineTitle(m.medicineName, m.strength)}
                              </p>
                              <p className="text-[12px] text-[#657572] break-words mt-0.5">
                                {m.salt}
                              </p>
                              <p className="text-[11px] font-mono text-[#7C8C88] mt-0.5 whitespace-nowrap">
                                {m.sku}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-2.5 text-[13px] text-[#172B29] align-middle">
                          <p className="break-words">{m.manufacturer}</p>
                          {catLabel && (
                            <p className="text-[11.5px] text-[#657572] capitalize mt-0.5 break-words">
                              {catLabel}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-2.5 text-[13px] text-[#172B29] align-middle whitespace-nowrap">
                          {m.packSize}
                        </td>
                        <td className="py-3.5 px-2.5 text-right align-middle whitespace-nowrap">
                          <p className="font-bold text-[#007D69] text-[14px] tabular-nums">
                            {formatInr(m.sellingPricePaise)}
                          </p>
                          <p className="text-[12px] text-[#657572] line-through tabular-nums">
                            {formatInr(m.mrpPaise)}
                          </p>
                        </td>
                        <td className="py-3.5 px-2.5 w-[132px] align-middle whitespace-nowrap">
                          <span
                            className={`inline-flex items-center w-fit whitespace-nowrap text-[12px] font-semibold px-[10px] py-[6px] rounded-[8px] leading-none ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3.5 pl-2 pr-4 w-[140px] text-right align-middle whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-[6px]">
                            <button
                              type="button"
                              onClick={() => setSelectedMed(m)}
                              title={lang === 'hi' ? 'विवरण देखें' : 'View Details'}
                              aria-label={`View ${m.medicineName}`}
                              className="w-[34px] h-[34px] rounded-lg border border-[#E2E8E5] text-[#536563] hover:bg-white hover:text-[#007D69] inline-flex items-center justify-center shrink-0"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <Link
                              href={`/admin/medicines/${m.id}/edit`}
                              title={lang === 'hi' ? 'संपादित करें' : 'Edit Medicine'}
                              aria-label={`Edit ${m.medicineName}`}
                              className="w-[34px] h-[34px] rounded-lg border border-[#E2E8E5] text-[#007D69] hover:bg-[#E5F6F1] inline-flex items-center justify-center shrink-0"
                            >
                              <Pencil className="w-4 h-4" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(m)}
                              title={lang === 'hi' ? 'रीसायकल बिन में भेजें' : 'Move to Recycle Bin'}
                              aria-label={`Move ${m.medicineName} to Recycle Bin`}
                              className="w-[34px] h-[34px] rounded-lg border border-[#E2E8E5] text-[#C43D42] hover:bg-red-50 inline-flex items-center justify-center shrink-0"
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
          ) : (
            /* Tablet & Mobile Cards (< 700px container width) */
            <div className="space-y-3">
              {items.map((m) => {
                const badge = getStockBadge(m);
                const catLabel = getCategoryLabel(m.categorySlug);
                return (
                  <div
                    key={m.id}
                    className="bg-white border border-[#E2E8E5] rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <MedicineImage
                        variant="thumb"
                        size={44}
                        imageUrl={m.imageUrl}
                        medicineName={m.medicineName}
                        form={m.form}
                        packSize={m.packSize}
                        unit={m.unit}
                        className="rounded-xl"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-[#172B29] text-sm break-words">
                          {formatMedicineTitle(m.medicineName, m.strength)}
                        </p>
                        <p className="text-xs text-[#657572] break-words">{m.salt}</p>
                        <p className="text-xs font-mono text-[#7C8C88] mt-0.5 whitespace-nowrap">
                          {m.sku}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center w-fit whitespace-nowrap text-[12px] font-semibold px-[10px] py-[6px] rounded-[8px] leading-none shrink-0 ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-[#536563] bg-[#F6F8F9] rounded-xl p-2.5">
                      <div>
                        <span className="text-[#657572] block">
                          {lang === 'hi' ? 'निर्माता' : 'Manufacturer'}
                        </span>
                        <span className="font-medium text-[#172B29]">{m.manufacturer}</span>
                        {catLabel && (
                          <span className="block text-[11px] text-[#657572] capitalize">
                            {catLabel}
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-[#657572] block">
                          {lang === 'hi' ? 'पैक साइज़' : 'Pack Size'}
                        </span>
                        <span className="font-medium text-[#172B29]">{m.packSize}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#E2E8E5]">
                      <div className="text-xs whitespace-nowrap">
                        <span className="text-[#657572] line-through mr-2 tabular-nums">
                          {formatInr(m.mrpPaise)}
                        </span>
                        <span className="text-sm font-bold text-[#007D69] tabular-nums">
                          {formatInr(m.sellingPricePaise)}
                        </span>
                      </div>
                      <div className="flex items-center gap-[6px]">
                        <button
                          type="button"
                          onClick={() => setSelectedMed(m)}
                          title={lang === 'hi' ? 'विवरण देखें' : 'View Details'}
                          aria-label={`View ${m.medicineName}`}
                          className="w-[34px] h-[34px] rounded-lg border border-[#E2E8E5] text-[#536563] inline-flex items-center justify-center shrink-0"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <Link
                          href={`/admin/medicines/${m.id}/edit`}
                          title={lang === 'hi' ? 'संपादित करें' : 'Edit Medicine'}
                          aria-label={`Edit ${m.medicineName}`}
                          className="w-[34px] h-[34px] rounded-lg border border-[#E2E8E5] text-[#007D69] hover:bg-[#E5F6F1] inline-flex items-center justify-center shrink-0"
                        >
                          <Pencil className="w-4 h-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(m)}
                          title={lang === 'hi' ? 'रीसायकल बिन में भेजें' : 'Move to Recycle Bin'}
                          aria-label={`Move ${m.medicineName} to Recycle Bin`}
                          className="w-[34px] h-[34px] rounded-lg border border-[#E2E8E5] text-[#C43D42] hover:bg-red-50 inline-flex items-center justify-center shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {meta.totalPages > 1 && (
            <div className="bg-white border border-[#E2E8E5] rounded-xl px-4 py-3 flex items-center justify-between text-xs text-[#657572]">
              <span>
                {lang === 'hi'
                  ? `पृष्ठ ${meta.page} / ${meta.totalPages} (${meta.total} उत्पाद)`
                  : `Page ${meta.page} of ${meta.totalPages} (${meta.total} products)`}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={meta.page <= 1}
                  onClick={() => updateUrl({ page: meta.page - 1 })}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E8E5] disabled:opacity-40"
                >
                  {lang === 'hi' ? 'पिछला' : 'Previous'}
                </button>
                <button
                  type="button"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => updateUrl({ page: meta.page + 1 })}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E8E5] disabled:opacity-40"
                >
                  {lang === 'hi' ? 'अगला' : 'Next'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Move to Recycle Bin Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !recycleMutation.isPending && setDeleteTarget(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl border border-[#E2E8E5] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E2E8E5] flex items-center justify-between gap-3">
              <h3 className="text-[17px] font-bold text-[#172B29]">
                {lang === 'hi' ? 'दवाई को रीसायकल बिन में भेजें?' : 'Move medicine to Recycle Bin?'}
              </h3>
              <button
                type="button"
                disabled={recycleMutation.isPending}
                onClick={() => setDeleteTarget(null)}
                className="w-8 h-8 rounded-lg border border-[#E2E8E5] flex items-center justify-center text-[#536563]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-sm text-[#536563] leading-relaxed">
                {lang === 'hi'
                  ? 'यह दवाई आपकी दवाई सूची और सार्वजनिक वेबसाइट से हटा दी जाएगी। आप इसे कभी भी वापस बहाल कर सकते हैं।'
                  : 'This medicine will be removed from your medicine list and public website. You can restore it anytime.'}
              </p>

              <div className="rounded-xl border border-[#E2E8E5] bg-[#F6F8F9] p-3.5 flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl border border-[#E2E8E5] bg-white flex items-center justify-center overflow-hidden shrink-0 p-1">
                  {deleteTarget.imageUrl ? (
                    <Image
                      src={deleteTarget.imageUrl}
                      alt={deleteTarget.medicineName}
                      width={48}
                      height={48}
                      unoptimized
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Pill className="w-5 h-5 text-[#007D69]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 text-xs space-y-0.5">
                  <p className="text-sm font-bold text-[#172B29] truncate">
                    {deleteTarget.medicineName}
                  </p>
                  <p className="font-mono text-[#536563]">SKU: {deleteTarget.sku}</p>
                  <p className="text-[#657572]">
                    {lang === 'hi' ? 'शेष स्टॉक:' : 'Remaining stock:'}{' '}
                    <span className="font-semibold text-[#172B29]">
                      {deleteTarget.availableQuantity ?? 0} {deleteTarget.unit}
                    </span>
                  </p>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#E2E8E5] bg-[#F6F8F9] flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={recycleMutation.isPending}
                onClick={() => setDeleteTarget(null)}
                className="h-[42px] px-4 rounded-xl border border-[#E2E8E5] bg-white text-sm font-semibold text-[#536563]"
              >
                {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={recycleMutation.isPending}
                onClick={() => recycleMutation.mutate(deleteTarget)}
                className="inline-flex items-center gap-1.5 h-[42px] px-4 rounded-xl bg-[#C43D42] hover:bg-[#A62E32] text-white text-sm font-semibold disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {recycleMutation.isPending
                    ? lang === 'hi'
                      ? 'भेजा जा रहा है...'
                      : 'Moving...'
                    : lang === 'hi'
                      ? 'रीसायकल बिन में भेजें'
                      : 'Move to Recycle Bin'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View Medicine Details Modal */}
      {selectedMed && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setSelectedMed(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl border border-[#E2E8E5] p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[#172B29]">{selectedMed.medicineName}</h3>
                <p className="text-xs text-[#657572]">{selectedMed.salt}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMed(null)}
                className="p-1.5 rounded-lg hover:bg-[#F5F7F8]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs border-y border-[#E2E8E5] py-3">
              <div>
                <span className="text-[#657572] block">SKU</span>
                <b className="text-[#172B29] font-mono">{selectedMed.sku}</b>
              </div>
              <div>
                <span className="text-[#657572] block">Form / Pack</span>
                <b className="text-[#172B29]">
                  {selectedMed.form} · {selectedMed.packSize}
                </b>
              </div>
              <div>
                <span className="text-[#657572] block">Manufacturer</span>
                <b className="text-[#172B29]">{selectedMed.manufacturer}</b>
              </div>
              <div>
                <span className="text-[#657572] block">MRP / Selling</span>
                <b className="text-[#007D69]">
                  {formatInr(selectedMed.sellingPricePaise)} (MRP {formatInr(selectedMed.mrpPaise)})
                </b>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Link
                href={`/admin/medicines/${selectedMed.id}/edit`}
                className="px-4 py-2 rounded-xl bg-[#007D69] text-white text-xs font-semibold"
              >
                {lang === 'hi' ? 'दवाई संपादित करें' : 'Edit Medicine'}
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminMedicinesPage() {
  return (
    <Suspense fallback={<LoadingSkeleton rows={6} />}>
      <MedicinesContent />
    </Suspense>
  );
}
