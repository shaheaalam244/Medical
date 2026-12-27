'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  MoreVertical,
  Pill,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, formatInr } from '@/lib/api';
import { adminKeys, useAdminContext } from '@/lib/adminQuery';
import {
  AdminCard,
  AdminPageContainer,
  EmptyState,
  LoadingSkeleton,
} from '@/components/admin/AdminUI';

interface RecycleBinItem {
  id: string;
  sku: string;
  medicineName: string;
  salt: string;
  packSize: string;
  imageUrl: string;
  mrpPaise: number;
  sellingPricePaise: number;
  deletedAt: string;
  deletedBy: string;
  availableQuantity: number;
  isProtected: boolean;
}

export default function MedicinesRecycleBinPage() {
  const ctx = useAdminContext();
  const lang = ctx?.lang || 'en';
  const isOwner = ctx?.user?.role === 'owner';
  const queryClient = useQueryClient();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [permDeleteTarget, setPermDeleteTarget] = useState<RecycleBinItem | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      if (debouncedQ !== searchInput) {
        setDebouncedQ(searchInput);
        setPage(1);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, debouncedQ]);

  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [openMenuId]);

  const binQuery = useQuery({
    queryKey: [...adminKeys.all, 'medicines-recycle-bin', debouncedQ, page],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ page: String(page), limit: '25' });
      if (debouncedQ.trim()) params.set('q', debouncedQ.trim());
      const res = await apiFetch<{ items: RecycleBinItem[] }>(
        `/admin/medicines/recycle-bin?${params.toString()}`,
        { signal }
      );
      if (!res.ok) throw new Error(res.error?.message || 'Failed to load Recycle Bin');
      return {
        items: res.data?.items || [],
        meta: res.meta || { page, limit: 25, total: 0, totalPages: 1 },
      };
    },
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'medicines-recycle-bin'] });
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'medicines'] });
    queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'stock'] });
  };

  const restoreOneMutation = useMutation({
    mutationFn: async (item: RecycleBinItem) => {
      const res = await apiFetch(`/admin/medicines/${item.id}/restore`, { method: 'POST' });
      if (!res.ok) throw new Error(res.error?.message || 'Unable to restore medicine');
      return item;
    },
    onSuccess: (item) => {
      setSelectedIds((prev) => prev.filter((id) => id !== item.id));
      invalidateAll();
      setToast({
        type: 'ok',
        text:
          lang === 'hi'
            ? `"${item.medicineName}" को सफलतापूर्वक बहाल किया गया।`
            : `"${item.medicineName}" restored to active medicines.`,
      });
    },
    onError: (err) => {
      setToast({ type: 'err', text: (err as Error).message });
    },
  });

  const bulkRestoreMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await apiFetch<{
        restoredCount: number;
        skipped: { id: string; reason: string }[];
      }>('/admin/medicines/recycle-bin/bulk-restore', {
        method: 'POST',
        body: JSON.stringify({ ids }),
      });
      if (!res.ok || !res.data) throw new Error(res.error?.message || 'Bulk restore failed');
      return res.data;
    },
    onSuccess: (data) => {
      setSelectedIds([]);
      invalidateAll();
      if (data.skipped.length > 0) {
        setToast({
          type: 'err',
          text: `${data.restoredCount} restored. ${data.skipped.length} skipped: ${data.skipped[0].reason}`,
        });
      } else {
        setToast({
          type: 'ok',
          text:
            lang === 'hi'
              ? `${data.restoredCount} दवाइयाँ सफलतापूर्वक बहाल की गईं।`
              : `${data.restoredCount} medicines restored successfully.`,
        });
      }
    },
    onError: (err) => {
      setToast({ type: 'err', text: (err as Error).message });
    },
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: async (item: RecycleBinItem) => {
      const res = await apiFetch(`/admin/medicines/${item.id}/permanent`, {
        method: 'DELETE',
        body: JSON.stringify({ confirm: true }),
      });
      if (!res.ok) throw new Error(res.error?.message || 'Permanent delete failed');
      return item;
    },
    onSuccess: (item) => {
      setPermDeleteTarget(null);
      setSelectedIds((prev) => prev.filter((id) => id !== item.id));
      invalidateAll();
      setToast({
        type: 'ok',
        text:
          lang === 'hi'
            ? `"${item.medicineName}" को स्थायी रूप से हटा दिया गया।`
            : `"${item.medicineName}" permanently deleted.`,
      });
    },
    onError: (err) => {
      setToast({ type: 'err', text: (err as Error).message });
    },
  });

  const items = binQuery.data?.items || [];
  const rawMeta = binQuery.data?.meta;
  const meta = {
    page: rawMeta?.page ?? 1,
    limit: rawMeta?.limit ?? 25,
    total: rawMeta?.total ?? 0,
    totalPages: rawMeta?.totalPages ?? 1,
  };
  const allSelected = items.length > 0 && items.every((i) => selectedIds.includes(i.id));

  const formatDateTime = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <AdminPageContainer variant="full" className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/medicines"
            className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border border-[#E2E8E5] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29]"
          >
            <ArrowLeft className="w-4 h-4 text-[#007D69]" />
            <span>{lang === 'hi' ? 'दवाइयों पर वापस जाएँ' : 'Back to Medicines'}</span>
          </Link>

          <div className="flex items-center gap-2.5">
            <h2 className="text-[20px] font-bold text-[#172B29]">
              {lang === 'hi' ? 'रीसायकल बिन' : 'Recycle Bin'}
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#E5F6F1] text-[#007D69] border border-[#BBE5D8]">
              {meta.total}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={selectedIds.length === 0 || bulkRestoreMutation.isPending}
          onClick={() => bulkRestoreMutation.mutate(selectedIds)}
          className="inline-flex items-center gap-2 h-[42px] px-4 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold disabled:opacity-45 transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
          <span>
            {lang === 'hi'
              ? `चयनित बहाल करें (${selectedIds.length})`
              : `Restore Selected (${selectedIds.length})`}
          </span>
        </button>
      </div>

      {toast && (
        <div
          role="status"
          className={`px-4 py-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
            toast.type === 'ok'
              ? 'bg-[#D7F5E9] border-[#007D69]/30 text-[#103C36]'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search Toolbar */}
      <AdminCard>
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#657572] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              lang === 'hi'
                ? 'दवाई का नाम या SKU से खोजें...'
                : 'Search deleted medicine by name or SKU...'
            }
            className="w-full h-[42px] pl-10 pr-9 rounded-xl border border-[#DCE6E1] text-sm bg-white focus:outline-none focus:border-[#007D69]"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedQ('');
                setPage(1);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#657572]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </AdminCard>

      {/* Table / Empty State */}
      {binQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Trash2}
          title={lang === 'hi' ? 'रीसायकल बिन खाली है' : 'Recycle Bin is empty'}
          description={
            lang === 'hi'
              ? 'हटाई गई दवाइयाँ यहाँ सुरक्षित रहती हैं ताकि आप उन्हें कभी भी वापस बहाल कर सकें।'
              : 'Deleted medicines appear here so you can restore them anytime without losing batch or inventory history.'
          }
          action={
            <Link
              href="/admin/medicines"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#007D69] text-white text-xs font-semibold"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{lang === 'hi' ? 'दवाइयों पर वापस जाएँ' : 'Back to Medicines'}</span>
            </Link>
          }
        />
      ) : (
        <div className="bg-white border border-[#E2E8E5] rounded-[14px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#F5F8F7] border-b border-[#E2E8E5] text-[13px] font-semibold text-[#586B66]">
                  <th className="py-3.5 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      aria-label="Select all deleted medicines"
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? items.map((i) => i.id) : [])
                      }
                      className="rounded border-[#CBD8D3] text-[#007D69]"
                    />
                  </th>
                  <th className="py-3.5 px-4 min-w-[230px]">
                    {lang === 'hi' ? 'दवाई' : 'Medicine'}
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">SKU</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    {lang === 'hi' ? 'पैक साइज़' : 'Pack Size'}
                  </th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">
                    {lang === 'hi' ? 'पिछला बिक्री मूल्य' : 'Previous Price'}
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    {lang === 'hi' ? 'हटाने की तिथि' : 'Deleted Date & Time'}
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap">
                    {lang === 'hi' ? 'हटाया गया' : 'Deleted By'}
                  </th>
                  <th className="py-3.5 px-4 text-right whitespace-nowrap">
                    {lang === 'hi' ? 'कार्रवाई' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8E5]">
                {items.map((item) => {
                  const checked = selectedIds.includes(item.id);
                  const menuOpen = openMenuId === item.id;
                  return (
                    <tr key={item.id} className="hover:bg-[#F5FAF8]">
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={checked}
                          aria-label={`Select ${item.medicineName}`}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, item.id]
                                : prev.filter((id) => id !== item.id)
                            )
                          }
                          className="rounded border-[#CBD8D3] text-[#007D69]"
                        />
                      </td>
                      <td className="py-3 px-4 min-w-[230px]">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-xl border border-[#E2E8E5] bg-[#F5F8F7] flex items-center justify-center overflow-hidden shrink-0 p-1">
                            {item.imageUrl ? (
                              <Image
                                src={item.imageUrl}
                                alt={item.medicineName}
                                width={44}
                                height={44}
                                unoptimized
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <Pill className="w-4 h-4 text-[#007D69]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#172B29] line-clamp-1">
                              {item.medicineName}
                            </p>
                            <p className="text-xs text-[#657572] line-clamp-1">{item.salt}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#536563] whitespace-nowrap">
                        {item.sku}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#172B29] whitespace-nowrap">
                        {item.packSize}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-[#172B29] tabular-nums whitespace-nowrap">
                        {formatInr(item.sellingPricePaise)}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#536563] whitespace-nowrap">
                        {formatDateTime(item.deletedAt)}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#536563] whitespace-nowrap">
                        {item.deletedBy}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={restoreOneMutation.isPending}
                            onClick={() => restoreOneMutation.mutate(item)}
                            className="h-9 px-3 rounded-lg border border-[#007D69]/30 bg-[#E5F6F1] hover:bg-[#D7F5E9] text-xs font-semibold text-[#007D69] inline-flex items-center gap-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{lang === 'hi' ? 'बहाल करें' : 'Restore'}</span>
                          </button>

                          {isOwner && (
                            <div className="relative" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                aria-label="More actions"
                                onClick={() => setOpenMenuId(menuOpen ? null : item.id)}
                                className="w-9 h-9 rounded-lg border border-[#E2E8E5] hover:bg-[#F5F7F8] inline-flex items-center justify-center text-[#536563]"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>

                              {menuOpen && (
                                <div className="absolute right-0 mt-1.5 w-48 rounded-xl border border-[#E2E8E5] bg-white shadow-lg py-1.5 z-30 text-left">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setPermDeleteTarget(item);
                                    }}
                                    className="w-full px-3.5 py-2 text-xs font-semibold text-[#C43D42] hover:bg-red-50 flex items-center gap-2"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>
                                      {lang === 'hi' ? 'स्थायी रूप से हटाएँ' : 'Permanent Delete'}
                                    </span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {meta.totalPages > 1 && (
            <div className="px-4 py-3 border-t border-[#E2E8E5] flex items-center justify-between text-xs text-[#657572]">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total})
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E8E5] disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-lg border border-[#E2E8E5] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Permanent Delete Confirmation Modal (Owner Only) */}
      {permDeleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full max-w-md rounded-2xl border border-[#E2E8E5] shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8E5] flex items-center justify-between">
              <h3 className="text-[17px] font-bold text-[#172B29]">
                {lang === 'hi' ? 'दवाई को स्थायी रूप से हटाएँ?' : 'Permanently delete medicine?'}
              </h3>
              <button
                type="button"
                onClick={() => setPermDeleteTarget(null)}
                className="w-8 h-8 rounded-lg border border-[#E2E8E5] flex items-center justify-center text-[#536563]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm text-[#536563]">
              <p>
                {lang === 'hi'
                  ? `क्या आप "${permDeleteTarget.medicineName}" (${permDeleteTarget.sku}) को स्थायी रूप से हटाना चाहते हैं? यह क्रिया वापस नहीं की जा सकती।`
                  : `Are you sure you want to permanently delete "${permDeleteTarget.medicineName}" (${permDeleteTarget.sku})? This action cannot be undone.`}
              </p>

              {permDeleteTarget.isProtected && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 flex items-start gap-2 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" />
                  <span>
                    {lang === 'hi'
                      ? 'यह दवाई ऐतिहासिक बैच या स्टॉक रिकॉर्ड से जुड़ी है, इसलिए इसे स्थायी रूप से हटाया नहीं जा सकता।'
                      : 'This medicine is linked to retained stock batches or inventory history and will be protected from permanent deletion.'}
                  </span>
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-[#E2E8E5] bg-[#F6F8F9] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPermDeleteTarget(null)}
                className="h-[42px] px-4 rounded-xl border border-[#E2E8E5] bg-white text-sm font-semibold text-[#536563]"
              >
                {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={permanentDeleteMutation.isPending || permDeleteTarget.isProtected}
                onClick={() => permanentDeleteMutation.mutate(permDeleteTarget)}
                className="h-[42px] px-4 rounded-xl bg-[#C43D42] hover:bg-[#A62E32] text-white text-sm font-semibold disabled:opacity-45"
              >
                {permanentDeleteMutation.isPending
                  ? lang === 'hi'
                    ? 'हटाया जा रहा है...'
                    : 'Deleting...'
                  : lang === 'hi'
                    ? 'स्थायी रूप से हटाएँ'
                    : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminPageContainer>
  );
}
