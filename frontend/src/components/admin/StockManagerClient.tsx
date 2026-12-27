'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  Download,
  History,
  Package,
  Plus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, formatInr } from '@/lib/api';
import { STALE_TIMES, adminKeys } from '@/lib/adminQuery';
import {
  AdminCard,
  EmptyState,
  FormField,
  LoadingSkeleton,
  SelectInput,
  StatusBadge,
  TextInput,
} from '@/components/admin/AdminUI';

interface BatchSummary {
  id: string;
  batchNo: string;
  mfgDate: string | null;
  expiryDate: string;
  quantity: number;
  mrpPaise?: number;
  sellingPricePaise?: number;
  status: string;
  version: number;
  isExpired: boolean;
}

interface StockRow {
  id: string;
  sku: string;
  medicineName: string;
  strength?: string;
  packSize: string;
  unit: string;
  mrpPaise: number;
  sellingPricePaise: number;
  availableQuantity: number;
  lowStockThreshold: number;
  stockStatus: 'in_stock' | 'low_stock' | 'out_of_stock';
  nearestExpiry: string | null;
  primaryBatchNo: string | null;
  primaryBatchId: string | null;
  batches: BatchSummary[];
}

interface MovementRecord {
  id: string;
  batchNo: string;
  delta: number;
  previousQuantity: number;
  newQuantity: number;
  reason: string;
  referenceType?: string;
  performedBy: string;
  createdAt: string;
}

type ManageOp = 'add' | 'remove' | 'set' | 'new_batch';

const FILTER_TABS = [
  { key: 'all', label: 'All Stock' },
  { key: 'in_stock', label: 'In Stock' },
  { key: 'low_stock', label: 'Low Stock' },
  { key: 'out_of_stock', label: 'Out of Stock' },
] as const;

const REMOVE_REASONS = ['Sold', 'Damaged', 'Returned', 'Expired', 'Other'] as const;

function formatOperationType(refType?: string, delta?: number): string {
  switch (refType) {
    case 'batch_create':
      return 'New Batch';
    case 'import_commit':
      return 'Excel Import';
    case 'import_rollback':
      return 'Import Undo';
    case 'manual_adjustment':
      return typeof delta === 'number' && delta < 0 ? 'Stock Removed' : 'Stock Updated';
    default:
      return typeof delta === 'number' && delta < 0 ? 'Stock Removed' : 'Stock Updated';
  }
}

export function StockManagerClient({ defaultFilter = 'all' }: { defaultFilter?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const urlFilter = searchParams.get('filter') || defaultFilter;
  const urlQ = searchParams.get('q') || '';
  const urlPage = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);

  const [searchInput, setSearchInput] = useState(urlQ);
  const [debouncedQ, setDebouncedQ] = useState(urlQ);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  // Unified Manage Stock Modal state
  const [manageRow, setManageRow] = useState<StockRow | null>(null);
  const [op, setOp] = useState<ManageOp>('add');
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [qtyInput, setQtyInput] = useState('10');
  const [removeReason, setRemoveReason] = useState<(typeof REMOVE_REASONS)[number]>('Sold');
  const [customReason, setCustomReason] = useState('');
  const [setReason, setSetReason] = useState('Physical stock count correction');
  const [batchForm, setBatchForm] = useState({
    batchNo: '',
    mfgDate: '',
    expiryDate: '',
    quantity: '10',
    mrpRupees: '',
    sellingRupees: '',
    purchaseRupees: '',
  });
  const [modalErr, setModalErr] = useState<string | null>(null);

  // Stock History Drawer state
  const [historyRow, setHistoryRow] = useState<StockRow | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      setSearchInput(urlQ);
      setDebouncedQ(urlQ);
    });
  }, [urlQ]);

  const updateUrl = (updates: Record<string, string | number | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (
        v === null ||
        v === '' ||
        (k === 'page' && v === 1) ||
        (k === 'filter' && v === defaultFilter)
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

  const stockQuery = useQuery({
    queryKey: adminKeys.stock({ filter: urlFilter, q: debouncedQ, page: urlPage }),
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        filter: urlFilter,
        page: String(urlPage),
        limit: '25',
      });
      if (debouncedQ.trim()) params.set('q', debouncedQ.trim());
      const res = await apiFetch<{ items: StockRow[] }>(`/admin/stock?${params.toString()}`, {
        signal,
      });
      if (!res.ok) throw new Error(res.error?.message || 'Failed to load stock');
      return {
        items: res.data?.items || [],
        meta: res.meta || { page: urlPage, limit: 25, total: 0, totalPages: 1 },
      };
    },
    staleTime: STALE_TIMES.inventory,
    placeholderData: (prev) => prev,
  });

  const historyQuery = useQuery({
    queryKey: ['admin', 'stock-history', historyRow?.id],
    queryFn: async ({ signal }) => {
      const res = await apiFetch<{ movements: MovementRecord[] }>(
        `/admin/medicines/${historyRow!.id}/history`,
        { signal }
      );
      return res.ok && res.data ? res.data.movements : [];
    },
    enabled: Boolean(historyRow),
  });

  const invalidateAllInventory = () => {
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'stock'] });
    queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'medicines'] });
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'expiry-alerts'] });
    queryClient.invalidateQueries({ queryKey: ['admin', 'weekly-editable-stock'] });
    queryClient.invalidateQueries({ queryKey: adminKeys.notifications() });
  };

  const openManageModal = (row: StockRow) => {
    const validBatches = row.batches.filter((b) => b.status === 'active' && !b.isExpired);
    const defaultBatch = validBatches[0] || row.batches[0] || null;
    setManageRow(row);
    setModalErr(null);
    setCustomReason('');
    setRemoveReason('Sold');
    setSetReason('Physical stock count correction');
    setBatchForm({
      batchNo: '',
      mfgDate: '',
      expiryDate: '',
      quantity: '10',
      mrpRupees: row.mrpPaise > 0 ? (row.mrpPaise / 100).toFixed(2) : '',
      sellingRupees: row.sellingPricePaise > 0 ? (row.sellingPricePaise / 100).toFixed(2) : '',
      purchaseRupees: '',
    });

    if (row.batches.length === 0) {
      setOp('new_batch');
      setSelectedBatchId('');
      setQtyInput('10');
    } else {
      setOp('add');
      setSelectedBatchId(defaultBatch?.id || '');
      setQtyInput('10');
    }
  };

  const activeBatch = useMemo(() => {
    if (!manageRow || !selectedBatchId) return null;
    return manageRow.batches.find((b) => b.id === selectedBatchId) || null;
  }, [manageRow, selectedBatchId]);

  const saleableBatches = useMemo(() => {
    if (!manageRow) return [];
    return manageRow.batches.filter((b) => b.status === 'active' && !b.isExpired);
  }, [manageRow]);

  // Live stock preview calculation
  const previewCalc = useMemo(() => {
    if (!manageRow) return null;
    const currentTotal = manageRow.availableQuantity;
    if (op === 'new_batch') {
      const q = Number.parseInt(batchForm.quantity, 10);
      const addQty = Number.isFinite(q) && q >= 0 ? q : 0;
      return {
        currentLabel: `${currentTotal} ${manageRow.unit}`,
        changeLabel: `+${addQty} ${manageRow.unit}`,
        finalLabel: `${currentTotal + addQty} ${manageRow.unit}`,
        changeTone: 'text-[#007D69]',
        isInvalid: !Number.isFinite(q) || q < 0,
      };
    }

    const batchQty = activeBatch?.quantity ?? 0;
    const parsedQty = Number.parseInt(qtyInput, 10);
    const validNum = Number.isFinite(parsedQty) && parsedQty >= 0;

    if (op === 'add') {
      const addQty = validNum ? parsedQty : 0;
      return {
        currentLabel: `${currentTotal} ${manageRow.unit}`,
        changeLabel: `+${addQty} ${manageRow.unit}`,
        finalLabel: `${currentTotal + addQty} ${manageRow.unit}`,
        changeTone: 'text-[#007D69]',
        isInvalid: !validNum || addQty <= 0,
      };
    }
    if (op === 'remove') {
      const remQty = validNum ? parsedQty : 0;
      const wouldGoNegative = remQty > batchQty;
      return {
        currentLabel: `${currentTotal} ${manageRow.unit}`,
        changeLabel: `-${remQty} ${manageRow.unit}`,
        finalLabel: `${Math.max(0, currentTotal - remQty)} ${manageRow.unit}`,
        changeTone: wouldGoNegative ? 'text-[#C43D42]' : 'text-amber-700',
        isInvalid: !validNum || remQty <= 0 || wouldGoNegative,
      };
    }
    // op === 'set'
    const exactQty = validNum ? parsedQty : batchQty;
    const diff = exactQty - batchQty;
    const diffStr = diff >= 0 ? `+${diff}` : `${diff}`;
    return {
      currentLabel: `${currentTotal} ${manageRow.unit}`,
      changeLabel: `${diffStr} ${manageRow.unit}`,
      finalLabel: `${Math.max(0, currentTotal + diff)} ${manageRow.unit}`,
      changeTone: diff >= 0 ? 'text-[#007D69]' : 'text-amber-700',
      isInvalid: !validNum,
    };
  }, [manageRow, op, batchForm.quantity, activeBatch, qtyInput]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!manageRow) return;
      setModalErr(null);

      if (op === 'new_batch') {
        if (!batchForm.batchNo.trim()) throw new Error('Batch number is required.');
        if (!batchForm.expiryDate) throw new Error('Expiry date is required.');
        const qty = Number.parseInt(batchForm.quantity, 10);
        if (!Number.isFinite(qty) || qty < 0) {
          throw new Error('Quantity must be a non-negative whole number.');
        }

        const mrpPaise =
          batchForm.mrpRupees.trim() !== ''
            ? Math.round(Number(batchForm.mrpRupees) * 100)
            : undefined;
        const sellingPricePaise =
          batchForm.sellingRupees.trim() !== ''
            ? Math.round(Number(batchForm.sellingRupees) * 100)
            : undefined;
        const purchasePricePaise =
          batchForm.purchaseRupees.trim() !== ''
            ? Math.round(Number(batchForm.purchaseRupees) * 100)
            : undefined;

        if (
          typeof mrpPaise === 'number' &&
          typeof sellingPricePaise === 'number' &&
          sellingPricePaise > mrpPaise
        ) {
          throw new Error('Selling price cannot exceed MRP.');
        }

        const res = await apiFetch(`/admin/medicines/${manageRow.id}/batches`, {
          method: 'POST',
          body: JSON.stringify({
            batchNo: batchForm.batchNo.trim(),
            mfgDate: batchForm.mfgDate || null,
            expiryDate: batchForm.expiryDate,
            quantity: qty,
            mrpPaise,
            sellingPricePaise,
            purchasePricePaise,
          }),
        });
        if (!res.ok) throw new Error(res.error?.message || 'Failed to add batch.');
        return 'New batch added and inventory synchronized.';
      }

      if (!activeBatch) throw new Error('Please select a valid batch.');
      if (activeBatch.isExpired || activeBatch.status !== 'active') {
        throw new Error('Expired or inactive batches cannot be adjusted for sale.');
      }

      const num = Number.parseInt(qtyInput, 10);
      if (!Number.isFinite(num) || num < 0) {
        throw new Error('Enter a valid non-negative quantity.');
      }

      let delta = 0;
      let reason = '';
      if (op === 'add') {
        if (num <= 0) throw new Error('Enter a quantity greater than 0 to add.');
        delta = num;
        reason = 'Added stock';
      } else if (op === 'remove') {
        if (num <= 0) throw new Error('Enter a quantity greater than 0 to remove.');
        if (num > activeBatch.quantity) {
          throw new Error(
            `Cannot remove ${num} ${manageRow.unit}; batch ${activeBatch.batchNo} only has ${activeBatch.quantity}.`
          );
        }
        delta = -num;
        reason =
          removeReason === 'Other'
            ? customReason.trim() || 'Other stock removal'
            : removeReason;
      } else {
        delta = num - activeBatch.quantity;
        reason = setReason.trim() || 'Physical stock count adjustment';
      }

      const res = await apiFetch(`/admin/batches/${activeBatch.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          delta,
          reason,
          version: activeBatch.version,
        }),
      });
      if (!res.ok) throw new Error(res.error?.message || 'Failed to update stock.');
      return 'Stock updated and synchronized automatically.';
    },
    onSuccess: (msg) => {
      setManageRow(null);
      setToast({ type: 'ok', text: msg || 'Stock updated.' });
      invalidateAllInventory();
    },
    onError: (err: Error) => {
      setModalErr(err.message);
    },
  });

  const items = stockQuery.data?.items || [];
  const rawMeta = stockQuery.data?.meta;
  const meta = {
    page: rawMeta?.page ?? 1,
    total: rawMeta?.total ?? 0,
    totalPages: rawMeta?.totalPages ?? 1,
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#657572]">
          Manage medicine stock, batches, and expiry dates. Saved changes update automatically across the website.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/medicines/bulk-upload"
            className="inline-flex items-center gap-1.5 h-[40px] px-4 rounded-xl border border-[#DCE6E1] bg-white hover:bg-[#F5F7F8] text-[#172B29] text-xs font-semibold"
          >
            <Upload className="w-3.5 h-3.5 text-[#007D69]" />
            <span>Upload Excel</span>
          </Link>
          <a
            href="/api/v1/admin/medicines/export?format=xlsx"
            className="inline-flex items-center gap-1.5 h-[40px] px-4 rounded-xl border border-[#DCE6E1] bg-white hover:bg-[#F5F7F8] text-[#172B29] text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5 text-[#007D69]" />
            <span>Export Stock</span>
          </a>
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

      {/* Filter Tabs + Search */}
      <AdminCard>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {FILTER_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => updateUrl({ filter: t.key, page: 1 })}
                className={`h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors ${
                  urlFilter === t.key
                    ? 'bg-[#007D69] text-white border-[#007D69]'
                    : 'bg-white text-[#536563] border-[#E2E8E5] hover:bg-[#F5F7F8]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#657572] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search medicine or batch..."
              aria-label="Search medicine or batch"
              className="w-full h-[38px] pl-9 pr-8 rounded-xl border border-[#DCE6E1] text-sm bg-white focus:outline-none focus:border-[#007D69]"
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
        </div>
      </AdminCard>

      {stockQuery.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : stockQuery.isError ? (
        <EmptyState
          title="Unable to load stock"
          description={(stockQuery.error as Error)?.message || 'Please retry.'}
          action={
            <button
              type="button"
              onClick={() => stockQuery.refetch()}
              className="px-4 py-2 rounded-xl bg-[#007D69] text-white text-xs font-semibold"
            >
              Retry
            </button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Package}
          title={
            debouncedQ.trim()
              ? 'No matching medicines found.'
              : urlFilter === 'low_stock'
                ? 'All medicines have sufficient stock.'
                : 'No stock records match this filter.'
          }
          description={
            debouncedQ.trim() ? 'Try another medicine name, SKU, or batch number.' : undefined
          }
          action={
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedQ('');
                updateUrl({ filter: 'all', q: null, page: 1 });
              }}
              className="px-4 py-2 rounded-xl border border-[#E2E8E5] text-xs font-semibold text-[#172B29] hover:bg-[#F5F7F8]"
            >
              View all stock
            </button>
          }
        />
      ) : (
        <div className="bg-white border border-[#E2E8E5] rounded-[14px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#F5F8F7] border-b border-[#E2E8E5] text-xs font-semibold text-[#586B66]">
                  <th className="py-3.5 px-4">Medicine</th>
                  <th className="py-3.5 px-3">Batches</th>
                  <th className="py-3.5 px-3 text-right">Available Quantity</th>
                  <th className="py-3.5 px-3 text-right">Minimum Stock</th>
                  <th className="py-3.5 px-3">Nearest Expiry</th>
                  <th className="py-3.5 px-3">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8E5]">
                {items.map((row) => {
                  const isExpanded = Boolean(expandedRows[row.id]);
                  const hasBatches = row.batches.length > 0;
                  return (
                    <React.Fragment key={row.id}>
                      <tr className="hover:bg-[#F5FAF8]">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#172B29]">{row.medicineName}</p>
                          <p className="text-xs text-[#657572]">
                            {row.sku} · {row.packSize}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          {hasBatches ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedRows((prev) => ({
                                  ...prev,
                                  [row.id]: !prev[row.id],
                                }))
                              }
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#007D69] hover:underline"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {row.batches.length}{' '}
                                {row.batches.length === 1 ? 'batch' : 'batches'}
                              </span>
                            </button>
                          ) : (
                            <span className="text-xs text-[#657572]">No batch</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-[#172B29] tabular-nums">
                          {row.availableQuantity} {row.unit}
                        </td>
                        <td className="py-3 px-3 text-right text-xs text-[#657572] tabular-nums">
                          {row.lowStockThreshold}
                        </td>
                        <td className="py-3 px-3 text-xs text-[#536563] whitespace-nowrap">
                          {row.nearestExpiry
                            ? new Date(row.nearestExpiry).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })
                            : '—'}
                        </td>
                        <td className="py-3 px-3">
                          {row.stockStatus === 'in_stock' ? (
                            <StatusBadge tone="success">In Stock</StatusBadge>
                          ) : row.stockStatus === 'low_stock' ? (
                            <StatusBadge tone="warning">Low Stock</StatusBadge>
                          ) : (
                            <StatusBadge tone="danger">Out of Stock</StatusBadge>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openManageModal(row)}
                              className="inline-flex items-center gap-1.5 h-[34px] px-3.5 rounded-lg bg-[#007D69] hover:bg-[#006653] text-white text-xs font-semibold transition-colors"
                            >
                              {!hasBatches && <Plus className="w-3.5 h-3.5" />}
                              <span>{hasBatches ? 'Manage Stock' : 'Add Stock'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setHistoryRow(row)}
                              title="Stock History"
                              aria-label={`Stock History for ${row.medicineName}`}
                              className="w-[34px] h-[34px] inline-flex items-center justify-center rounded-lg border border-[#DCE6E1] text-[#536563] hover:bg-[#F5F7F8] transition-colors"
                            >
                              <History className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && hasBatches && (
                        <tr className="bg-[#F7FBFA]">
                          <td colSpan={7} className="px-6 py-3">
                            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                              {row.batches.map((b) => (
                                <div
                                  key={b.id}
                                  className="bg-white border border-[#E2E8E5] rounded-xl p-3 text-xs flex items-center justify-between gap-2"
                                >
                                  <div>
                                    <p className="font-mono font-bold text-[#172B29]">{b.batchNo}</p>
                                    <p className="text-[#657572]">
                                      Exp:{' '}
                                      {new Date(b.expiryDate).toLocaleDateString('en-IN', {
                                        day: '2-digit',
                                        month: 'short',
                                        year: 'numeric',
                                      })}
                                      {typeof b.sellingPricePaise === 'number' &&
                                        b.sellingPricePaise > 0 && (
                                          <span> · {formatInr(b.sellingPricePaise)}</span>
                                        )}
                                    </p>
                                  </div>
                                  <div className="text-right">
                                    <p className="font-bold text-[#172B29]">
                                      {b.quantity} {row.unit}
                                    </p>
                                    {b.isExpired ? (
                                      <StatusBadge tone="danger">Expired</StatusBadge>
                                    ) : b.status !== 'active' ? (
                                      <StatusBadge tone="warning">{b.status}</StatusBadge>
                                    ) : (
                                      <StatusBadge tone="success">Active</StatusBadge>
                                    )}
                                  </div>
                                </div>
                              ))}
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

          {meta.totalPages > 1 && (
            <div className="px-4 py-3 border-t border-[#E2E8E5] flex items-center justify-between text-xs text-[#657572]">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} medicines)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={meta.page <= 1}
                  onClick={() => updateUrl({ page: meta.page - 1 })}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E8E5] disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => updateUrl({ page: meta.page + 1 })}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E8E5] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Unified Manage Stock Modal */}
      {manageRow && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => setManageRow(null)}
        >
          <div
            className="bg-white w-full max-w-xl rounded-2xl border border-[#E2E8E5] shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Manage Stock"
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-[#E2E8E5] flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#172B29]">{manageRow.medicineName}</h2>
                <p className="text-xs text-[#657572] mt-0.5">
                  {manageRow.strength ? `${manageRow.strength} · ` : ''}
                  {manageRow.packSize} · Available Stock:{' '}
                  <b className="text-[#172B29]">
                    {manageRow.availableQuantity} {manageRow.unit}
                  </b>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManageRow(null)}
                className="p-1.5 rounded-lg text-[#657572] hover:bg-[#F5F7F8]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
              {/* 4 Operation Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'add', label: 'Add Stock' },
                    { id: 'remove', label: 'Remove Stock' },
                    { id: 'set', label: 'Set Exact Qty' },
                    { id: 'new_batch', label: 'Add New Batch' },
                  ] as const
                ).map((tab) => {
                  const disabled = tab.id !== 'new_batch' && saleableBatches.length === 0;
                  const active = op === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        setOp(tab.id);
                        setModalErr(null);
                        if (tab.id === 'set' && activeBatch) {
                          setQtyInput(String(activeBatch.quantity));
                        } else if (tab.id === 'add' || tab.id === 'remove') {
                          setQtyInput('5');
                        }
                      }}
                      className={`h-[38px] px-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-[#007D69] text-white border-[#007D69]'
                          : 'bg-white text-[#536563] border-[#DCE6E1] hover:bg-[#F5F7F8]'
                      } disabled:opacity-40 disabled:cursor-not-allowed`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {modalErr && (
                <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-900">
                  {modalErr}
                </div>
              )}

              {/* Dynamic Fields by Operation */}
              {op !== 'new_batch' ? (
                <div className="space-y-4">
                  <FormField label="Select Batch" required>
                    <SelectInput
                      value={selectedBatchId}
                      onChange={(e) => {
                        setSelectedBatchId(e.target.value);
                        const b = manageRow.batches.find((x) => x.id === e.target.value);
                        if (op === 'set' && b) setQtyInput(String(b.quantity));
                      }}
                    >
                      {saleableBatches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.batchNo} — Qty: {b.quantity} {manageRow.unit} (Exp:{' '}
                          {new Date(b.expiryDate).toLocaleDateString('en-IN')})
                        </option>
                      ))}
                    </SelectInput>
                  </FormField>

                  <FormField
                    label={
                      op === 'add'
                        ? `Quantity to Add (${manageRow.unit})`
                        : op === 'remove'
                          ? `Quantity to Remove (${manageRow.unit})`
                          : `Actual Physical Quantity (${manageRow.unit})`
                    }
                    required
                  >
                    <TextInput
                      type="number"
                      min="0"
                      value={qtyInput}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setQtyInput(e.target.value)}
                    />
                  </FormField>

                  {op === 'remove' && (
                    <div className="space-y-3">
                      <FormField label="Reason" required>
                        <SelectInput
                          value={removeReason}
                          onChange={(e) =>
                            setRemoveReason(e.target.value as (typeof REMOVE_REASONS)[number])
                          }
                        >
                          {REMOVE_REASONS.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </SelectInput>
                      </FormField>
                      {removeReason === 'Other' && (
                        <FormField label="Specify Reason">
                          <TextInput
                            value={customReason}
                            onChange={(e) => setCustomReason(e.target.value)}
                            placeholder="Enter reason"
                          />
                        </FormField>
                      )}
                    </div>
                  )}

                  {op === 'set' && (
                    <FormField label="Adjustment Reason" required>
                      <TextInput
                        value={setReason}
                        onChange={(e) => setSetReason(e.target.value)}
                        placeholder="Physical stock count correction"
                      />
                    </FormField>
                  )}
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3.5">
                  <FormField label="Batch Number" required>
                    <TextInput
                      value={batchForm.batchNo}
                      onChange={(e) =>
                        setBatchForm((p) => ({ ...p, batchNo: e.target.value.toUpperCase() }))
                      }
                      placeholder="e.g. BATCH-2026-A"
                    />
                  </FormField>
                  <FormField label={`Quantity (${manageRow.unit})`} required>
                    <TextInput
                      type="number"
                      min="0"
                      value={batchForm.quantity}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setBatchForm((p) => ({ ...p, quantity: e.target.value }))}
                    />
                  </FormField>
                  <FormField label="Manufacturing Date (Optional)">
                    <TextInput
                      type="date"
                      value={batchForm.mfgDate}
                      onChange={(e) => setBatchForm((p) => ({ ...p, mfgDate: e.target.value }))}
                    />
                  </FormField>
                  <FormField label="Expiry Date" required>
                    <TextInput
                      type="date"
                      value={batchForm.expiryDate}
                      onChange={(e) => setBatchForm((p) => ({ ...p, expiryDate: e.target.value }))}
                    />
                  </FormField>
                  <FormField label="MRP (₹)">
                    <TextInput
                      type="number"
                      step="0.01"
                      min="0"
                      value={batchForm.mrpRupees}
                      onChange={(e) => setBatchForm((p) => ({ ...p, mrpRupees: e.target.value }))}
                      placeholder="e.g. 45.00"
                    />
                  </FormField>
                  <FormField label="Selling Price (₹)">
                    <TextInput
                      type="number"
                      step="0.01"
                      min="0"
                      value={batchForm.sellingRupees}
                      onChange={(e) =>
                        setBatchForm((p) => ({ ...p, sellingRupees: e.target.value }))
                      }
                      placeholder="e.g. 40.00"
                    />
                  </FormField>
                  <div className="sm:col-span-2">
                    <FormField label="Purchase Price (₹, optional & private)">
                      <TextInput
                        type="number"
                        step="0.01"
                        min="0"
                        value={batchForm.purchaseRupees}
                        onChange={(e) =>
                          setBatchForm((p) => ({ ...p, purchaseRupees: e.target.value }))
                        }
                        placeholder="Private cost price"
                      />
                    </FormField>
                  </div>
                </div>
              )}

              {/* Live Stock Calculation Preview */}
              {previewCalc && (
                <div className="rounded-xl border border-[#DCE6E1] bg-[#F5FAF8] p-4 space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-[#536563]">Current Stock</span>
                    <span className="font-semibold text-[#172B29] tabular-nums">
                      {previewCalc.currentLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#536563]">
                      {op === 'remove'
                        ? 'Removing'
                        : op === 'set'
                          ? 'Difference'
                          : 'Adding'}
                    </span>
                    <span className={`font-bold tabular-nums ${previewCalc.changeTone}`}>
                      {previewCalc.changeLabel}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-[#DCE6E1] flex items-center justify-between">
                    <span className="font-semibold text-[#172B29]">Final Stock</span>
                    <span className="font-extrabold text-[#007D69] text-base tabular-nums">
                      {previewCalc.finalLabel}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-[#E2E8E5] bg-[#F9FBFA] flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setManageRow(null)}
                className="h-[42px] px-4 rounded-xl border border-[#DCE6E1] bg-white text-xs font-semibold text-[#536563]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saveMutation.isPending || Boolean(previewCalc?.isInvalid)}
                onClick={() => saveMutation.mutate()}
                className="h-[42px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-xs font-bold disabled:opacity-45"
              >
                {saveMutation.isPending ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stock History Drawer */}
      {historyRow && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex justify-end"
          onClick={() => setHistoryRow(null)}
        >
          <div
            className="bg-white w-full max-w-lg h-full p-6 overflow-y-auto space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2E8E5] pb-3">
              <div>
                <h3 className="font-bold text-base text-[#172B29]">
                  {historyRow.medicineName} — Stock History
                </h3>
                <p className="text-xs text-[#657572]">
                  {historyRow.sku} · {historyRow.packSize}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryRow(null)}
                className="p-1.5 rounded-lg text-[#657572] hover:bg-[#F5F7F8]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {historyQuery.isLoading ? (
              <LoadingSkeleton rows={4} />
            ) : (historyQuery.data || []).length === 0 ? (
              <p className="text-sm text-[#657572]">No stock history recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {(historyQuery.data || []).map((m) => (
                  <div
                    key={m.id}
                    className="p-3.5 rounded-xl border border-[#E2E8E5] bg-[#F9FBFA] text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#172B29]">{m.batchNo}</span>
                        <span className="px-2 py-0.5 rounded-md bg-[#E5F6F1] text-[#007D69] font-semibold text-[11px]">
                          {formatOperationType(m.referenceType, m.delta)}
                        </span>
                      </div>
                      <span
                        className={`font-bold text-sm tabular-nums ${
                          m.delta >= 0 ? 'text-[#007D69]' : 'text-[#C43D42]'
                        }`}
                      >
                        {m.delta >= 0 ? `+${m.delta}` : m.delta}
                      </span>
                    </div>
                    <p className="text-[#536563]">{m.reason}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#657572] pt-1 border-t border-[#E2E8E5]/70">
                      <span>
                        Previous: <b>{m.previousQuantity}</b> → Final: <b>{m.newQuantity}</b>
                      </span>
                      <span>
                        {new Date(m.createdAt).toLocaleString('en-IN')} · {m.performedBy}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
