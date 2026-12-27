'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  RotateCcw,
  Save,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, formatInr } from '@/lib/api';
import { STALE_TIMES, adminKeys, useAdminContext } from '@/lib/adminQuery';
import { AdminCard, EmptyState, LoadingSkeleton, StatusBadge } from '@/components/admin/AdminUI';
import { ReviewStatus } from '@/types/api';

interface EditableBatch {
  id: string;
  batchNo: string;
  expiryDate: string;
  quantity: number;
  status: string;
  version: number;
}

interface PricingIssue {
  issueType:
    | 'negative_price'
    | 'exceeds_mrp'
    | 'missing_mrp'
    | 'missing_selling_price'
    | 'missing_both_prices';
  reason: string;
  invalidMrp: boolean;
  invalidSellingPrice: boolean;
}

interface EditableMedicineRow {
  productId: string;
  sku: string;
  medicineName: string;
  salt: string;
  packSize: string;
  unit: string;
  categorySlug: string;
  mrpPaise: number;
  sellingPricePaise: number;
  lowStockThreshold: number;
  availableQuantity: number;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
  version: number;
  pricingIssue?: PricingIssue | null;
  batches: EditableBatch[];
}

interface ExcludedDraftRow {
  productId: string;
  sku: string;
  medicineName: string;
  salt: string;
  packSize: string;
  unit: string;
  mrpPaise: number;
  sellingPricePaise: number;
}

interface EditableStockResponse {
  items: EditableMedicineRow[];
  totalActiveMedicines: number;
  priceIssuesCount: number;
  draftCount: number;
  draftItems: ExcludedDraftRow[];
  status: ReviewStatus;
}

interface PendingRowEdit {
  row: EditableMedicineRow;
  stockStr: string;
  mrpStr: string;
  priceStr: string;
  batchQtyStrs: Record<string, string>;
}

interface ReviewHistoryItem {
  id: string;
  reviewedAt: string;
  reviewedBy: string;
  notes: string;
  totalProducts: number;
  inStockCount: number;
  lowStockCount: number;
  zeroStockCount: number;
  expiredBatchesCount: number;
}

const COPY = {
  en: {
    heading: 'Weekly Stock Update',
    subtitle: 'Edit medicine quantities and selling prices directly like a spreadsheet.',
    lastVerified: 'Last verified',
    nextReview: 'Next review',
    totalMedicines: 'Total medicines',
    modifiedCount: 'Modified medicines',
    uploadExcel: 'Upload Excel',
    downloadStock: 'Download Current Stock',
    searchPlaceholder: 'Search medicine by name, SKU or salt...',
    allCategories: 'All categories',
    allStock: 'All stock',
    inStock: 'In stock',
    lowStock: 'Low stock',
    outOfStock: 'Out of stock',
    priceIssuesFilter: 'Price issues',
    viewIssues: 'View Issues',
    priceIssuesBanner: (n: number) =>
      n === 1 ? '1 medicine requires price correction.' : `${n} medicines require price correction.`,
    excludedDraftsTitle: (n: number) => `Excluded Draft Medicines (${n})`,
    excludedDraftsHint:
      'Unpublished draft medicines are excluded from weekly stock verification and never shown on the public website.',
    colMrp: 'MRP (₹)',
    showModifiedOnly: 'Modified only',
    colMedicine: 'Medicine name',
    colPack: 'Pack size',
    colCurrentStock: 'Current stock',
    colNewStock: 'New stock',
    colCurrentPrice: 'Current selling price',
    colNewPrice: 'New selling price',
    colStatus: 'Status',
    undo: 'Undo',
    batches: 'batches',
    modifiedSummary: (n: number) => `${n} medicine${n === 1 ? '' : 's'} modified`,
    cancel: 'Cancel',
    saveChanges: 'Save Changes',
    verifyPublish: 'Verify & Publish',
    saving: 'Saving...',
    confirmTitle: 'Verify & publish weekly stock?',
    confirmBodyWithEdits: (n: number) =>
      `Save ${n} modified medicine${n === 1 ? '' : 's'} and record this week's physical stock verification?`,
    confirmBodyNoEdits:
      'No quantities or prices were modified. Confirm that you have physically verified current stock and publish this week’s review?',
    confirmAction: 'Confirm & Publish',
    reviewHistory: 'Review History',
    errNegativeStock: 'Stock cannot be negative',
    errInvalidNumber: 'Enter a valid number',
    errExceedsMrp: (mrp: string) => `Cannot exceed MRP (${mrp})`,
    errMissingMrp: 'Missing MRP',
    errMissingSelling: 'Missing selling price',
    errMissingBoth: 'Missing MRP and selling price',
    noRows: 'No medicines match your filters.',
  },
  hi: {
    heading: 'साप्ताहिक स्टॉक अपडेट',
    subtitle: 'स्प्रेडशीट की तरह सीधे दवा की मात्रा और बिक्री मूल्य बदलें।',
    lastVerified: 'पिछली जांच',
    nextReview: 'अगली जांच',
    totalMedicines: 'कुल दवाइयाँ',
    modifiedCount: 'बदली गई दवाइयाँ',
    uploadExcel: 'एक्सेल अपलोड करें',
    downloadStock: 'वर्तमान स्टॉक डाउनलोड करें',
    searchPlaceholder: 'दवा का नाम, SKU या साल्ट खोजें...',
    allCategories: 'सभी श्रेणियाँ',
    allStock: 'सभी स्टॉक',
    inStock: 'स्टॉक में',
    lowStock: 'कम स्टॉक',
    outOfStock: 'स्टॉक समाप्त',
    priceIssuesFilter: 'कीमत त्रुटियाँ',
    viewIssues: 'त्रुटियाँ देखें',
    priceIssuesBanner: (n: number) => `${n} दवाइयों में कीमत सुधार आवश्यक है।`,
    excludedDraftsTitle: (n: number) => `अलग रखे गए ड्राफ्ट (${n})`,
    excludedDraftsHint:
      'अप्रकाशित ड्राफ्ट दवाइयाँ साप्ताहिक सत्यापन से बाहर रखी जाती हैं और ग्राहक वेबसाइट पर नहीं दिखतीं।',
    colMrp: 'MRP (₹)',
    showModifiedOnly: 'केवल बदली गई',
    colMedicine: 'दवा का नाम',
    colPack: 'पैक साइज',
    colCurrentStock: 'वर्तमान स्टॉक',
    colNewStock: 'नया स्टॉक',
    colCurrentPrice: 'वर्तमान बिक्री मूल्य',
    colNewPrice: 'नया बिक्री मूल्य',
    colStatus: 'स्थिति',
    undo: 'पूर्ववत',
    batches: 'बैच',
    modifiedSummary: (n: number) => `${n} दवा${n === 1 ? '' : 'इयाँ'} बदली गईं`,
    cancel: 'रद्द करें',
    saveChanges: 'बदलाव सहेजें',
    verifyPublish: 'सत्यापित करें और प्रकाशित करें',
    saving: 'सहेजा जा रहा है...',
    confirmTitle: 'साप्ताहिक स्टॉक सत्यापित और प्रकाशित करें?',
    confirmBodyWithEdits: (n: number) =>
      `${n} बदली गई दवा${n === 1 ? '' : 'इयों'} को सहेजें और इस सप्ताह का भौतिक स्टॉक सत्यापन दर्ज करें?`,
    confirmBodyNoEdits:
      'कोई मात्रा या कीमत नहीं बदली गई है। पुष्टि करें कि आपने वर्तमान स्टॉक की जांच कर ली है और इस सप्ताह की समीक्षा प्रकाशित करें?',
    confirmAction: 'पुष्टि और प्रकाशित करें',
    reviewHistory: 'पिछली जांच का विवरण',
    errNegativeStock: 'स्टॉक शून्य से कम नहीं हो सकता',
    errInvalidNumber: 'मान्य संख्या लिखें',
    errExceedsMrp: (mrp: string) => `MRP (${mrp}) से अधिक नहीं हो सकता`,
    errMissingMrp: 'MRP दर्ज करें',
    errMissingSelling: 'बिक्री मूल्य दर्ज करें',
    errMissingBoth: 'MRP और बिक्री मूल्य दर्ज करें',
    noRows: 'आपके फ़िल्टर से कोई दवा मेल नहीं खाती।',
  },
} as const;

function computeStatus(qty: number, threshold: number): 'in_stock' | 'low_stock' | 'out_of_stock' {
  if (qty <= 0) return 'out_of_stock';
  if (qty <= threshold) return 'low_stock';
  return 'in_stock';
}

export default function AdminWeeklyStockUpdatePage() {
  const ctx = useAdminContext();
  const lang = ctx?.lang ?? 'en';
  const t = COPY[lang];
  const queryClient = useQueryClient();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [category, setCategory] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [modifiedOnly, setModifiedOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [edits, setEdits] = useState<Record<string, PendingRowEdit>>({});
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string; showViewIssues?: boolean } | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('filter') === 'issues') {
        queueMicrotask(() => setStockFilter('issues'));
      }
    }
  }, []);

  const stockInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const priceInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    const timer = setTimeout(() => {
      if (debouncedQ !== searchInput) {
        setDebouncedQ(searchInput);
        setPage(1);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, debouncedQ]);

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

  const stockQuery = useQuery({
    queryKey: ['admin', 'weekly-editable-stock', debouncedQ, category, stockFilter, page],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        q: debouncedQ.trim(),
        category,
        stockFilter,
        page: String(page),
        limit: '25',
      });
      const res = await apiFetch<EditableStockResponse>(
        `/admin/reviews/editable-stock?${params.toString()}`,
        { signal }
      );
      if (!res.ok || !res.data) throw new Error(res.error?.message || 'Failed to load stock');
      return {
        ...res.data,
        meta: res.meta || { page, totalPages: 1, total: 0 },
      };
    },
    staleTime: STALE_TIMES.inventory,
    placeholderData: (prev) => prev,
  });

  const historyQuery = useQuery({
    queryKey: adminKeys.reviews(),
    queryFn: async ({ signal }) => {
      const res = await apiFetch<{ history: ReviewHistoryItem[] }>('/admin/reviews', { signal });
      return res.ok && res.data ? res.data.history : [];
    },
    enabled: historyOpen,
    staleTime: STALE_TIMES.dashboard,
  });

  // Check if a PendingRowEdit actually differs from original row
  const isEditModified = (e: PendingRowEdit): boolean => {
    const stockNum = Number(e.stockStr);
    const mrpPaise = Math.round(Number(e.mrpStr) * 100);
    const pricePaise = Math.round(Number(e.priceStr) * 100);
    if (Number.isFinite(stockNum) && stockNum !== e.row.availableQuantity) return true;
    if (Number.isFinite(mrpPaise) && mrpPaise !== e.row.mrpPaise) return true;
    if (Number.isFinite(pricePaise) && pricePaise !== e.row.sellingPricePaise) return true;
    for (const b of e.row.batches) {
      const bVal = Number(e.batchQtyStrs[b.id]);
      if (Number.isFinite(bVal) && bVal !== b.quantity) return true;
    }
    return false;
  };

  const getRowValidationError = (
    row: EditableMedicineRow,
    edit: PendingRowEdit | undefined
  ): { stockErr?: string; mrpErr?: string; priceErr?: string; issueReason?: string } => {
    const out: { stockErr?: string; mrpErr?: string; priceErr?: string; issueReason?: string } = {};
    const stockStr = edit ? edit.stockStr.trim() : String(row.availableQuantity);
    const mrpStr = edit ? edit.mrpStr.trim() : (row.mrpPaise / 100).toFixed(2);
    const priceStr = edit ? edit.priceStr.trim() : (row.sellingPricePaise / 100).toFixed(2);

    const stockNum = Number(stockStr);
    if (edit) {
      if (stockStr === '' || !Number.isInteger(stockNum)) {
        out.stockErr = t.errInvalidNumber;
      } else if (stockNum < 0) {
        out.stockErr = t.errNegativeStock;
      }
      for (const b of row.batches) {
        const bs = (edit.batchQtyStrs[b.id] ?? '').trim();
        if (bs === '' || !Number.isInteger(Number(bs)) || Number(bs) < 0) {
          out.stockErr = Number(bs) < 0 ? t.errNegativeStock : t.errInvalidNumber;
        }
      }
    }

    const mrpNum = Number(mrpStr);
    const pNum = Number(priceStr);
    const effectiveQty = Number.isFinite(stockNum) && stockNum >= 0 ? stockNum : row.availableQuantity;
    const effectiveMrpPaise = Number.isFinite(mrpNum) ? Math.round(mrpNum * 100) : -1;
    const effectivePricePaise = Number.isFinite(pNum) ? Math.round(pNum * 100) : -1;

    if (mrpStr === '' || !Number.isFinite(mrpNum) || mrpNum < 0) {
      out.mrpErr = t.errInvalidNumber;
      out.issueReason = t.errInvalidNumber;
    }
    if (priceStr === '' || !Number.isFinite(pNum) || pNum < 0) {
      out.priceErr = t.errInvalidNumber;
      out.issueReason = t.errInvalidNumber;
    }

    if (!out.mrpErr && !out.priceErr) {
      if (effectivePricePaise > effectiveMrpPaise) {
        out.priceErr = t.errExceedsMrp(formatInr(effectiveMrpPaise));
        out.issueReason = t.errExceedsMrp(formatInr(effectiveMrpPaise));
      } else if (effectiveQty > 0) {
        if (effectiveMrpPaise <= 0 && effectivePricePaise <= 0) {
          out.mrpErr = t.errMissingMrp;
          out.priceErr = t.errMissingSelling;
          out.issueReason = t.errMissingBoth;
        } else if (effectiveMrpPaise <= 0) {
          out.mrpErr = t.errMissingMrp;
          out.issueReason = t.errMissingMrp;
        } else if (effectivePricePaise <= 0) {
          out.priceErr = t.errMissingSelling;
          out.issueReason = t.errMissingSelling;
        }
      }
    }
    return out;
  };

  const modifiedEdits = useMemo(
    () => Object.values(edits).filter(isEditModified),
    [edits]
  );

  const hasValidationErrors = useMemo(
    () =>
      Object.values(edits).some((e) => {
        const errs = getRowValidationError(e.row, e);
        return Boolean(errs.stockErr || errs.mrpErr || errs.priceErr);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [edits, lang]
  );

  useEffect(() => {
    ctx?.setHasUnsavedChanges(modifiedEdits.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modifiedEdits.length]);

  const buildEditForRow = (row: EditableMedicineRow): PendingRowEdit => {
    const existing = edits[row.productId];
    if (existing) return existing;
    const batchQtyStrs: Record<string, string> = {};
    for (const b of row.batches) batchQtyStrs[b.id] = String(b.quantity);
    return {
      row,
      stockStr: String(row.availableQuantity),
      mrpStr: (row.mrpPaise / 100).toFixed(2),
      priceStr: (row.sellingPricePaise / 100).toFixed(2),
      batchQtyStrs,
    };
  };

  const handleStockChange = (row: EditableMedicineRow, val: string) => {
    const base = buildEditForRow(row);
    setEdits((prev) => ({
      ...prev,
      [row.productId]: { ...base, stockStr: val },
    }));
  };

  const handleMrpChange = (row: EditableMedicineRow, val: string) => {
    const base = buildEditForRow(row);
    setEdits((prev) => ({
      ...prev,
      [row.productId]: { ...base, mrpStr: val },
    }));
  };

  const handlePriceChange = (row: EditableMedicineRow, val: string) => {
    const base = buildEditForRow(row);
    setEdits((prev) => ({
      ...prev,
      [row.productId]: { ...base, priceStr: val },
    }));
  };

  const handleBatchQtyChange = (row: EditableMedicineRow, batchId: string, val: string) => {
    const base = buildEditForRow(row);
    const nextBatches = { ...base.batchQtyStrs, [batchId]: val };
    const sum = row.batches.reduce((acc, b) => {
      const n = Number(nextBatches[b.id]);
      return acc + (Number.isFinite(n) && n >= 0 ? n : 0);
    }, 0);
    setEdits((prev) => ({
      ...prev,
      [row.productId]: {
        ...base,
        batchQtyStrs: nextBatches,
        stockStr: String(sum),
      },
    }));
  };

  const handleUndoRow = (productId: string) => {
    setEdits((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const buildBulkPayload = () => {
    return modifiedEdits.map((e) => {
      const newMrpPaise = Math.round(Number(e.mrpStr) * 100);
      const newSellingPricePaise = Math.round(Number(e.priceStr) * 100);
      const anyBatchEdited = e.row.batches.some(
        (b) => Number(e.batchQtyStrs[b.id]) !== b.quantity
      );
      if (anyBatchEdited) {
        return {
          productId: e.row.productId,
          productVersion: e.row.version,
          newMrpPaise,
          newSellingPricePaise,
          batchUpdates: e.row.batches.map((b) => ({
            batchId: b.id,
            batchVersion: b.version,
            newQuantity: Number(e.batchQtyStrs[b.id]),
          })),
        };
      }
      return {
        productId: e.row.productId,
        productVersion: e.row.version,
        newMrpPaise,
        newSellingPricePaise,
        newTotalQuantity: Number(e.stockStr),
      };
    });
  };

  const invalidateAllInventory = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'weekly-editable-stock'] });
    queryClient.invalidateQueries({ queryKey: adminKeys.reviews() });
    queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'stock'] });
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'medicines'] });
    queryClient.invalidateQueries({ queryKey: adminKeys.notifications() });
  };

  const saveChangesMutation = useMutation({
    mutationFn: async () => {
      if (modifiedEdits.length === 0) return { updatedMedicines: 0 };
      const res = await apiFetch<{ updatedMedicines: number }>('/admin/reviews/bulk-update', {
        method: 'POST',
        body: JSON.stringify({ updates: buildBulkPayload() }),
      });
      if (!res.ok) throw new Error(res.error?.message || 'Failed to save changes');
      return res.data!;
    },
    onSuccess: (data) => {
      setEdits({});
      setToast({
        type: 'ok',
        text: `Saved changes for ${data.updatedMedicines} medicine${data.updatedMedicines === 1 ? '' : 's'}. Public website updated.`,
      });
      invalidateAllInventory();
    },
    onError: (err: Error) => {
      setToast({ type: 'err', text: err.message });
    },
  });

  const verifyPublishMutation = useMutation({
    mutationFn: async () => {
      if (modifiedEdits.length > 0) {
        const saveRes = await apiFetch('/admin/reviews/bulk-update', {
          method: 'POST',
          body: JSON.stringify({ updates: buildBulkPayload() }),
        });
        if (!saveRes.ok) throw new Error(saveRes.error?.message || 'Failed to save changes');
      }
      const res = await apiFetch('/admin/reviews', {
        method: 'POST',
        body: JSON.stringify({ notes: '' }),
      });
      if (!res.ok) throw new Error(res.error?.message || 'Verification failed');
    },
    onSuccess: () => {
      setEdits({});
      setConfirmOpen(false);
      setToast({
        type: 'ok',
        text: 'Weekly stock verified and published to customer website.',
      });
      invalidateAllInventory();
    },
    onError: (err: Error) => {
      setConfirmOpen(false);
      const isPriceError = err.message.toLowerCase().includes('price correction');
      setToast({ type: 'err', text: err.message, showViewIssues: isPriceError });
    },
  });

  const displayedRows: EditableMedicineRow[] = useMemo(() => {
    if (modifiedOnly) {
      return modifiedEdits.map((e) => e.row);
    }
    return stockQuery.data?.items || [];
  }, [modifiedOnly, modifiedEdits, stockQuery.data?.items]);

  const handleEnterKey = (
    e: React.KeyboardEvent<HTMLInputElement>,
    idx: number,
    col: 'stock' | 'price'
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const nextRow = displayedRows[idx + 1];
      if (!nextRow) return;
      const target =
        col === 'stock'
          ? stockInputRefs.current[nextRow.productId]
          : priceInputRefs.current[nextRow.productId];
      target?.focus();
    }
  };

  if (stockQuery.isLoading && !stockQuery.data) {
    return <LoadingSkeleton rows={7} />;
  }

  const status = stockQuery.data?.status;
  const totalActive = stockQuery.data?.totalActiveMedicines ?? 0;
  const meta = stockQuery.data?.meta || { page: 1, totalPages: 1, total: 0 };

  return (
    <div className="space-y-4 pb-24">
      {/* 1. Compact Header */}
      <div className="bg-white border border-[#E2E8E5] rounded-[14px] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[20px] sm:text-[22px] font-bold text-[#172B29]">{t.heading}</h2>
            <p className="text-xs sm:text-sm text-[#657572] mt-0.5">{t.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/import-export"
              className="inline-flex items-center gap-1.5 h-[40px] px-3.5 rounded-xl border border-[#E2E8E5] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29]"
            >
              <Upload className="w-3.5 h-3.5 text-[#007D69]" />
              <span>{t.uploadExcel}</span>
            </Link>
            <a
              href="/api/v1/admin/reviews/current/excel"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 h-[40px] px-3.5 rounded-xl border border-[#E2E8E5] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29]"
            >
              <Download className="w-3.5 h-3.5 text-[#007D69]" />
              <span>{t.downloadStock}</span>
            </a>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-[#E2E8E5] text-xs">
          <div>
            <span className="text-[#657572] block">{t.lastVerified}</span>
            <b className="text-sm text-[#172B29]">
              {status?.lastReviewedAtIst || 'Not yet verified'}
            </b>
          </div>
          <div>
            <span className="text-[#657572] block">{t.nextReview}</span>
            <b className="text-sm text-[#172B29]">{status?.dueDateIst || 'After verification'}</b>
          </div>
          <div>
            <span className="text-[#657572] block">{t.totalMedicines}</span>
            <b className="text-sm text-[#172B29] tabular-nums">{totalActive}</b>
          </div>
          <div>
            <span className="text-[#657572] block">{t.modifiedCount}</span>
            <b
              className={`text-sm tabular-nums ${
                modifiedEdits.length > 0 ? 'text-[#007D69]' : 'text-[#172B29]'
              }`}
            >
              {modifiedEdits.length}
            </b>
          </div>
        </div>
      </div>

      {(stockQuery.data?.priceIssuesCount ?? 0) > 0 && (
        <div className="px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{t.priceIssuesBanner(stockQuery.data?.priceIssuesCount ?? 0)}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setStockFilter('issues');
              setModifiedOnly(false);
              setPage(1);
            }}
            className="h-[34px] px-3.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold transition-colors"
          >
            {t.viewIssues}
          </button>
        </div>
      )}

      {toast && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            toast.type === 'ok'
              ? 'bg-[#D7F5E9] border-[#007D69]/20 text-[#103C36]'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{toast.text}</span>
          <div className="flex items-center gap-2">
            {toast.showViewIssues && (
              <button
                type="button"
                onClick={() => {
                  setStockFilter('issues');
                  setModifiedOnly(false);
                  setPage(1);
                  setToast(null);
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-700 text-white text-xs font-bold hover:bg-rose-800"
              >
                {t.viewIssues}
              </button>
            )}
            <button type="button" onClick={() => setToast(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <AdminCard>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#657572] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className="w-full h-[42px] pl-9 pr-8 rounded-xl border border-[#DCE6E1] text-sm bg-white focus:outline-none focus:border-[#007D69]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedQ('');
                  setPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#657572]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            aria-label={t.allCategories}
            className="h-[42px] px-3 rounded-xl border border-[#DCE6E1] text-sm bg-white"
          >
            <option value="">{t.allCategories}</option>
            {(categoriesQuery.data || []).map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={stockFilter}
            onChange={(e) => {
              setStockFilter(e.target.value);
              setPage(1);
            }}
            aria-label={t.allStock}
            className="h-[42px] px-3 rounded-xl border border-[#DCE6E1] text-sm bg-white"
          >
            <option value="all">{t.allStock}</option>
            <option value="in_stock">{t.inStock}</option>
            <option value="low_stock">{t.lowStock}</option>
            <option value="out_of_stock">{t.outOfStock}</option>
            <option value="issues">
              {t.priceIssuesFilter}
              {(stockQuery.data?.priceIssuesCount ?? 0) > 0
                ? ` (${stockQuery.data?.priceIssuesCount})`
                : ''}
            </option>
          </select>

          <button
            type="button"
            onClick={() => setModifiedOnly((v) => !v)}
            className={`h-[42px] px-3.5 rounded-xl text-xs font-semibold border transition-colors ${
              modifiedOnly
                ? 'bg-[#007D69] text-white border-[#007D69]'
                : 'bg-white text-[#536563] border-[#DCE6E1] hover:bg-[#F5F7F8]'
            }`}
          >
            {t.showModifiedOnly} ({modifiedEdits.length})
          </button>
        </div>
      </AdminCard>

      {/* 2. Excel-like Editable Stock Table */}
      {displayedRows.length === 0 ? (
        <EmptyState title={t.noRows} />
      ) : (
        <>
          {/* Desktop Spreadsheet Table */}
          <div className="hidden md:block bg-white border border-[#E2E8E5] rounded-[14px] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-[#F5F8F7] border-b border-[#E2E8E5] text-xs font-semibold text-[#586B66]">
                  <tr>
                    <th className="py-3.5 px-4">{t.colMedicine}</th>
                    <th className="py-3.5 px-3">{t.colPack}</th>
                    <th className="py-3.5 px-3 text-right">{t.colCurrentStock}</th>
                    <th className="py-3.5 px-3 w-32">{t.colNewStock}</th>
                    <th className="py-3.5 px-3 w-32">{t.colMrp}</th>
                    <th className="py-3.5 px-3 w-36">{t.colNewPrice}</th>
                    <th className="py-3.5 px-3">{t.colStatus}</th>
                    <th className="py-3.5 px-3 text-right">{t.undo}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E5]">
                  {displayedRows.map((row, idx) => {
                    const edit = edits[row.productId];
                    const modified = Boolean(edit && isEditModified(edit));
                    const stockVal = edit ? edit.stockStr : String(row.availableQuantity);
                    const mrpVal = edit ? edit.mrpStr : (row.mrpPaise / 100).toFixed(2);
                    const priceVal = edit
                      ? edit.priceStr
                      : (row.sellingPricePaise / 100).toFixed(2);
                    const errs = getRowValidationError(row, edit);

                    const liveQty = Number.isFinite(Number(stockVal))
                      ? Math.max(0, Number(stockVal))
                      : row.availableQuantity;
                    const liveStatus = computeStatus(liveQty, row.lowStockThreshold);
                    const isExpanded = Boolean(expandedRows[row.productId]);

                    return (
                      <React.Fragment key={row.productId}>
                        <tr
                          className={
                            modified ? 'bg-[#E5F6F1]/75' : 'hover:bg-[#F5FAF8]'
                          }
                        >
                          <td className="py-2.5 px-4">
                            <div className="flex items-start gap-2">
                              {row.batches.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedRows((p) => ({
                                      ...p,
                                      [row.productId]: !p[row.productId],
                                    }))
                                  }
                                  className="mt-0.5 p-1 rounded hover:bg-black/5 text-[#536563]"
                                  title="Expand batches"
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                              <div className="min-w-0">
                                <p className="font-semibold text-[#172B29]">{row.medicineName}</p>
                                <p className="text-xs text-[#657572]">
                                  {row.sku} · {row.salt}
                                  {row.batches.length > 1 && (
                                    <span className="ml-1.5 text-[#007D69] font-medium">
                                      ({row.batches.length} {t.batches})
                                    </span>
                                  )}
                                </p>
                                {errs.issueReason && (
                                  <p className="text-[11px] font-semibold text-[#C43D42] mt-0.5 flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                    <span>{errs.issueReason}</span>
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-xs text-[#536563]">{row.packSize}</td>
                          <td className="py-2.5 px-3 text-right text-sm font-medium text-[#536563] tabular-nums">
                            {row.availableQuantity}
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              ref={(el) => {
                                stockInputRefs.current[row.productId] = el;
                              }}
                              type="number"
                              inputMode="numeric"
                              min="0"
                              value={stockVal}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => handleStockChange(row, e.target.value)}
                              onKeyDown={(e) => handleEnterKey(e, idx, 'stock')}
                              aria-label={`${t.colNewStock} ${row.medicineName}`}
                              className={`w-28 h-[40px] px-2.5 rounded-lg border text-right text-sm font-semibold tabular-nums bg-white focus:outline-none focus:ring-2 ${
                                errs.stockErr
                                  ? 'border-[#C43D42] focus:ring-rose-200'
                                  : 'border-[#DCE6E1] focus:border-[#007D69] focus:ring-[#D7F5E9]'
                              }`}
                            />
                            {errs.stockErr && (
                              <p className="text-[11px] text-[#C43D42] mt-0.5">{errs.stockErr}</p>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              inputMode="decimal"
                              step="0.01"
                              min="0"
                              value={mrpVal}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => handleMrpChange(row, e.target.value)}
                              aria-label={`${t.colMrp} ${row.medicineName}`}
                              className={`w-28 h-[40px] px-2.5 rounded-lg border text-right text-sm font-semibold tabular-nums bg-white focus:outline-none focus:ring-2 ${
                                errs.mrpErr
                                  ? 'border-[#C43D42] bg-rose-50/40 focus:ring-rose-200'
                                  : 'border-[#DCE6E1] focus:border-[#007D69] focus:ring-[#D7F5E9]'
                              }`}
                            />
                            {errs.mrpErr && (
                              <p className="text-[11px] text-[#C43D42] mt-0.5">{errs.mrpErr}</p>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              ref={(el) => {
                                priceInputRefs.current[row.productId] = el;
                              }}
                              type="number"
                              inputMode="decimal"
                              step="0.01"
                              min="0"
                              value={priceVal}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => handlePriceChange(row, e.target.value)}
                              onKeyDown={(e) => handleEnterKey(e, idx, 'price')}
                              aria-label={`${t.colNewPrice} ${row.medicineName}`}
                              className={`w-32 h-[40px] px-2.5 rounded-lg border text-right text-sm font-semibold tabular-nums bg-white focus:outline-none focus:ring-2 ${
                                errs.priceErr
                                  ? 'border-[#C43D42] bg-rose-50/40 focus:ring-rose-200'
                                  : 'border-[#DCE6E1] focus:border-[#007D69] focus:ring-[#D7F5E9]'
                              }`}
                            />
                            {errs.priceErr && (
                              <p className="text-[11px] text-[#C43D42] mt-0.5">{errs.priceErr}</p>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            {liveStatus === 'in_stock' ? (
                              <StatusBadge tone="success">{t.inStock}</StatusBadge>
                            ) : liveStatus === 'low_stock' ? (
                              <StatusBadge tone="warning">{t.lowStock}</StatusBadge>
                            ) : (
                              <StatusBadge tone="danger">{t.outOfStock}</StatusBadge>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {modified && (
                              <button
                                type="button"
                                onClick={() => handleUndoRow(row.productId)}
                                title={t.undo}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#007D69]/30 bg-white text-xs font-semibold text-[#007D69] hover:bg-[#D7F5E9]"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>{t.undo}</span>
                              </button>
                            )}
                          </td>
                        </tr>

                        {/* Expandable Multi-Batch Breakdown */}
                        {isExpanded && row.batches.length > 0 && (
                          <tr className="bg-[#F5FAF8]">
                            <td colSpan={8} className="px-10 py-3">
                              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                {row.batches.map((b) => {
                                  const bStr =
                                    edit?.batchQtyStrs[b.id] ?? String(b.quantity);
                                  return (
                                    <div
                                      key={b.id}
                                      className="flex items-center justify-between gap-2 bg-white border border-[#E2E8E5] rounded-lg px-3 py-2 text-xs"
                                    >
                                      <div>
                                        <p className="font-mono font-semibold text-[#172B29]">
                                          {b.batchNo}
                                        </p>
                                        <p className="text-[11px] text-[#657572]">
                                          Exp:{' '}
                                          {new Date(b.expiryDate).toLocaleDateString('en-IN')}
                                        </p>
                                      </div>
                                      <input
                                        type="number"
                                        inputMode="numeric"
                                        min="0"
                                        value={bStr}
                                        onFocus={(e) => e.target.select()}
                                        onChange={(e) =>
                                          handleBatchQtyChange(row, b.id, e.target.value)
                                        }
                                        className="w-20 h-8 px-2 rounded border border-[#DCE6E1] text-right font-semibold"
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Compact Editable Rows */}
          <div className="md:hidden space-y-3">
            {displayedRows.map((row) => {
              const edit = edits[row.productId];
              const modified = Boolean(edit && isEditModified(edit));
              const stockVal = edit ? edit.stockStr : String(row.availableQuantity);
              const mrpVal = edit ? edit.mrpStr : (row.mrpPaise / 100).toFixed(2);
              const priceVal = edit ? edit.priceStr : (row.sellingPricePaise / 100).toFixed(2);
              const errs = getRowValidationError(row, edit);
              const liveQty = Number.isFinite(Number(stockVal))
                ? Math.max(0, Number(stockVal))
                : row.availableQuantity;
              const liveStatus = computeStatus(liveQty, row.lowStockThreshold);

              return (
                <div
                  key={row.productId}
                  className={`border rounded-[14px] p-4 space-y-3 ${
                    modified
                      ? 'bg-[#E5F6F1]/75 border-[#007D69]/40'
                      : 'bg-white border-[#E2E8E5]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm text-[#172B29]">{row.medicineName}</p>
                      <p className="text-xs text-[#657572]">
                        {row.packSize} · {row.sku}
                      </p>
                      {errs.issueReason && (
                        <p className="text-[11px] font-semibold text-[#C43D42] mt-0.5">
                          {errs.issueReason}
                        </p>
                      )}
                    </div>
                    {liveStatus === 'in_stock' ? (
                      <StatusBadge tone="success">{t.inStock}</StatusBadge>
                    ) : liveStatus === 'low_stock' ? (
                      <StatusBadge tone="warning">{t.lowStock}</StatusBadge>
                    ) : (
                      <StatusBadge tone="danger">{t.outOfStock}</StatusBadge>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-[#657572] block mb-1">
                        {t.colNewStock} (Cur: {row.availableQuantity})
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={stockVal}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => handleStockChange(row, e.target.value)}
                        className="w-full h-[42px] px-3 rounded-lg border border-[#DCE6E1] bg-white text-sm font-semibold"
                      />
                      {errs.stockErr && (
                        <p className="text-[11px] text-[#C43D42] mt-0.5">{errs.stockErr}</p>
                      )}
                    </div>
                    <div>
                      <label className="text-[11px] text-[#657572] block mb-1">{t.colMrp}</label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        value={mrpVal}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => handleMrpChange(row, e.target.value)}
                        className={`w-full h-[42px] px-3 rounded-lg border bg-white text-sm font-semibold ${
                          errs.mrpErr ? 'border-[#C43D42] bg-rose-50/40' : 'border-[#DCE6E1]'
                        }`}
                      />
                      {errs.mrpErr && (
                        <p className="text-[11px] text-[#C43D42] mt-0.5">{errs.mrpErr}</p>
                      )}
                    </div>
                    <div>
                      <label className="text-[11px] text-[#657572] block mb-1">
                        {t.colNewPrice}
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        value={priceVal}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => handlePriceChange(row, e.target.value)}
                        className={`w-full h-[42px] px-3 rounded-lg border bg-white text-sm font-semibold ${
                          errs.priceErr ? 'border-[#C43D42] bg-rose-50/40' : 'border-[#DCE6E1]'
                        }`}
                      />
                      {errs.priceErr && (
                        <p className="text-[11px] text-[#C43D42] mt-0.5">{errs.priceErr}</p>
                      )}
                    </div>
                  </div>

                  {modified && (
                    <button
                      type="button"
                      onClick={() => handleUndoRow(row.productId)}
                      className="text-xs font-semibold text-[#007D69] inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t.undo}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Pagination */}
          {!modifiedOnly && (meta.totalPages ?? 1) > 1 && (
            <div className="flex items-center justify-between text-xs text-[#657572] px-1">
              <span>
                Page {meta.page ?? 1} of {meta.totalPages ?? 1} ({meta.total ?? 0} medicines)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={(meta.page ?? 1) <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[#E2E8E5] disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={(meta.page ?? 1) >= (meta.totalPages ?? 1)}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[#E2E8E5] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Excluded Draft Medicines */}
      {(stockQuery.data?.draftCount ?? 0) > 0 && (
        <AdminCard>
          <button
            type="button"
            onClick={() => setDraftsOpen((v) => !v)}
            className="w-full flex items-center justify-between text-left"
          >
            <div>
              <span className="text-sm font-bold text-[#172B29]">
                {t.excludedDraftsTitle(stockQuery.data?.draftCount ?? 0)}
              </span>
              <p className="text-xs text-[#657572] mt-0.5">{t.excludedDraftsHint}</p>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-[#536563] transition-transform shrink-0 ${
                draftsOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {draftsOpen && (
            <div className="mt-3 overflow-x-auto border border-[#E2E8E5] rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F5F8F7] text-[#586B66] border-b border-[#E2E8E5]">
                  <tr>
                    <th className="py-2.5 px-3">{t.colMedicine}</th>
                    <th className="py-2.5 px-3">{t.colPack}</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8E5]">
                  {(stockQuery.data?.draftItems || []).map((d) => (
                    <tr key={d.productId}>
                      <td className="py-2 px-3">
                        <p className="font-semibold text-[#172B29]">{d.medicineName}</p>
                        <p className="text-[11px] text-[#657572]">
                          {d.sku} · {d.salt}
                        </p>
                      </td>
                      <td className="py-2 px-3 text-[#536563]">{d.packSize}</td>
                      <td className="py-2 px-3">
                        <StatusBadge tone="neutral">Draft (Not published)</StatusBadge>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <Link
                          href={`/admin/medicines/${d.productId}/edit`}
                          className="inline-flex items-center gap-1 text-[#007D69] font-semibold hover:underline"
                        >
                          <span>Edit</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      )}

      {/* Collapsible Review History */}
      <AdminCard>
        <button
          type="button"
          onClick={() => setHistoryOpen((v) => !v)}
          className="w-full flex items-center justify-between text-left"
        >
          <span className="text-sm font-bold text-[#172B29]">{t.reviewHistory}</span>
          <ChevronDown
            className={`w-4 h-4 text-[#536563] transition-transform ${
              historyOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {historyOpen && (
          <div className="mt-3">
            {historyQuery.isLoading ? (
              <LoadingSkeleton rows={3} />
            ) : (historyQuery.data || []).length === 0 ? (
              <p className="text-xs text-[#657572]">No verified reviews yet.</p>
            ) : (
              <div className="overflow-x-auto border border-[#E2E8E5] rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F5F8F7] text-[#586B66] border-b border-[#E2E8E5]">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Verified by</th>
                      <th className="py-2.5 px-3 text-right">Total</th>
                      <th className="py-2.5 px-3 text-right">In / Low / Out</th>
                      <th className="py-2.5 px-3 text-right">Reports</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8E5]">
                    {(historyQuery.data || []).map((h) => (
                      <tr key={h.id}>
                        <td className="py-2 px-3">{new Date(h.reviewedAt).toLocaleString('en-IN')}</td>
                        <td className="py-2 px-3">{h.reviewedBy}</td>
                        <td className="py-2 px-3 text-right font-semibold">{h.totalProducts}</td>
                        <td className="py-2 px-3 text-right">
                          {h.inStockCount} / {h.lowStockCount} / {h.zeroStockCount}
                        </td>
                        <td className="py-2 px-3 text-right space-x-2">
                          <a
                            href={`/api/v1/admin/reviews/${h.id}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#007D69] font-semibold hover:underline"
                          >
                            PDF
                          </a>
                          <a
                            href={`/api/v1/admin/reviews/${h.id}/excel`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#536563] font-semibold hover:underline"
                          >
                            Excel
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </AdminCard>

      {/* 5. Sticky Bottom Action Bar */}
      <div
        className={`fixed bottom-0 left-0 right-0 z-30 bg-[#103C36] text-white border-t border-white/10 px-4 md:px-6 xl:px-8 py-3 shadow-xl transition-[left] duration-200 ${
          ctx?.sidebarCollapsed ? 'lg:left-[72px]' : 'lg:left-[240px]'
        }`}
      >
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs sm:text-sm font-semibold">
            {t.modifiedSummary(modifiedEdits.length)}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={modifiedEdits.length === 0 || saveChangesMutation.isPending}
              onClick={() => setEdits({})}
              className="h-[40px] px-4 rounded-xl border border-white/25 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-40"
            >
              {t.cancel}
            </button>
            <button
              type="button"
              disabled={
                modifiedEdits.length === 0 ||
                hasValidationErrors ||
                saveChangesMutation.isPending
              }
              onClick={() => saveChangesMutation.mutate()}
              className="inline-flex items-center gap-1.5 h-[40px] px-4 rounded-xl bg-white text-[#103C36] hover:bg-[#D7F5E9] text-xs font-bold disabled:opacity-40"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saveChangesMutation.isPending ? t.saving : t.saveChanges}</span>
            </button>
            <button
              type="button"
              disabled={hasValidationErrors || verifyPublishMutation.isPending}
              onClick={() => setConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 h-[40px] px-4 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-xs font-bold disabled:opacity-40"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{t.verifyPublish}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Concise Verify & Publish Confirmation Dialog */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setConfirmOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl border border-[#E2E8E5] p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-[#172B29]">{t.confirmTitle}</h3>
            <p className="text-sm text-[#536563]">
              {modifiedEdits.length > 0
                ? t.confirmBodyWithEdits(modifiedEdits.length)
                : t.confirmBodyNoEdits}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="h-[40px] px-4 rounded-xl border border-[#E2E8E5] text-xs font-semibold text-[#536563]"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={verifyPublishMutation.isPending}
                onClick={() => verifyPublishMutation.mutate()}
                className="h-[40px] px-4 rounded-xl bg-[#007D69] text-white text-xs font-semibold"
              >
                {verifyPublishMutation.isPending ? t.saving : t.confirmAction}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
