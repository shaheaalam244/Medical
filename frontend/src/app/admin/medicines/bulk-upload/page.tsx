'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Layers,
  PackagePlus,
  RefreshCw,
  RotateCcw,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { adminKeys, useAdminContext } from '@/lib/adminQuery';
import { AdminPageContainer, SelectInput } from '@/components/admin/AdminUI';
import {
  BulkPreviewRow,
  BulkUploadReviewTable,
} from '@/components/admin/BulkUploadReviewTable';

type UploadType = 'add_new' | 'update_stock' | 'add_and_update';
type StockMode = 'add' | 'set';

interface PreviewResponse {
  filename: string;
  fileHash: string;
  headers: string[];
  priorDuplicateFile: { filename: string; committedAt: string } | null;
  detectedColumns: {
    mapping: Record<string, string>;
    unmappedHeaders: string[];
    missingRequiredFields: string[];
  };
  summary: {
    totalRows: number;
    newMedicines: number;
    existingMedicines: number;
    newBatches: number;
    needsReview: number;
    errors: number;
    duplicates: number;
    unchanged: number;
    stockReductions: number;
    priceChanges: number;
  };
  rows: BulkPreviewRow[];
}

interface ImportHistoryItem {
  id: string;
  filename: string;
  uploadType: string;
  stockMode: string | null;
  status: string;
  canUndo: boolean;
  summary: {
    totalRows: number;
    inserted: number;
    changed: number;
    rejected: number;
  };
  createdBy: string;
  committedAt: string | null;
  createdAt: string;
}

const CANONICAL_OPTIONS = [
  { value: '', label: 'Ignore column' },
  { value: 'medicineName', label: 'Medicine Name' },
  { value: 'genericName', label: 'Generic Name' },
  { value: 'salt', label: 'Salt / Composition' },
  { value: 'strength', label: 'Strength' },
  { value: 'form', label: 'Dosage Form' },
  { value: 'category', label: 'Category' },
  { value: 'manufacturer', label: 'Manufacturer' },
  { value: 'packSize', label: 'Pack Size' },
  { value: 'unit', label: 'Unit' },
  { value: 'batchNo', label: 'Batch Number' },
  { value: 'mfgDate', label: 'Manufacturing Date' },
  { value: 'expiryDate', label: 'Expiry Date' },
  { value: 'quantity', label: 'Quantity' },
  { value: 'mrp', label: 'MRP' },
  { value: 'sellingPrice', label: 'Selling Price' },
  { value: 'purchasePrice', label: 'Purchase Price' },
  { value: 'sku', label: 'SKU' },
  { value: 'barcode', label: 'Barcode' },
];

export default function BulkUploadMedicinesPage() {
  const ctx = useAdminContext();
  const lang = ctx?.lang || 'en';
  const isOwner = ctx?.user?.role === 'owner';
  const queryClient = useQueryClient();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [uploadType, setUploadType] = useState<UploadType>('add_new');
  const [stockMode, setStockMode] = useState<StockMode | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [previewData, setPreviewData] = useState<PreviewResponse | null>(null);
  const [rows, setRows] = useState<BulkPreviewRow[]>([]);
  const [customMapping, setCustomMapping] = useState<Record<string, string>>({});
  const [needsColumnMatch, setNeedsColumnMatch] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [commitProgress, setCommitProgress] = useState(0);
  const [commitResult, setCommitResult] = useState<{
    jobId: string;
    summary: {
      totalRows: number;
      inserted: number;
      changed: number;
      batchesCreated: number;
      skipped: number;
      rejected: number;
    };
  } | null>(null);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [undoTarget, setUndoTarget] = useState<ImportHistoryItem | null>(null);
  const [undoing, setUndoing] = useState(false);

  const historyQuery = useQuery({
    queryKey: [...adminKeys.all, 'imports-history'],
    queryFn: async () => {
      const res = await apiFetch<{ items: ImportHistoryItem[] }>('/admin/imports');
      return res.ok && res.data ? res.data.items : [];
    },
    enabled: historyOpen,
  });

  const handleFilePick = (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) {
      setErrorMsg(
        lang === 'hi'
          ? 'असमर्थित फ़ाइल प्रकार। केवल XLSX या CSV फ़ाइल चुनें।'
          : 'Unsupported format. Please select an XLSX or CSV file.'
      );
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg(
        lang === 'hi' ? 'फ़ाइल का आकार 10 MB से कम होना चाहिए।' : 'Maximum file size is 10 MB.'
      );
      return;
    }
    setSelectedFile(file);
    setPreviewData(null);
    setNeedsColumnMatch(false);
  };

  const runPreview = useCallback(
    async (overrideMapping?: Record<string, string>) => {
      if (!selectedFile) return;
      if ((uploadType === 'update_stock' || uploadType === 'add_and_update') && !stockMode) {
        setErrorMsg(
          lang === 'hi'
            ? 'कृपया स्टॉक अपडेट मोड चुनें (मौजूदा स्टॉक में जोड़ें या सटीक स्टॉक सेट करें)।'
            : 'Please select a Stock Update Mode before checking medicines.'
        );
        return;
      }

      setChecking(true);
      setErrorMsg(null);
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('uploadType', uploadType);
      if (stockMode) fd.append('stockMode', stockMode);
      if (overrideMapping) fd.append('customMapping', JSON.stringify(overrideMapping));

      const res = await apiFetch<PreviewResponse>('/admin/imports/bulk-preview', {
        method: 'POST',
        body: fd,
      });
      setChecking(false);

      if (!res.ok || !res.data) {
        setErrorMsg(res.error?.message || 'Unable to check file.');
        return;
      }

      setPreviewData(res.data);
      setRows(res.data.rows);
      setCustomMapping(res.data.detectedColumns.mapping);

      if (res.data.detectedColumns.missingRequiredFields.length > 0 && !overrideMapping) {
        setNeedsColumnMatch(true);
      } else {
        setNeedsColumnMatch(false);
        setStep(2);
      }
    },
    [selectedFile, uploadType, stockMode, lang]
  );

  const handleUpdateRow = (rowNumber: number, patch: Partial<BulkPreviewRow>) => {
    setRows((prev) => prev.map((r) => (r.rowNumber === rowNumber ? { ...r, ...patch } : r)));
  };

  const handleRestoreRecycleBinRow = async (row: BulkPreviewRow) => {
    if (!row.existingProductId) return;
    const res = await apiFetch(`/admin/medicines/${row.existingProductId}/restore`, {
      method: 'POST',
    });
    if (res.ok) {
      await runPreview(customMapping);
    } else {
      setErrorMsg(res.error?.message || 'Unable to restore medicine from Recycle Bin.');
    }
  };

  const eligibleRows = useMemo(
    () =>
      rows.filter(
        (r) =>
          !r.skip &&
          r.classification !== 'error' &&
          r.classification !== 'duplicate' &&
          r.classification !== 'no_changes'
      ),
    [rows]
  );

  const handleDownloadErrors = async () => {
    const res = await fetch('/api/v1/admin/imports/bulk-errors.xlsx', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ rows }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bulk-upload-errors.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmImport = async () => {
    if (!previewData || committing) return;
    setConfirmOpen(false);
    setCommitting(true);
    setStep(3);
    setCommitProgress(15);

    const idempotencyKey = `${previewData.fileHash}-${Date.now()}`;
    const res = await apiFetch<{
      jobId: string;
      summary: {
        totalRows: number;
        inserted: number;
        changed: number;
        batchesCreated: number;
        skipped: number;
        rejected: number;
      };
    }>('/admin/imports/bulk-confirm', {
      method: 'POST',
      body: JSON.stringify({
        filename: previewData.filename,
        fileHash: previewData.fileHash,
        uploadType,
        stockMode,
        rows,
        idempotencyKey,
      }),
    });

    setCommitProgress(100);
    setCommitting(false);

    if (!res.ok || !res.data) {
      setErrorMsg(res.error?.message || 'Import failed.');
      setStep(2);
      return;
    }

    setCommitResult(res.data);
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'medicines'] });
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'stock'] });
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'expiry-alerts'] });
    queryClient.invalidateQueries({ queryKey: adminKeys.categories() });
    queryClient.invalidateQueries({ queryKey: ['admin', 'weekly-editable-stock'] });
    queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'imports-history'] });
  };

  const handleUndoImport = async (job: ImportHistoryItem) => {
    setUndoing(true);
    const res = await apiFetch(`/admin/imports/${job.id}/undo`, { method: 'POST' });
    setUndoing(false);
    if (!res.ok) {
      setErrorMsg(res.error?.message || 'Unable to undo import');
      setUndoTarget(null);
      return;
    }
    setUndoTarget(null);
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'imports-history'] });
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'medicines'] });
    queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
  };

  useEffect(() => {
    if (uploadType === 'add_new') {
      queueMicrotask(() => setStockMode(null));
    }
  }, [uploadType]);

  const templateHref =
    uploadType === 'update_stock'
      ? '/api/v1/admin/imports/template-stock'
      : '/api/v1/admin/imports/template-add';

  return (
    <AdminPageContainer variant="full" className="space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/admin/medicines"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#007D69] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{lang === 'hi' ? 'दवाइयों पर वापस जाएँ' : 'Back to Medicines'}</span>
          </Link>
          <h1 className="text-[24px] font-bold text-[#172B29]">
            {lang === 'hi' ? 'दवाइयाँ बल्क अपलोड करें' : 'Bulk Upload Medicines'}
          </h1>
          <p className="text-sm text-[#657572]">
            {lang === 'hi'
              ? 'एक्सेल फ़ाइल से एक साथ कई दवाइयाँ जोड़ें या स्टॉक व कीमतें अपडेट करें।'
              : 'Add or update multiple medicines using an Excel file.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setHistoryOpen((v) => !v)}
          className="inline-flex items-center gap-2 h-[42px] px-4 rounded-xl border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-sm font-semibold text-[#172B29]"
        >
          <History className="w-4 h-4 text-[#007D69]" />
          <span>{lang === 'hi' ? 'अपलोड इतिहास' : 'Import History'}</span>
        </button>
      </div>

      {/* 4-Step Progress Indicator: Upload Excel -> Import -> Review & Save -> Website Update */}
      <div className="bg-white border border-[#E2E9E6] rounded-2xl p-4 flex flex-wrap items-center gap-4">
        {[
          { num: 1, en: '1. Upload Excel', hi: '1. एक्सेल अपलोड' },
          { num: 2, en: '2. Import', hi: '2. इम्पोर्ट' },
          { num: 3, en: '3. Review & Save', hi: '3. समीक्षा और सहेजें' },
          { num: 4, en: '4. Website Update', hi: '4. वेबसाइट अपडेट' },
        ].map((s) => {
          const currentVisualStep =
            step === 1 ? (checking ? 2 : 1) : step === 2 ? 3 : 4;
          const active = currentVisualStep === s.num;
          const done = currentVisualStep > s.num;
          return (
            <div key={s.num} className="flex items-center gap-2.5">
              <span
                className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center ${
                  done
                    ? 'bg-[#007D69] text-white'
                    : active
                      ? 'bg-[#E5F6F1] text-[#007D69] border border-[#007D69]'
                      : 'bg-[#F5F7F8] text-[#657572]'
                }`}
              >
                {done ? '✓' : s.num}
              </span>
              <span
                className={`text-sm font-semibold ${
                  active || done ? 'text-[#172B29]' : 'text-[#657572]'
                }`}
              >
                {lang === 'hi' ? s.hi : s.en}
              </span>
            </div>
          );
        })}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Import History Drawer/Panel */}
      {historyOpen && (
        <div className="bg-white border border-[#E2E9E6] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#172B29]">
              {lang === 'hi' ? 'पिछले बल्क अपलोड' : 'Import History'}
            </h2>
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              className="text-xs font-semibold text-[#536563]"
            >
              Close
            </button>
          </div>
          {historyQuery.isLoading ? (
            <p className="text-xs text-[#657572]">Loading history...</p>
          ) : (historyQuery.data || []).length === 0 ? (
            <p className="text-xs text-[#657572]">No imports recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E9E6] text-[#657572]">
                    <th className="py-2 pr-3">File Name</th>
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Imported By</th>
                    <th className="py-2 px-3">Upload Type</th>
                    <th className="py-2 px-3 text-right">Added</th>
                    <th className="py-2 px-3 text-right">Updated</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E9E6]">
                  {(historyQuery.data || []).map((j) => (
                    <tr key={j.id}>
                      <td className="py-2.5 pr-3 font-medium text-[#172B29]">{j.filename}</td>
                      <td className="py-2.5 px-3 text-[#657572]">
                        {new Date(j.committedAt || j.createdAt).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 text-[#536563]">{j.createdBy}</td>
                      <td className="py-2.5 px-3 capitalize">{j.uploadType.replace(/_/g, ' ')}</td>
                      <td className="py-2.5 px-3 text-right font-semibold text-[#007D69]">
                        {j.summary?.inserted ?? 0}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold">
                        {j.summary?.changed ?? 0}
                      </td>
                      <td className="py-2.5 px-3 capitalize">{j.status.replace(/_/g, ' ')}</td>
                      <td className="py-2.5 pl-3 text-right">
                        {isOwner && j.canUndo && (
                          <button
                            type="button"
                            onClick={() => setUndoTarget(j)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-semibold"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Undo Import</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* STEP 1: Select Upload Type + Template + File Dropzone */}
      {step === 1 && (
        <div className="space-y-6">
          {/* Upload Type Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(
              [
                {
                  id: 'add_new',
                  icon: PackagePlus,
                  enTitle: 'Add New Medicines',
                  hiTitle: 'नई दवाइयाँ जोड़ें',
                  enDesc: 'Add multiple new medicines with their details, prices and opening stock. Existing medicines remain unchanged.',
                  hiDesc: 'विवरण, कीमत और शुरुआती स्टॉक के साथ नई दवाइयाँ जोड़ें। पुरानी दवाइयाँ नहीं बदलेंगी।',
                },
                {
                  id: 'update_stock',
                  icon: RefreshCw,
                  enTitle: 'Update Stock & Prices',
                  hiTitle: 'स्टॉक व कीमतें अपडेट करें',
                  enDesc: 'Update quantities and prices of existing medicines without entering all their details again.',
                  hiDesc: 'सभी विवरण दोबारा भरे बिना मौजूदा दवाइयों की मात्रा और कीमतें अपडेट करें।',
                },
                {
                  id: 'add_and_update',
                  icon: Layers,
                  enTitle: 'Add & Update Medicines',
                  hiTitle: 'नई जोड़ें व मौजूदा अपडेट करें',
                  enDesc: 'Add new medicines and update existing medicines using the same Excel file.',
                  hiDesc: 'एक ही एक्सेल फ़ाइल से नई दवाइयाँ जोड़ें और मौजूदा अपडेट करें।',
                },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const selected = uploadType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setUploadType(opt.id)}
                  className={`text-left rounded-2xl border p-5 transition-all space-y-2.5 ${
                    selected
                      ? 'border-[#007D69] bg-[#E5F6F1]/40 ring-2 ring-[#007D69]/15'
                      : 'border-[#E2E9E6] bg-white hover:border-[#007D69]/50'
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl bg-[#E5F6F1] text-[#007D69] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-[#172B29]">
                    {lang === 'hi' ? opt.hiTitle : opt.enTitle}
                  </h3>
                  <p className="text-xs text-[#657572] leading-relaxed">
                    {lang === 'hi' ? opt.hiDesc : opt.enDesc}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Download Templates */}
          <div className="bg-white border border-[#E2E9E6] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-[#172B29]">
                {lang === 'hi' ? 'तैयार एक्सेल टेम्पलेट डाउनलोड करें' : 'Download Excel Template'}
              </h3>
              <p className="text-xs text-[#657572] mt-0.5">
                {uploadType === 'update_stock'
                  ? lang === 'hi'
                    ? 'वर्तमान स्टॉक और बैच नंबर के साथ भरी हुई एक्सेल शीट डाउनलोड करें।'
                    : 'Download your existing inventory pre-filled with current quantities and prices.'
                  : lang === 'hi'
                    ? 'उदाहरण और निर्देशों के साथ 3-शीट वाला एक्सेल टेम्पलेट डाउनलोड करें।'
                    : 'Includes Medicines sheet, 5 Examples, and English/Hindi Instructions.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <a
                href={templateHref}
                className="inline-flex items-center gap-2 h-[42px] px-4 rounded-xl border border-[#007D69] text-[#007D69] bg-white hover:bg-[#E5F6F1] text-xs font-semibold transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>
                  {lang === 'hi' ? 'एक्सेल टेम्पलेट डाउनलोड करें' : 'Download Excel Template'}
                </span>
              </a>
              {uploadType !== 'add_new' && (
                <a
                  href="/api/v1/admin/imports/editable-stock"
                  className="inline-flex items-center gap-2 h-[42px] px-4 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-xs font-semibold transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>
                    {lang === 'hi' ? 'मौजूदा स्टॉक डाउनलोड करें' : 'Download Current Inventory'}
                  </span>
                </a>
              )}
            </div>
          </div>

          {/* Stock Update Mode (Required when updating stock) */}
          {uploadType !== 'add_new' && (
            <div className="bg-white border border-[#E2E9E6] rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#172B29]">
                {lang === 'hi' ? 'स्टॉक अपडेट मोड चुनें *' : 'Select Stock Update Mode *'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setStockMode('add')}
                  className={`text-left rounded-xl border p-4 space-y-1 transition-all ${
                    stockMode === 'add'
                      ? 'border-[#007D69] bg-[#E5F6F1]/50'
                      : 'border-[#E2E9E6] bg-white'
                  }`}
                >
                  <p className="text-sm font-bold text-[#172B29]">
                    {lang === 'hi' ? 'विकल्प A — मौजूदा स्टॉक में जोड़ें' : 'Option A — Add to Existing Stock'}
                  </p>
                  <p className="text-xs text-[#657572]">
                    {lang === 'hi'
                      ? 'जब नया माल आए। उदाहरण: वर्तमान 50 + एक्सेल 20 = अंतिम 70।'
                      : 'Use when new stock arrives. Example: Current 50 + Excel 20 = Final 70.'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setStockMode('set')}
                  className={`text-left rounded-xl border p-4 space-y-1 transition-all ${
                    stockMode === 'set'
                      ? 'border-[#007D69] bg-[#E5F6F1]/50'
                      : 'border-[#E2E9E6] bg-white'
                  }`}
                >
                  <p className="text-sm font-bold text-[#172B29]">
                    {lang === 'hi' ? 'विकल्प B — सटीक स्टॉक सेट करें' : 'Option B — Set Exact Stock'}
                  </p>
                  <p className="text-xs text-[#657572]">
                    {lang === 'hi'
                      ? 'भौतिक गिनती के बाद उपयोग करें। उदाहरण: वर्तमान 50, एक्सेल 20 = अंतिम 20।'
                      : 'Use after physical stock count. Example: Current 50, Excel 20 = Final 20.'}
                  </p>
                </button>
              </div>
            </div>
          )}

          {/* Drag & Drop Upload Box */}
          <div className="bg-white border border-[#E2E9E6] rounded-2xl p-6 space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFilePick(e.dataTransfer.files?.[0]);
              }}
              className={`rounded-2xl border-2 border-dashed p-8 text-center space-y-3 transition-colors ${
                dragActive
                  ? 'border-[#007D69] bg-[#E5F6F1]/60'
                  : 'border-[#CBD8D3] bg-[#F6F8F9]'
              }`}
            >
              <div className="mx-auto w-12 h-12 rounded-2xl bg-[#E5F6F1] text-[#007D69] flex items-center justify-center">
                <UploadCloud className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#172B29]">
                  {lang === 'hi' ? 'अपनी एक्सेल फ़ाइल अपलोड करें' : 'Upload your Excel file'}
                </h3>
                <p className="text-xs text-[#657572] mt-1">
                  {lang === 'hi'
                    ? 'फ़ाइल यहाँ खींचकर छोड़ें या अपने डिवाइस से चुनें।'
                    : 'Drag and drop your file here or choose it from your device.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 h-[42px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold"
              >
                {lang === 'hi' ? 'फ़ाइल चुनें' : 'Choose File'}
              </button>
              <p className="text-[11px] text-[#657572]">
                {lang === 'hi'
                  ? 'समर्थित फ़ॉर्मेट: XLSX, CSV · अधिकतम आकार: 10 MB'
                  : 'Supported formats: XLSX, CSV · Maximum file size: 10 MB'}
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept=".xlsx,.csv"
              onChange={(e) => {
                handleFilePick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            {selectedFile && (
              <div className="rounded-xl border border-[#E2E9E6] bg-[#F6F8F9] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <FileSpreadsheet className="w-5 h-5 text-[#007D69] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#172B29] truncate">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-[#657572]">
                      {(selectedFile.size / 1024).toFixed(1)} KB
                      {previewData ? ` · ${previewData.summary.totalRows} rows detected` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 px-3 rounded-lg border border-[#E2E9E6] bg-white text-xs font-semibold text-[#172B29]"
                  >
                    {lang === 'hi' ? 'फ़ाइल बदलें' : 'Replace'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      setPreviewData(null);
                    }}
                    className="h-9 px-3 rounded-lg border border-red-200 bg-white text-xs font-semibold text-red-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={checking}
                    onClick={() => runPreview()}
                    className="h-10 px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold disabled:opacity-50"
                  >
                    {checking
                      ? lang === 'hi'
                        ? 'फ़ाइल पढ़ी और जांची जा रही है...'
                        : 'Importing & validating...'
                      : lang === 'hi'
                        ? 'इम्पोर्ट करें'
                        : 'Import'}
                  </button>
                </div>
              </div>
            )}

            {/* Simple Column Selection UI when automatic detection misses required columns */}
            {needsColumnMatch && previewData && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                <p className="text-sm font-bold text-amber-900">
                  {lang === 'hi'
                    ? 'कुछ कॉलम पहचाने नहीं जा सके। कृपया नीचे मिलान करें:'
                    : 'Some required columns were not recognized. Please match them below:'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {previewData.headers.map((hdr) => (
                    <div key={hdr} className="flex items-center justify-between gap-2 bg-white p-2.5 rounded-lg border border-amber-200">
                      <span className="text-xs font-semibold text-[#172B29] truncate">{hdr}</span>
                      <SelectInput
                        value={customMapping[hdr] || ''}
                        onChange={(e) =>
                          setCustomMapping((prev) => ({ ...prev, [hdr]: e.target.value }))
                        }
                        className="!h-9 !w-48 !text-xs"
                      >
                        {CANONICAL_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </SelectInput>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => runPreview(customMapping)}
                  className="h-10 px-5 rounded-xl bg-[#007D69] text-white text-xs font-semibold"
                >
                  {lang === 'hi' ? 'मिलान लागू करें और जांचें' : 'Apply & Check Medicines'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: Preview & Review Dashboard */}
      {step === 2 && previewData && (
        <div className="space-y-4">
          {previewData.priorDuplicateFile && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
              <span>
                This exact file ({previewData.priorDuplicateFile.filename}) was already imported earlier. Please review carefully to avoid duplicate additions.
              </span>
            </div>
          )}

          <BulkUploadReviewTable
            rows={rows}
            summary={previewData.summary}
            lang={lang}
            stockMode={stockMode}
            onUpdateRow={handleUpdateRow}
            onRestoreRecycleBinRow={handleRestoreRecycleBinRow}
          />

          {/* Sticky Bottom Action Bar */}
          <div className="sticky bottom-3 z-20 bg-white border border-[#E2E9E6] rounded-2xl p-4 shadow-lg flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="h-[42px] px-4 rounded-xl border border-[#E2E9E6] text-sm font-semibold text-[#536563]"
            >
              {lang === 'hi' ? 'वापस जाएँ' : 'Back'}
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              {(previewData.summary.errors > 0 || previewData.summary.needsReview > 0) && (
                <button
                  type="button"
                  onClick={handleDownloadErrors}
                  className="inline-flex items-center gap-1.5 h-[42px] px-4 rounded-xl border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29]"
                >
                  <Download className="w-4 h-4 text-[#C43D42]" />
                  <span>{lang === 'hi' ? 'त्रुटि रिपोर्ट डाउनलोड करें' : 'Download Errors'}</span>
                </button>
              )}

              <button
                type="button"
                disabled={eligibleRows.length === 0}
                onClick={() => setConfirmOpen(true)}
                className="h-[42px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold disabled:opacity-45"
              >
                {lang === 'hi'
                  ? `सहेजें और अपडेट करें (${eligibleRows.length})`
                  : `Save & Update (${eligibleRows.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Progress & Completion */}
      {step === 3 && (
        <div className="bg-white border border-[#E2E9E6] rounded-2xl p-8 max-w-xl mx-auto text-center space-y-5">
          {committing ? (
            <>
              <div className="mx-auto w-12 h-12 rounded-2xl bg-[#E5F6F1] text-[#007D69] flex items-center justify-center">
                <RefreshCw className="w-6 h-6 animate-spin" />
              </div>
              <h2 className="text-lg font-bold text-[#172B29]">
                {lang === 'hi' ? 'दवाइयाँ सहेजी जा रही हैं...' : 'Importing medicines...'}
              </h2>
              <div className="w-full h-2.5 rounded-full bg-[#E2E9E6] overflow-hidden">
                <div
                  className="h-full bg-[#007D69] transition-all duration-300"
                  style={{ width: `${commitProgress}%` }}
                />
              </div>
              <p className="text-xs text-[#657572]">{commitProgress}% completed</p>
            </>
          ) : commitResult ? (
            <>
              <div className="mx-auto w-12 h-12 rounded-2xl bg-[#E5F6F1] text-[#007D69] flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h2 className="text-xl font-bold text-[#172B29]">
                {lang === 'hi'
                  ? 'सफलतापूर्वक सहेजा गया और वेबसाइट अपडेट हुई'
                  : 'Saved & Website Updated Automatically'}
              </h2>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-left text-xs">
                <div className="rounded-xl bg-[#F6F8F9] p-3">
                  <span className="text-[#657572] block">Medicines added</span>
                  <b className="text-base text-[#007D69]">{commitResult.summary.inserted}</b>
                </div>
                <div className="rounded-xl bg-[#F6F8F9] p-3">
                  <span className="text-[#657572] block">Medicines updated</span>
                  <b className="text-base text-[#172B29]">{commitResult.summary.changed}</b>
                </div>
                <div className="rounded-xl bg-[#F6F8F9] p-3">
                  <span className="text-[#657572] block">Batches created</span>
                  <b className="text-base text-[#172B29]">{commitResult.summary.batchesCreated}</b>
                </div>
                <div className="rounded-xl bg-[#F6F8F9] p-3">
                  <span className="text-[#657572] block">Skipped rows</span>
                  <b className="text-base text-[#536563]">{commitResult.summary.skipped}</b>
                </div>
                <div className="rounded-xl bg-[#F6F8F9] p-3">
                  <span className="text-[#657572] block">Failed rows</span>
                  <b className="text-base text-[#C43D42]">{commitResult.summary.rejected}</b>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <Link
                  href="/admin/medicines"
                  className="h-[42px] px-5 rounded-xl bg-[#007D69] text-white text-sm font-semibold inline-flex items-center"
                >
                  {lang === 'hi' ? 'दवाइयाँ देखें' : 'View Medicines'}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setSelectedFile(null);
                    setPreviewData(null);
                    setCommitResult(null);
                  }}
                  className="h-[42px] px-4 rounded-xl border border-[#E2E9E6] text-sm font-semibold text-[#172B29]"
                >
                  {lang === 'hi' ? 'एक और फ़ाइल अपलोड करें' : 'Upload Another File'}
                </button>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* Final Confirmation Modal */}
      {confirmOpen && previewData && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white w-full max-w-md rounded-2xl border border-[#E2E9E6] shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E9E6]">
              <h3 className="text-lg font-bold text-[#172B29]">
                Ready to import {eligibleRows.length} rows?
              </h3>
            </div>
            <div className="p-5 space-y-3 text-sm text-[#536563]">
              <div className="rounded-xl bg-[#F6F8F9] p-3.5 space-y-1 text-xs">
                <p>New medicines: <b>{eligibleRows.filter((r) => r.classification === 'new_medicine').length}</b></p>
                <p>Existing medicines updated: <b>{eligibleRows.filter((r) => r.existingProductId).length}</b></p>
                <p>Skipped rows: <b>{rows.length - eligibleRows.length}</b></p>
                {stockMode && (
                  <p>
                    Stock mode:{' '}
                    <b>{stockMode === 'add' ? 'Add to Existing Stock' : 'Set Exact Stock'}</b>
                  </p>
                )}
              </div>

              {(previewData.summary.stockReductions > 0 || previewData.summary.priceChanges > 0) && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                  Warning: {previewData.summary.stockReductions} stock reduction(s) and{' '}
                  {previewData.summary.priceChanges} price change(s) will be applied.
                </div>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-[#E2E9E6] bg-[#F6F8F9] flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="h-10 px-4 rounded-xl border border-[#E2E9E6] bg-white text-sm font-semibold text-[#536563]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                className="h-10 px-5 rounded-xl bg-[#007D69] text-white text-sm font-semibold"
              >
                {lang === 'hi' ? 'सहेजें और अपडेट करें' : 'Save & Update'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Undo Confirmation Modal */}
      {undoTarget && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white w-full max-w-md rounded-2xl border border-[#E2E9E6] p-5 space-y-4">
            <h3 className="text-base font-bold text-[#172B29]">Undo Import?</h3>
            <p className="text-xs text-[#536563]">
              Reverting <b>{undoTarget.filename}</b> will move newly created medicines to Recycle Bin and restore previous quantities/prices where no later changes occurred.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUndoTarget(null)}
                className="h-9 px-3.5 rounded-lg border border-[#E2E9E6] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={undoing}
                onClick={() => handleUndoImport(undoTarget)}
                className="h-9 px-4 rounded-lg bg-[#C43D42] text-white text-xs font-semibold"
              >
                {undoing ? 'Undoing...' : 'Undo Import'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminPageContainer>
  );
}
