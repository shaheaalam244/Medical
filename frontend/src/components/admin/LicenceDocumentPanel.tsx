'use client';

import React, { useRef, useState } from 'react';
import {
  Camera,
  Download,
  Eye,
  FileText,
  History,
  Lock,
  RefreshCw,
  UploadCloud,
  X,
} from 'lucide-react';
import { AdminLicenceItem } from '@/types/api';
import { formatAdminDate, formatFileSize } from './licenceConstants';

interface LicenceDocumentPanelProps {
  licence: AdminLicenceItem | null;
  lang: 'en' | 'hi';
  uploading: boolean;
  onUploadFile: (file: File) => Promise<void>;
}

const ACCEPTED_MIME = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

export function LicenceDocumentPanel({
  licence,
  lang,
  uploading,
  onUploadFile,
}: LicenceDocumentPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewFileQuery, setPreviewFileQuery] = useState<string | null>(null);

  const validateAndUpload = async (file: File | undefined) => {
    if (!file) return;
    setLocalError(null);
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const okType =
      ACCEPTED_MIME.includes(file.type) || ['pdf', 'jpg', 'jpeg', 'png', 'webp'].includes(ext);
    if (!okType) {
      setLocalError(
        lang === 'hi'
          ? 'केवल PDF, JPG, JPEG, PNG या WebP फ़ाइलें समर्थित हैं।'
          : 'Only PDF, JPG, JPEG, PNG, or WebP files are supported.'
      );
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setLocalError(
        lang === 'hi' ? 'फ़ाइल का आकार 8 MB से कम होना चाहिए।' : 'File size must be under 8 MB.'
      );
      return;
    }
    await onUploadFile(file);
  };

  const docUrl = (download = false, historyFilename?: string | null) => {
    if (!licence) return '#';
    const params = new URLSearchParams();
    if (download) params.set('download', '1');
    if (historyFilename) params.set('file', historyFilename);
    const qs = params.toString();
    return `/api/v1/admin/licences/${licence.id}/document${qs ? `?${qs}` : ''}`;
  };

  const meta = licence?.documentMeta;
  const isPdfPreview = (meta?.mimeType || '').includes('pdf') || (meta?.originalName || '').toLowerCase().endsWith('.pdf');

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[14px] font-medium text-[#172B29]">
          {lang === 'hi' ? 'लाइसेंस दस्तावेज़' : 'Licence Document'}
        </span>
        <span className="inline-flex items-center gap-1 text-[12px] text-[#657572]">
          <Lock className="w-3.5 h-3.5 text-[#007D69]" />
          {lang === 'hi'
            ? 'निजी दस्तावेज़ • केवल अधिकृत स्टाफ के लिए'
            : 'Private document • Only authorised staff can access this.'}
        </span>
      </div>

      {!licence ? (
        <div className="rounded-xl border border-dashed border-[#CBD8D3] bg-[#F6F8F9] p-4 text-[13px] text-[#657572]">
          {lang === 'hi'
            ? 'पहले लाइसेंस विवरण सहेजें, फिर आप सीधे यहीं लाइसेंस दस्तावेज़ अपलोड कर सकते हैं।'
            : 'Save the licence details first, or upload a document right after saving.'}
        </div>
      ) : (
        <>
          {licence.hasDocument && meta && (
            <div className="rounded-xl border border-[#E2E9E6] bg-[#F6F8F9] p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#E5F6F1] text-[#007D69] flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#172B29] truncate" title={meta.originalName}>
                      {meta.originalName}
                    </p>
                    <p className="text-xs text-[#657572] mt-0.5">
                      {formatFileSize(meta.sizeBytes)} ·{' '}
                      {lang === 'hi' ? 'अपलोड दिनांक:' : 'Uploaded:'}{' '}
                      {formatAdminDate(meta.uploadedAt, lang)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewFileQuery(null);
                    setPreviewOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29] transition-colors"
                >
                  <Eye className="w-3.5 h-3.5 text-[#007D69]" />
                  {lang === 'hi' ? 'दस्तावेज़ देखें' : 'Preview'}
                </button>
                <a
                  href={docUrl(true)}
                  download
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29] transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#007D69]" />
                  {lang === 'hi' ? 'डाउनलोड' : 'Download'}
                </a>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#007D69]/30 bg-[#E5F6F1] hover:bg-[#D7F5E9] text-xs font-semibold text-[#007D69] transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${uploading ? 'animate-spin' : ''}`} />
                  {lang === 'hi' ? 'दस्तावेज़ बदलें' : 'Replace Document'}
                </button>
              </div>
            </div>
          )}

          {/* Upload / Dropzone Area */}
          {(!licence.hasDocument || uploading) && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                validateAndUpload(e.dataTransfer.files?.[0]);
              }}
              className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
                dragActive
                  ? 'border-[#007D69] bg-[#E5F6F1]/70'
                  : 'border-[#CBD8D3] bg-[#F6F8F9] hover:border-[#007D69]/60'
              }`}
            >
              <div className="mx-auto w-10 h-10 rounded-xl bg-[#E5F6F1] text-[#007D69] flex items-center justify-center mb-2.5">
                <UploadCloud className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-[#172B29]">
                {uploading
                  ? lang === 'hi'
                    ? 'दस्तावेज़ अपलोड हो रहा है...'
                    : 'Uploading document...'
                  : lang === 'hi'
                    ? 'लाइसेंस दस्तावेज़ अपलोड करें'
                    : 'Upload Licence Document'}
              </p>
              <p className="text-xs text-[#657572] mt-1">
                {lang === 'hi'
                  ? 'फ़ाइल यहाँ खींचकर छोड़ें या चुनें · PDF, JPG, JPEG, PNG, WebP (अधिकतम 8 MB)'
                  : 'Drag & drop or choose file · PDF, JPG, JPEG, PNG, WebP (max 8 MB)'}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#007D69] hover:bg-[#006653] text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  <FileText className="w-3.5 h-3.5" />
                  {lang === 'hi' ? 'फ़ाइल चुनें' : 'Choose File'}
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-[#172B29] text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5 text-[#007D69]" />
                  {lang === 'hi' ? 'कैमरे से फोटो लें' : 'Camera'}
                </button>
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
            onChange={(e) => {
              validateAndUpload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            className="hidden"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              validateAndUpload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          {localError && <p className="text-xs text-[#C43D42] font-medium">{localError}</p>}

          {/* Document Version History */}
          {licence.documentHistory && licence.documentHistory.length > 0 && (
            <div className="pt-1">
              <p className="text-xs font-semibold text-[#657572] flex items-center gap-1.5 mb-2">
                <History className="w-3.5 h-3.5" />
                {lang === 'hi'
                  ? `पिछले दस्तावेज़ संस्करण (${licence.documentHistory.length})`
                  : `Previous document versions (${licence.documentHistory.length})`}
              </p>
              <div className="space-y-1.5">
                {licence.documentHistory.map((h, idx) => (
                  <div
                    key={`${h.filename}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E9E6] bg-white px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#172B29] truncate">{h.originalName}</p>
                      <p className="text-[11px] text-[#657572]">
                        {formatFileSize(h.sizeBytes)} · {formatAdminDate(h.uploadedAt, lang)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewFileQuery(h.filename || null);
                          setPreviewOpen(true);
                        }}
                        className="px-2 py-1 rounded border border-[#E2E9E6] hover:bg-[#F5F7F8] font-medium text-[#007D69]"
                      >
                        {lang === 'hi' ? 'देखें' : 'View'}
                      </button>
                      <a
                        href={docUrl(true, h.filename)}
                        download
                        className="px-2 py-1 rounded border border-[#E2E9E6] hover:bg-[#F5F7F8] font-medium text-[#172B29]"
                      >
                        {lang === 'hi' ? 'डाउनलोड' : 'Download'}
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Document Preview Modal */}
      {previewOpen && licence && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-[#E2E9E6] w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#E2E9E6] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#172B29] truncate">
                  {licence.licenceNumber} — {meta?.originalName || 'Licence Document'}
                </p>
                <p className="text-xs text-[#657572]">
                  {lang === 'hi'
                    ? 'निजी दस्तावेज़ • केवल अधिकृत स्टाफ के लिए'
                    : 'Private document • Only authorised staff can access this.'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={docUrl(true, previewFileQuery)}
                  download
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#E2E9E6] text-xs font-semibold text-[#172B29] hover:bg-[#F5F7F8]"
                >
                  <Download className="w-3.5 h-3.5 text-[#007D69]" />
                  {lang === 'hi' ? 'डाउनलोड' : 'Download'}
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="w-9 h-9 rounded-lg border border-[#E2E9E6] flex items-center justify-center text-[#536563] hover:bg-[#F5F7F8]"
                  aria-label="Close preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-[#F6F8F9] overflow-auto flex items-center justify-center p-4">
              {isPdfPreview && !previewFileQuery ? (
                <iframe
                  src={docUrl(false, previewFileQuery)}
                  title="Licence Document Preview"
                  className="w-full h-full rounded-lg bg-white border border-[#E2E9E6]"
                />
              ) : (
                <iframe
                  src={docUrl(false, previewFileQuery)}
                  title="Licence Document Preview"
                  className="w-full h-full rounded-lg bg-white border border-[#E2E9E6]"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
