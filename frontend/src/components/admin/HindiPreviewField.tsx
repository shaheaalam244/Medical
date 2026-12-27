'use client';

import React, { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { ChevronDown, RefreshCw, RotateCcw, Pencil } from 'lucide-react';

interface TranslationFieldMeta {
  status?: 'ready' | 'review_needed' | 'unavailable' | 'translating';
  manualOverride?: boolean;
  provider?: string;
}

interface HindiPreviewFieldProps {
  englishValue: string;
  hindiValue: string;
  onChangeHindi: (val: string) => void;
  mode?: 'translate' | 'transliterate' | 'hours';
  meta?: TranslationFieldMeta;
  multiline?: boolean;
}

export function HindiPreviewField({
  englishValue,
  hindiValue,
  onChangeHindi,
  mode = 'translate',
  meta,
  multiline = false,
}: HindiPreviewFieldProps) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [localStatus, setLocalStatus] = useState<string | null>(null);

  const effectiveStatus = loading
    ? 'translating'
    : localStatus || meta?.status || (hindiValue?.trim() ? 'ready' : '');

  const statusBadge =
    effectiveStatus === 'translating'
      ? { label: 'Translating...', cls: 'bg-sky-50 text-sky-800 border-sky-200' }
      : effectiveStatus === 'review_needed'
        ? { label: 'Review needed', cls: 'bg-amber-50 text-amber-800 border-amber-200' }
        : effectiveStatus === 'unavailable'
          ? { label: 'Translation unavailable', cls: 'bg-gray-100 text-gray-600 border-gray-200' }
          : hindiValue?.trim()
            ? { label: 'Hindi ready', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' }
            : null;

  const regenerate = async () => {
    if (!englishValue.trim()) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ hindi: string; status: string }>('/admin/translations/preview', {
        method: 'POST',
        body: JSON.stringify({ text: englishValue, mode }),
      });
      if (res.data?.hindi) {
        onChangeHindi(res.data.hindi);
        setLocalStatus('ready');
      } else {
        setLocalStatus(res.data?.status || 'unavailable');
      }
      setEditing(false);
    } catch {
      setLocalStatus('unavailable');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-1.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#007D69] hover:text-[#006653]"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
          />
          <span>Hindi Preview</span>
        </button>
        {statusBadge && (
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${statusBadge.cls}`}
          >
            {statusBadge.label}
          </span>
        )}
      </div>

      {open && (
        <div className="mt-2 p-3 rounded-xl bg-[#F5FAF8] border border-[#E3E9E7] space-y-2.5">
          {editing ? (
            multiline ? (
              <textarea
                rows={2}
                value={hindiValue}
                onChange={(e) => onChangeHindi(e.target.value)}
                placeholder="Hindi translation (optional)"
                className="w-full p-2.5 rounded-lg border border-[#D4E0DC] bg-white text-sm"
              />
            ) : (
              <input
                type="text"
                value={hindiValue}
                onChange={(e) => onChangeHindi(e.target.value)}
                placeholder="Hindi translation (optional)"
                className="w-full h-10 px-3 rounded-lg border border-[#D4E0DC] bg-white text-sm"
              />
            )
          ) : (
            <p className="text-sm text-[#172B29] min-h-[20px]">
              {hindiValue?.trim() ? (
                hindiValue
              ) : (
                <span className="text-xs text-[#536563]">
                  Auto-generated automatically when saved.
                </span>
              )}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#D4E0DC] bg-white text-xs font-medium text-[#172B29] hover:bg-gray-50"
            >
              <Pencil className="w-3 h-3" />
              <span>{editing ? 'Done' : 'Edit Hindi'}</span>
            </button>
            <button
              type="button"
              disabled={loading || !englishValue.trim()}
              onClick={regenerate}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#D4E0DC] bg-white text-xs font-medium text-[#007D69] hover:bg-gray-50 disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              <span>Regenerate Translation</span>
            </button>
            {meta?.manualOverride && (
              <button
                type="button"
                disabled={loading || !englishValue.trim()}
                onClick={regenerate}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#D4E0DC] bg-white text-xs font-medium text-[#536563] hover:bg-gray-50 disabled:opacity-50"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset to Automatic</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
