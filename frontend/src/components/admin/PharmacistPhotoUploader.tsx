'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import {
  Camera,
  Check,
  Crop,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
  ZoomIn,
} from 'lucide-react';

interface PharmacistPhotoUploaderProps {
  currentPhotoUrl: string | null;
  pharmacistName: string;
  lang: 'en' | 'hi';
  uploading: boolean;
  progress: number;
  uploadError: string | null;
  onUploadCroppedFile: (file: File) => Promise<void>;
  onRemovePhoto?: () => Promise<void>;
  onRetry?: () => void;
}

const ACCEPTED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

export function PharmacistPhotoUploader({
  currentPhotoUrl,
  pharmacistName,
  lang,
  uploading,
  progress,
  uploadError,
  onUploadCroppedFile,
  onRemovePhoto,
  onRetry,
}: PharmacistPhotoUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Interactive 4:5 cropper state
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [draggingImg, setDraggingImg] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const imgElementRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    return () => {
      if (cropSrc) URL.revokeObjectURL(cropSrc);
    };
  }, [cropSrc]);

  const handleFileSelected = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      setLocalError(null);
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      const okType = ACCEPTED_TYPES.includes(file.type) || ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
      if (!okType) {
        setLocalError(
          lang === 'hi'
            ? 'केवल JPG, JPEG, PNG या WebP फ़ोटो समर्थित हैं।'
            : 'Only JPG, JPEG, PNG, or WebP photos are supported.'
        );
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setLocalError(
          lang === 'hi' ? 'फ़ोटो का आकार 5 MB से कम होना चाहिए।' : 'Photo size must be under 5 MB.'
        );
        return;
      }
      if (cropSrc) URL.revokeObjectURL(cropSrc);
      const url = URL.createObjectURL(file);
      setCropSrc(url);
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
    },
    [cropSrc, lang]
  );

  const handleApplyCrop = async () => {
    const img = imgElementRef.current;
    if (!img || !cropSrc) return;

    const targetW = 640;
    const targetH = 800; // 4:5 portrait ratio
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);

    // Base cover scale
    const baseScale = Math.max(targetW / img.naturalWidth, targetH / img.naturalHeight);
    const effectiveScale = baseScale * zoom;
    const drawW = img.naturalWidth * effectiveScale;
    const drawH = img.naturalHeight * effectiveScale;

    // Frame preview is 240x300 (same 4:5 ratio, scale factor targetW / 240)
    const previewToCanvas = targetW / 240;
    const drawX = (targetW - drawW) / 2 + offsetX * previewToCanvas;
    const drawY = (targetH - drawH) / 2 + offsetY * previewToCanvas;

    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        const croppedFile = new File([blob], 'pharmacist-portrait.webp', { type: 'image/webp' });
        URL.revokeObjectURL(cropSrc);
        setCropSrc(null);
        await onUploadCroppedFile(croppedFile);
      },
      'image/webp',
      0.9
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row items-start gap-4">
        {/* 4:5 Portrait Preview */}
        <div className="w-[112px] h-[140px] rounded-[14px] border border-[#E2E9E6] bg-[#F6F8F9] overflow-hidden shrink-0 flex items-center justify-center relative">
          {currentPhotoUrl ? (
            <Image
              src={currentPhotoUrl}
              alt={pharmacistName || 'Pharmacist'}
              width={112}
              height={140}
              unoptimized
              className="w-full h-full object-cover object-top"
            />
          ) : (
            <div className="text-center px-2">
              <div className="w-10 h-10 mx-auto rounded-full bg-[#E5F6F1] text-[#007D69] flex items-center justify-center font-bold text-sm mb-1">
                {pharmacistName ? pharmacistName.slice(0, 2).toUpperCase() : 'PH'}
              </div>
              <span className="text-[11px] text-[#657572] block">4:5 Portrait</span>
            </div>
          )}
        </div>

        {/* Upload Dropzone & Actions */}
        <div className="flex-1 w-full space-y-2.5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleFileSelected(e.dataTransfer.files?.[0]);
            }}
            className={`rounded-xl border-2 border-dashed p-3.5 transition-colors ${
              dragActive
                ? 'border-[#007D69] bg-[#E5F6F1]/60'
                : 'border-[#CBD8D3] bg-[#F6F8F9] hover:border-[#007D69]/60'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#E5F6F1] text-[#007D69] flex items-center justify-center shrink-0">
                <UploadCloud className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#172B29]">
                  {lang === 'hi'
                    ? 'फ़ोटो यहाँ खींचकर छोड़ें या अपलोड करें'
                    : 'Drag & drop portrait or choose from device'}
                </p>
                <p className="text-[11px] text-[#657572]">
                  JPG, JPEG, PNG, WebP · {lang === 'hi' ? 'अधिकतम 5 MB · 4:5 क्रॉप' : 'Max 5 MB · 4:5 portrait crop'}
                </p>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#007D69] hover:bg-[#006653] text-white text-xs font-semibold disabled:opacity-50"
              >
                <Crop className="w-3.5 h-3.5" />
                <span>
                  {currentPhotoUrl
                    ? lang === 'hi'
                      ? 'फ़ोटो बदलें'
                      : 'Replace Photo'
                    : lang === 'hi'
                      ? 'फ़ोटो चुनें'
                      : 'Upload Photo'}
                </span>
              </button>

              <button
                type="button"
                disabled={uploading}
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-[#172B29] text-xs font-semibold disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5 text-[#007D69]" />
                <span>{lang === 'hi' ? 'कैमरा' : 'Camera'}</span>
              </button>

              {currentPhotoUrl && onRemovePhoto && !confirmRemove && (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setConfirmRemove(true)}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{lang === 'hi' ? 'हटाएँ' : 'Remove'}</span>
                </button>
              )}

              {confirmRemove && onRemovePhoto && (
                <div className="flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                  <span className="text-[11px] font-medium text-red-800">
                    {lang === 'hi' ? 'फ़ोटो हटाएँ?' : 'Remove photo?'}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      setConfirmRemove(false);
                      await onRemovePhoto();
                    }}
                    className="px-2 py-0.5 rounded bg-red-600 text-white text-[11px] font-semibold"
                  >
                    {lang === 'hi' ? 'हाँ' : 'Yes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(false)}
                    className="px-2 py-0.5 rounded bg-white border border-red-200 text-red-700 text-[11px]"
                  >
                    {lang === 'hi' ? 'नहीं' : 'No'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {uploading && (
            <div className="space-y-1">
              <div className="h-1.5 w-full rounded-full bg-[#E2E9E6] overflow-hidden">
                <div
                  className="h-full bg-[#007D69] transition-all duration-200"
                  style={{ width: `${Math.max(15, progress)}%` }}
                />
              </div>
              <p className="text-[11px] text-[#007D69] font-medium">
                {lang === 'hi' ? 'फ़ोटो अपलोड और ऑप्टिमाइज़ हो रही है...' : 'Uploading & optimizing portrait...'}
              </p>
            </div>
          )}

          {(localError || uploadError) && (
            <div className="flex items-center justify-between gap-2 text-xs text-[#C43D42] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <span>{localError || uploadError}</span>
              {uploadError && onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1 font-semibold underline shrink-0"
                >
                  <RefreshCw className="w-3 h-3" />
                  {lang === 'hi' ? 'पुनः प्रयास करें' : 'Retry'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={(e) => {
          handleFileSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        className="hidden"
        accept="image/*"
        capture="user"
        onChange={(e) => {
          handleFileSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Interactive 4:5 Crop & Reposition Modal */}
      {cropSrc && (
        <div
          className="fixed inset-0 z-[70] bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-[#E2E9E6] w-full max-w-sm shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E9E6] flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#172B29]">
                {lang === 'hi' ? '4:5 पोर्ट्रेट क्रॉप करें' : 'Crop Portrait (4:5)'}
              </h4>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(cropSrc);
                  setCropSrc(null);
                }}
                className="w-8 h-8 rounded-lg border border-[#E2E9E6] flex items-center justify-center text-[#536563]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 flex flex-col items-center">
              <p className="text-xs text-[#657572] text-center">
                {lang === 'hi'
                  ? 'फ़ोटो को खींचकर समायोजित करें और ज़ूम स्लाइडर का उपयोग करें।'
                  : 'Drag image to reposition and use the zoom slider below.'}
              </p>

              {/* 240x300 = exact 4:5 viewport */}
              <div
                className="w-[240px] h-[300px] rounded-[14px] border-2 border-[#007D69] bg-[#F6F8F9] overflow-hidden relative cursor-move select-none touch-none flex items-center justify-center"
                onMouseDown={(e) => {
                  setDraggingImg(true);
                  dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
                }}
                onMouseMove={(e) => {
                  if (!draggingImg || !dragStartRef.current) return;
                  setOffsetX(dragStartRef.current.ox + (e.clientX - dragStartRef.current.x));
                  setOffsetY(dragStartRef.current.oy + (e.clientY - dragStartRef.current.y));
                }}
                onMouseUp={() => setDraggingImg(false)}
                onMouseLeave={() => setDraggingImg(false)}
              >
                <Image
                  ref={imgElementRef}
                  src={cropSrc}
                  alt="Crop preview"
                  width={280}
                  height={280}
                  unoptimized
                  draggable={false}
                  style={{
                    transform: `translate(${offsetX}px, ${offsetY}px) scale(${zoom})`,
                    transformOrigin: 'center center',
                  }}
                  className="max-w-none max-h-none min-w-full min-h-full object-cover pointer-events-none"
                />
              </div>

              <div className="w-full flex items-center gap-3 px-2">
                <ZoomIn className="w-4 h-4 text-[#007D69] shrink-0" />
                <input
                  type="range"
                  min="1"
                  max="2.5"
                  step="0.05"
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="w-full accent-[#007D69]"
                  aria-label="Zoom"
                />
                <span className="text-xs font-mono text-[#536563] w-10 text-right">
                  {zoom.toFixed(1)}x
                </span>
              </div>
            </div>

            <div className="px-4 py-3 border-t border-[#E2E9E6] bg-[#F6F8F9] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(cropSrc);
                  setCropSrc(null);
                }}
                className="h-9 px-3.5 rounded-lg border border-[#E2E9E6] bg-white text-xs font-semibold text-[#536563]"
              >
                {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleApplyCrop}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#007D69] hover:bg-[#006653] text-white text-xs font-semibold"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{lang === 'hi' ? 'क्रॉप सहेजें और अपलोड करें' : 'Save & Upload'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
