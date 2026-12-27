'use client';

import React, { useMemo, useState } from 'react';
import { Check, Pencil, RotateCcw, Search, X } from 'lucide-react';
import { formatInr } from '@/lib/api';

export interface BulkPreviewRow {
  rowNumber: number;
  classification:
    | 'new_medicine'
    | 'existing_medicine'
    | 'new_batch'
    | 'stock_update'
    | 'price_update'
    | 'duplicate'
    | 'needs_review'
    | 'error'
    | 'no_changes'
    | 'recycle_bin';
  sku: string;
  barcode: string;
  medicineName: string;
  genericName: string;
  salt: string;
  strength: string;
  form: string;
  category: string;
  manufacturer: string;
  packSize: string;
  unit: string;
  batchNo: string;
  mfgDate: string;
  expiryDate: string;
  currentQty: number;
  newQty: number | null;
  finalQty: number;
  currentMrpPaise: number | null;
  mrpPaise: number | null;
  currentSellingPaise: number | null;
  sellingPricePaise: number | null;
  purchasePricePaise: number | null;
  existingProductId: string | null;
  inRecycleBin: boolean;
  isStockReduction: boolean;
  isPriceChange: boolean;
  suggestedFields: string[];
  errors: string[];
  warnings: string[];
  skip: boolean;
}

interface BulkUploadReviewTableProps {
  rows: BulkPreviewRow[];
  summary: {
    totalRows: number;
    newMedicines: number;
    existingMedicines: number;
    newBatches: number;
    needsReview: number;
    errors: number;
    duplicates: number;
    unchanged: number;
  };
  lang: 'en' | 'hi';
  stockMode: 'add' | 'set' | null;
  onUpdateRow: (rowNumber: number, patch: Partial<BulkPreviewRow>) => void;
  onRestoreRecycleBinRow: (row: BulkPreviewRow) => Promise<void>;
}

const PAGE_SIZE = 50;

export function BulkUploadReviewTable({
  rows,
  summary,
  lang,
  stockMode,
  onUpdateRow,
  onRestoreRecycleBinRow,
}: BulkUploadReviewTableProps) {
  const [tab, setTab] = useState<'all' | 'new' | 'updates' | 'duplicates' | 'errors'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [editingRowNum, setEditingRowNum] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<{
    medicineName: string;
    manufacturer: string;
    batchNo: string;
    newQty: string;
    mrpRupees: string;
    sellRupees: string;
  }>({
    medicineName: '',
    manufacturer: '',
    batchNo: '',
    newQty: '',
    mrpRupees: '',
    sellRupees: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (tab === 'new' && r.classification !== 'new_medicine') return false;
      if (
        tab === 'updates' &&
        !['existing_medicine', 'new_batch', 'stock_update', 'price_update'].includes(
          r.classification
        )
      ) {
        return false;
      }
      if (tab === 'duplicates' && r.classification !== 'duplicate') return false;
      if (
        tab === 'errors' &&
        r.classification !== 'error' &&
        r.classification !== 'needs_review' &&
        r.classification !== 'recycle_bin'
      ) {
        return false;
      }
      if (q) {
        const hay = `${r.medicineName} ${r.sku} ${r.manufacturer} ${r.batchNo}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, tab, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page]
  );

  const startEdit = (r: BulkPreviewRow) => {
    setEditingRowNum(r.rowNumber);
    setEditDraft({
      medicineName: r.medicineName,
      manufacturer: r.manufacturer,
      batchNo: r.batchNo,
      newQty: r.newQty !== null ? String(r.newQty) : '',
      mrpRupees: r.mrpPaise !== null ? (r.mrpPaise / 100).toFixed(2) : '',
      sellRupees: r.sellingPricePaise !== null ? (r.sellingPricePaise / 100).toFixed(2) : '',
    });
  };

  const saveEdit = (r: BulkPreviewRow) => {
    const qNum = editDraft.newQty.trim() === '' ? null : Number(editDraft.newQty);
    const mrpP =
      editDraft.mrpRupees.trim() === ''
        ? null
        : Math.round(Number(editDraft.mrpRupees) * 100);
    const sellP =
      editDraft.sellRupees.trim() === ''
        ? null
        : Math.round(Number(editDraft.sellRupees) * 100);

    const newErrors: string[] = [];
    if (!editDraft.medicineName.trim()) newErrors.push('Medicine Name is missing.');
    if (!editDraft.manufacturer.trim() && !r.existingProductId) {
      newErrors.push('Manufacturer is missing.');
    }
    if (qNum !== null && (Number.isNaN(qNum) || qNum < 0 || !Number.isInteger(qNum))) {
      newErrors.push('Quantity must be a non-negative whole number.');
    }
    if (mrpP !== null && (Number.isNaN(mrpP) || mrpP < 0)) {
      newErrors.push('MRP cannot be negative.');
    }
    if (sellP !== null && (Number.isNaN(sellP) || sellP < 0)) {
      newErrors.push('Selling price cannot be negative.');
    }
    if (mrpP !== null && sellP !== null && sellP > mrpP) {
      newErrors.push('Selling price cannot exceed MRP.');
    }

    const finalQty =
      qNum === null
        ? r.currentQty
        : r.existingProductId
          ? stockMode === 'set'
            ? qNum
            : r.currentQty + qNum
          : qNum;

    onUpdateRow(r.rowNumber, {
      medicineName: editDraft.medicineName.trim(),
      manufacturer: editDraft.manufacturer.trim(),
      batchNo: editDraft.batchNo.trim(),
      newQty: qNum,
      finalQty,
      mrpPaise: mrpP,
      sellingPricePaise: sellP,
      errors: newErrors,
      classification:
        newErrors.length > 0
          ? 'error'
          : r.existingProductId
            ? 'stock_update'
            : 'new_medicine',
      skip: newErrors.length > 0,
    });
    setEditingRowNum(null);
  };

  const getRowBg = (c: BulkPreviewRow['classification'], skip: boolean) => {
    if (skip && c !== 'error') return 'bg-slate-50/70 opacity-75';
    if (c === 'error' || c === 'duplicate') return 'bg-red-50/60';
    if (c === 'needs_review' || c === 'recycle_bin') return 'bg-amber-50/60';
    if (c === 'no_changes') return 'bg-slate-50';
    return 'bg-[#F3FBF8]/60';
  };

  const liveCounts = useMemo(() => {
    const newCount = rows.filter((r) => !r.skip && r.classification === 'new_medicine').length;
    const updatedCount = rows.filter(
      (r) =>
        !r.skip &&
        ['existing_medicine', 'new_batch', 'stock_update', 'price_update'].includes(
          r.classification
        )
    ).length;
    const unchangedCount = rows.filter((r) => r.classification === 'no_changes').length;
    const invalidCount = rows.filter(
      (r) =>
        r.classification === 'error' ||
        r.classification === 'duplicate' ||
        r.classification === 'needs_review'
    ).length;
    return {
      total: rows.length || summary.totalRows,
      newCount,
      updatedCount,
      unchangedCount,
      invalidCount,
    };
  }, [rows, summary.totalRows]);

  return (
    <div className="space-y-4">
      {/* 5 Summary Cards: Total, New, Updated, Unchanged, Invalid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: lang === 'hi' ? 'कुल पंक्तियाँ' : 'Total Rows', val: liveCounts.total, cls: 'text-[#172B29]' },
          { label: lang === 'hi' ? 'नई दवाइयाँ' : 'New', val: liveCounts.newCount, cls: 'text-[#007D69]' },
          { label: lang === 'hi' ? 'अपडेट' : 'Updated', val: liveCounts.updatedCount, cls: 'text-[#007D69]' },
          { label: lang === 'hi' ? 'अपरिवर्तित' : 'Unchanged', val: liveCounts.unchangedCount, cls: 'text-[#536563]' },
          { label: lang === 'hi' ? 'अमान्य / त्रुटियाँ' : 'Invalid', val: liveCounts.invalidCount, cls: 'text-[#C43D42]' },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white border border-[#E2E9E6] rounded-2xl p-4 space-y-1"
          >
            <p className="text-xs font-medium text-[#657572]">{card.label}</p>
            <p className={`text-2xl font-bold ${card.cls}`}>{card.val}</p>
          </div>
        ))}
      </div>

      {/* Filter Tabs + Search */}
      <div className="bg-white border border-[#E2E9E6] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', en: 'All', hi: 'सभी' },
              { id: 'new', en: 'New', hi: 'नई' },
              { id: 'updates', en: 'Updates', hi: 'अपडेट' },
              { id: 'duplicates', en: 'Duplicates', hi: 'डुप्लिकेट' },
              { id: 'errors', en: 'Errors & Review', hi: 'त्रुटियाँ' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setPage(1);
              }}
              className={`h-9 px-3.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-[#E5F6F1] text-[#007D69]'
                  : 'text-[#536563] hover:bg-[#F5F7F8]'
              }`}
            >
              {lang === 'hi' ? t.hi : t.en}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-[#657572] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={lang === 'hi' ? 'दवाई खोजें...' : 'Search preview rows...'}
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E2E9E6] text-xs bg-white"
          />
        </div>
      </div>

      {/* Paginated Preview Table */}
      <div className="bg-white border border-[#E2E9E6] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-[#F5F8F7] border-b border-[#E2E9E6] text-xs font-semibold text-[#586B66]">
                <th className="py-3 px-3 w-10">Skip</th>
                <th className="py-3 px-3 w-14">Row</th>
                <th className="py-3 px-3 min-w-[200px]">
                  {lang === 'hi' ? 'दवाई' : 'Medicine'}
                </th>
                <th className="py-3 px-3">{lang === 'hi' ? 'निर्माता' : 'Manufacturer'}</th>
                <th className="py-3 px-3">{lang === 'hi' ? 'बैच' : 'Batch'}</th>
                <th className="py-3 px-3 text-right">{lang === 'hi' ? 'वर्तमान' : 'Current'}</th>
                <th className="py-3 px-3 text-right">{lang === 'hi' ? 'नया' : 'New'}</th>
                <th className="py-3 px-3 text-right">{lang === 'hi' ? 'अंतिम' : 'Final'}</th>
                <th className="py-3 px-3 text-right">MRP</th>
                <th className="py-3 px-3 text-right">{lang === 'hi' ? 'बिक्री' : 'Selling'}</th>
                <th className="py-3 px-3">{lang === 'hi' ? 'स्थिति' : 'Status'}</th>
                <th className="py-3 px-3 text-right">{lang === 'hi' ? 'संपादन' : 'Edit'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E9E6]">
              {paged.map((r) => {
                const isEditing = editingRowNum === r.rowNumber;
                return (
                  <React.Fragment key={r.rowNumber}>
                    <tr className={getRowBg(r.classification, r.skip)}>
                      <td className="py-3 px-3">
                        <input
                          type="checkbox"
                          checked={!r.skip}
                          disabled={r.classification === 'error' || r.classification === 'duplicate'}
                          onChange={(e) => onUpdateRow(r.rowNumber, { skip: !e.target.checked })}
                          className="rounded border-[#CBD8D3] text-[#007D69]"
                          aria-label={`Include row ${r.rowNumber}`}
                        />
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-[#657572]">{r.rowNumber}</td>
                      <td className="py-3 px-3">
                        {isEditing ? (
                          <input
                            value={editDraft.medicineName}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, medicineName: e.target.value })
                            }
                            className="w-full h-8 px-2 rounded border border-[#007D69] text-xs bg-white"
                          />
                        ) : (
                          <div>
                            <p className="font-semibold text-[#172B29]">{r.medicineName || '—'}</p>
                            {r.sku && <p className="text-[11px] font-mono text-[#657572]">{r.sku}</p>}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-[#536563]">
                        {isEditing ? (
                          <input
                            value={editDraft.manufacturer}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, manufacturer: e.target.value })
                            }
                            className="w-full h-8 px-2 rounded border border-[#007D69] text-xs bg-white"
                          />
                        ) : (
                          r.manufacturer || '—'
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs font-mono">
                        {isEditing ? (
                          <input
                            value={editDraft.batchNo}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, batchNo: e.target.value })
                            }
                            className="w-24 h-8 px-2 rounded border border-[#007D69] text-xs bg-white"
                          />
                        ) : (
                          r.batchNo || '—'
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-xs text-[#657572]">
                        {r.currentQty}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-xs">
                        {isEditing ? (
                          <input
                            type="number"
                            value={editDraft.newQty}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, newQty: e.target.value })
                            }
                            className="w-16 h-8 px-2 rounded border border-[#007D69] text-xs bg-white text-right"
                          />
                        ) : (
                          r.newQty ?? '—'
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-xs font-bold text-[#007D69]">
                        {r.currentQty !== r.finalQty ? (
                          <span>
                            {r.currentQty} → {r.finalQty}
                          </span>
                        ) : (
                          r.finalQty
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-xs">
                        {isEditing ? (
                          <input
                            type="number"
                            step="0.01"
                            value={editDraft.mrpRupees}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, mrpRupees: e.target.value })
                            }
                            className="w-20 h-8 px-2 rounded border border-[#007D69] text-xs bg-white text-right"
                          />
                        ) : r.mrpPaise !== null ? (
                          r.currentMrpPaise !== null && r.currentMrpPaise !== r.mrpPaise ? (
                            <span>
                              {formatInr(r.currentMrpPaise)} → {formatInr(r.mrpPaise)}
                            </span>
                          ) : (
                            formatInr(r.mrpPaise)
                          )
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-xs font-semibold">
                        {isEditing ? (
                          <input
                            type="number"
                            step="0.01"
                            value={editDraft.sellRupees}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, sellRupees: e.target.value })
                            }
                            className="w-20 h-8 px-2 rounded border border-[#007D69] text-xs bg-white text-right"
                          />
                        ) : r.sellingPricePaise !== null ? (
                          r.currentSellingPaise !== null &&
                          r.currentSellingPaise !== r.sellingPricePaise ? (
                            <span>
                              {formatInr(r.currentSellingPaise)} →{' '}
                              {formatInr(r.sellingPricePaise)}
                            </span>
                          ) : (
                            formatInr(r.sellingPricePaise)
                          )
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs">
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white border border-[#E2E9E6] capitalize">
                          {r.classification.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        {isEditing ? (
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => saveEdit(r)}
                              className="p-1.5 rounded bg-[#007D69] text-white"
                              aria-label="Save row edit"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRowNum(null)}
                              className="p-1.5 rounded border border-[#E2E9E6] bg-white text-[#536563]"
                              aria-label="Cancel row edit"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEdit(r)}
                            className="p-1.5 rounded border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-[#007D69]"
                            aria-label={`Edit row ${r.rowNumber}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>

                    {(r.errors.length > 0 || r.warnings.length > 0 || r.inRecycleBin) && (
                      <tr className={getRowBg(r.classification, r.skip)}>
                        <td colSpan={12} className="px-4 pb-2.5 pt-0 text-xs space-y-1">
                          {r.errors.map((err, idx) => (
                            <p key={idx} className="text-[#C43D42] font-medium">
                              • {err}
                            </p>
                          ))}
                          {r.warnings.map((w, idx) => (
                            <p key={idx} className="text-amber-800 font-medium">
                              • {w}
                            </p>
                          ))}
                          {r.inRecycleBin && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <span className="font-semibold text-amber-900">
                                {lang === 'hi'
                                  ? 'यह दवाई रीसायकल बिन में है।'
                                  : 'This medicine is in the Recycle Bin.'}
                              </span>
                              <button
                                type="button"
                                onClick={() => onRestoreRecycleBinRow(r)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#007D69] text-white text-[11px] font-semibold"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>
                                  {lang === 'hi'
                                    ? 'मौजूदा दवाई बहाल करें'
                                    : 'Restore Existing Medicine'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onUpdateRow(r.rowNumber, { skip: true })}
                                className="px-2.5 py-1 rounded-lg border border-[#E2E9E6] bg-white text-[11px] font-semibold text-[#536563]"
                              >
                                {lang === 'hi' ? 'छोड़ें' : 'Skip'}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-[#E2E9E6] flex items-center justify-between text-xs text-[#657572]">
            <span>
              Page {page} of {totalPages} ({filtered.length} rows)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1.5 rounded-lg border border-[#E2E9E6] disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 rounded-lg border border-[#E2E9E6] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
