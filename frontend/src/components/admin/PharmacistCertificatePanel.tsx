'use client';

import React, { useRef, useState } from 'react';
import { Download, Eye, FileText, Lock, RefreshCw, UploadCloud, X } from 'lucide-react';
import { AdminPharmacistItem } from '@/types/api';
import { formatAdminDate, formatFileSize } from './licenceConstants';

interface PharmacistCertificatePanelProps {
  pharmacist: AdminPharmacistItem | null;
  lang: 'en' | 'hi';
  uploading: boolean;
  onUploadFile: (file: File) => Promise<void>;
}

const ACCEPTED_MIME = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

export function PharmacistCertificatePanel({
  pharmacist,
  lang,
  uploading,
  onUploadFile,
}: PharmacistCertificatePanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setLocalError(null);
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const okType =
      ACCEPTED_MIME.includes(file.type) || ['pdf', 'jpg', 'jpeg', 'png', 'webp'].includes(ext);
    if (!okType) {
      setLocalError(
        lang === 'hi'
          ? 'केवल PDF, JPG, PNG या WebP फ़ाइलें समर्थित हैं।'
          : 'Only PDF, JPG, PNG, or WebP files are supported.'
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

  const certUrl = (download = false) =>
    pharmacist
      ? `/api/v1/admin/pharmacists/${pharmacist.id}/certificate${download ? '?download=1' : ''}`
      : '#';

  const meta = pharmacist?.privateDocumentMeta;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[14px] font-medium text-[#172B29]">
          {lang === 'hi' ? 'पंजीकरण प्रमाणपत्र' : 'Registration Certificate'}
        </span>
        <span className="inline-flex items-center gap-1 text-[12px] text-[#657572]">
          <Lock className="w-3.5 h-3.5 text-[#007D69]" />
          {lang === 'hi'
            ? 'निजी दस्तावेज़ • केवल अधिकृत स्टाफ'
            : 'Private document • Authorised staff only'}
        </span>
      </div>

      {!pharmacist ? (
        <div className="rounded-xl border border-dashed border-[#CBD8D3] bg-[#F6F8F9] p-3.5 text-xs text-[#657572]">
          {lang === 'hi'
            ? 'पहले फार्मासिस्ट प्रोफ़ाइल सहेजें, फिर आप यहाँ पंजीकरण प्रमाणपत्र अपलोड कर सकते हैं।'
            : 'Save the pharmacist profile first to upload their private registration certificate.'}
        </div>
      ) : (
        <>
          {pharmacist.hasCertificate && meta ? (
            <div className="rounded-xl border border-[#E2E9E6] bg-[#F6F8F9] p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#E5F6F1] text-[#007D69] flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#172B29] truncate">
                    {meta.originalName}
                  </p>
                  <p className="text-xs text-[#657572]">
                    {formatFileSize(meta.sizeBytes)} · {formatAdminDate(meta.uploadedAt, lang)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29]"
                >
                  <Eye className="w-3.5 h-3.5 text-[#007D69]" />
                  {lang === 'hi' ? 'प्रमाणपत्र देखें' : 'Preview Certificate'}
                </button>
                <a
                  href={certUrl(true)}
                  download
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29]"
                >
                  <Download className="w-3.5 h-3.5 text-[#007D69]" />
                  {lang === 'hi' ? 'डाउनलोड' : 'Download'}
                </a>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#007D69]/30 bg-[#E5F6F1] hover:bg-[#D7F5E9] text-xs font-semibold text-[#007D69] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${uploading ? 'animate-spin' : ''}`} />
                  {lang === 'hi' ? 'बदलें' : 'Replace Certificate'}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="w-full rounded-xl border-2 border-dashed border-[#CBD8D3] bg-[#F6F8F9] hover:border-[#007D69]/60 p-4 text-center space-y-1.5 transition-colors"
            >
              <div className="mx-auto w-9 h-9 rounded-lg bg-[#E5F6F1] text-[#007D69] flex items-center justify-center">
                <UploadCloud className="w-4 h-4" />
              </div>
              <p className="text-xs font-semibold text-[#172B29]">
                {uploading
                  ? lang === 'hi'
                    ? 'अपलोड हो रहा है...'
                    : 'Uploading certificate...'
                  : lang === 'hi'
                    ? 'पंजीकरण प्रमाणपत्र अपलोड करें'
                    : 'Upload Certificate'}
              </p>
              <p className="text-[11px] text-[#657572]">PDF, JPG, PNG, WebP</p>
            </button>
          )}

          <input
            ref={inputRef}
            type="file"
            className="hidden"
            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
            onChange={(e) => {
              handleFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          {localError && <p className="text-xs text-[#C43D42]">{localError}</p>}
        </>
      )}

      {previewOpen && pharmacist && (
        <div
          className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-[#E2E9E6] w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-[#E2E9E6] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#172B29] truncate">
                  {pharmacist.name} — {meta?.originalName || 'Registration Certificate'}
                </p>
                <p className="text-xs text-[#657572]">
                  {lang === 'hi'
                    ? 'निजी दस्तावेज़ • केवल अधिकृत स्टाफ के लिए'
                    : 'Private document • Only authorised staff can access this.'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={certUrl(true)}
                  download
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#E2E9E6] text-xs font-semibold text-[#172B29]"
                >
                  <Download className="w-3.5 h-3.5 text-[#007D69]" />
                  {lang === 'hi' ? 'डाउनलोड' : 'Download'}
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="w-9 h-9 rounded-lg border border-[#E2E9E6] flex items-center justify-center text-[#536563]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-[#F6F8F9] p-4">
              <iframe
                src={certUrl(false)}
                title="Registration Certificate Preview"
                className="w-full h-full rounded-lg bg-white border border-[#E2E9E6]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
