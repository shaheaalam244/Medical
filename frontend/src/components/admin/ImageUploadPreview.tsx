'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { CheckCircle2, Eye, Loader2, Trash2, UploadCloud, X, ZoomIn, ZoomOut } from 'lucide-react';

interface ImageUploadPreviewProps {
  title: string;
  imageUrl: string | null | undefined;
  uploading?: boolean;
  aspect?: 'square' | 'video';
  fit?: 'contain' | 'cover';
  onSelectFile: (file: File) => void;
  onRemove?: () => void;
}

export function ImageUploadPreview({
  title,
  imageUrl,
  uploading = false,
  aspect = 'video',
  fit = 'cover',
  onSelectFile,
  onRemove,
}: ImageUploadPreviewProps) {
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    return () => {
      if (localPreview) URL.revokeObjectURL(localPreview);
    };
  }, [localPreview]);

  useEffect(() => {
    if (!uploading && imageUrl && localPreview) {
      URL.revokeObjectURL(localPreview);
      queueMicrotask(() => setLocalPreview(null));
    }
  }, [uploading, imageUrl, localPreview]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  const activeSrc = localPreview || imageUrl || '';
  const isSaved = Boolean(imageUrl) && !localPreview && !uploading;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (localPreview) URL.revokeObjectURL(localPreview);
    setLocalPreview(URL.createObjectURL(file));
    onSelectFile(file);
  };

  return (
    <div className="bg-white border border-[#E3E9E7] rounded-[16px] p-5 flex flex-col justify-between h-full">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-[#172E2B]">{title}</h3>
          {uploading ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 text-[11px] font-semibold">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Uploading...</span>
            </span>
          ) : isSaved ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E5F6F1] text-[#007D69] text-[11px] font-semibold">
              <CheckCircle2 className="w-3 h-3" />
              <span>Saved</span>
            </span>
          ) : null}
        </div>

        <div
          onClick={() => activeSrc && setLightboxOpen(true)}
          className={`w-full aspect-video rounded-xl border border-dashed border-[#DCE6E1] bg-[#F6F8F9] flex items-center justify-center overflow-hidden ${
            activeSrc ? 'cursor-pointer group relative' : 'p-4'
          }`}
        >
          {activeSrc ? (
            <>
              <Image
                src={activeSrc}
                alt={title}
                width={320}
                height={200}
                unoptimized
                className={`w-full h-full ${
                  aspect === 'square' || fit === 'contain' ? 'object-contain p-3' : 'object-cover'
                }`}
              />
              {uploading && (
                <div className="absolute inset-0 bg-white/70 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 text-[#007D69] animate-spin" />
                </div>
              )}
            </>
          ) : (
            <div className="text-center text-xs text-[#657572]">
              <UploadCloud className="w-6 h-6 mx-auto mb-1.5 text-[#007D69]" />
              <span>No photo uploaded</span>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 pt-4">
        {activeSrc && (
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setLightboxOpen(true);
            }}
            className="h-[40px] px-3 rounded-xl border border-[#E3E9E7] bg-white hover:bg-[#F6F8F9] text-xs font-semibold text-[#172E2B] inline-flex items-center gap-1.5"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>View</span>
          </button>
        )}
        <label className="flex-1 h-[40px] px-3 rounded-xl border border-[#E3E9E7] bg-white hover:bg-[#F6F8F9] text-xs font-semibold text-[#172E2B] flex items-center justify-center gap-1.5 cursor-pointer">
          <span>{uploading ? 'Uploading...' : activeSrc ? 'Replace' : 'Upload Image'}</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            disabled={uploading}
            onChange={handleFileChange}
          />
        </label>
        {activeSrc && onRemove && (
          <button
            type="button"
            disabled={uploading}
            onClick={onRemove}
            aria-label={`Remove ${title}`}
            className="h-[40px] px-3 rounded-xl border border-rose-200 text-xs font-semibold text-[#C43D42] hover:bg-rose-50 inline-flex items-center gap-1 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Remove</span>
          </button>
        )}
      </div>

      {lightboxOpen && activeSrc && (
        <div
          className="fixed inset-0 z-[1000] bg-black/80 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="w-full max-w-4xl bg-white rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E3E9E7]">
              <h4 className="text-sm font-bold text-[#172E2B]">{title}</h4>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="h-8 w-8 rounded-lg border border-[#E3E9E7] flex items-center justify-center text-[#172E2B] hover:bg-gray-50"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-xs font-semibold text-[#536563] w-12 text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="h-8 w-8 rounded-lg border border-[#E3E9E7] flex items-center justify-center text-[#172E2B] hover:bg-gray-50"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  className="h-8 w-8 rounded-lg border border-[#E3E9E7] flex items-center justify-center text-[#172E2B] hover:bg-gray-50"
                  aria-label="Close preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-[#F6F8F9] max-h-[75vh] overflow-auto flex items-center justify-center p-6">
              <Image
                src={activeSrc}
                alt={title}
                width={640}
                height={480}
                unoptimized
                style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                className="max-w-full max-h-[68vh] object-contain transition-transform duration-150"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
