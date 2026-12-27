'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { AdminLicenceItem } from '@/types/api';
import { FormField, SelectInput, TextAreaInput } from './AdminUI';
import { ARCHIVE_REASON_OPTIONS } from './licenceConstants';

interface MoveToPreviousModalProps {
  licence: AdminLicenceItem | null;
  lang: 'en' | 'hi';
  submitting: boolean;
  lastLicenceWarning: string | null;
  onClose: () => void;
  onConfirm: (payload: {
    reason: string;
    notes: string;
    confirmLastLicence: boolean;
  }) => Promise<void>;
}

export function MoveToPreviousModal({
  licence,
  lang,
  submitting,
  lastLicenceWarning,
  onClose,
  onConfirm,
}: MoveToPreviousModalProps) {
  const [reason, setReason] = useState<string>(ARCHIVE_REASON_OPTIONS[0].value);
  const [notes, setNotes] = useState('');
  const [confirmLastLicence, setConfirmLastLicence] = useState(false);

  useEffect(() => {
    if (licence) {
      queueMicrotask(() => {
        setReason(ARCHIVE_REASON_OPTIONS[0].value);
        setNotes('');
        setConfirmLastLicence(false);
      });
    }
  }, [licence]);

  if (!licence) return null;

  const needsLastCheck = Boolean(lastLicenceWarning) && !confirmLastLicence;

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white rounded-2xl border border-[#E2E9E6] w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E9E6] flex items-center justify-between gap-3">
          <h3 className="text-[17px] font-bold text-[#172B29]">
            {lang === 'hi'
              ? 'क्या इस लाइसेंस को पिछले रिकॉर्ड में ले जाएँ?'
              : 'Move this licence to previous records?'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="w-8 h-8 rounded-lg border border-[#E2E9E6] flex items-center justify-center text-[#536563] hover:bg-[#F5F7F8]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-[#536563] leading-relaxed">
            {lang === 'hi'
              ? 'यह लाइसेंस वर्तमान लाइसेंस सूची और सार्वजनिक सक्रिय लाइसेंस प्रदर्शन से हटा दिया जाएगा। इसके विवरण और दस्तावेज़ पिछले रिकॉर्ड में उपलब्ध रहेंगे।'
              : 'This licence will be removed from the current licence list and public active licence display. Its details and documents will remain available in previous records.'}
          </p>

          <div className="rounded-xl bg-[#F6F8F9] border border-[#E2E9E6] px-3.5 py-2.5 text-sm">
            <p className="font-bold text-[#172B29]">{licence.licenceNumber}</p>
            <p className="text-xs text-[#657572]">{licence.licenceType}</p>
          </div>

          <FormField label={lang === 'hi' ? 'कारण चुनें' : 'Reason'} required>
            <SelectInput value={reason} onChange={(e) => setReason(e.target.value)}>
              {ARCHIVE_REASON_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {lang === 'hi' ? opt.hi : opt.en}
                </option>
              ))}
            </SelectInput>
          </FormField>

          <FormField label={lang === 'hi' ? 'टिप्पणी (वैकल्पिक)' : 'Notes (optional)'}>
            <TextAreaInput
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                lang === 'hi' ? 'कोई अतिरिक्त जानकारी...' : 'Optional context for audit log...'
              }
            />
          </FormField>

          {lastLicenceWarning && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2 text-amber-900">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <p className="text-xs font-medium leading-relaxed">{lastLicenceWarning}</p>
              </div>
              <label className="flex items-start gap-2 text-xs text-amber-950 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmLastLicence}
                  onChange={(e) => setConfirmLastLicence(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400 text-[#007D69] focus:ring-[#007D69]"
                />
                <span>
                  {lang === 'hi'
                    ? 'मैं समझता हूँ कि इससे सार्वजनिक वेबसाइट पर कोई सक्रिय लाइसेंस नहीं दिखेगा।'
                    : 'I understand this will remove the last active licence from the public Store Info page.'}
                </span>
              </label>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#E2E9E6] bg-[#F6F8F9] flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="h-[42px] px-4 rounded-xl border border-[#E2E9E6] bg-white text-sm font-semibold text-[#536563] hover:bg-[#F5F7F8] transition-colors"
          >
            {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={submitting || needsLastCheck}
            onClick={() => onConfirm({ reason, notes, confirmLastLicence })}
            className="h-[42px] px-4 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold transition-colors disabled:opacity-50"
          >
            {submitting
              ? lang === 'hi'
                ? 'स्थानांतरित हो रहा है...'
                : 'Moving...'
              : lang === 'hi'
                ? 'पिछले रिकॉर्ड में भेजें'
                : 'Move to Previous'}
          </button>
        </div>
      </div>
    </div>
  );
}
