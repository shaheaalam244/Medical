'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { AdminPharmacistItem } from '@/types/api';
import { FormField, TextAreaInput, TextInput } from './AdminUI';

interface MarkFormerModalProps {
  pharmacist: AdminPharmacistItem | null;
  lang: 'en' | 'hi';
  submitting: boolean;
  lastPharmacistWarning: string | null;
  onClose: () => void;
  onConfirm: (payload: {
    lastWorkingDate: string;
    reason: string;
    confirmLastPharmacist: boolean;
  }) => Promise<void>;
}

export function MarkFormerModal({
  pharmacist,
  lang,
  submitting,
  lastPharmacistWarning,
  onClose,
  onConfirm,
}: MarkFormerModalProps) {
  const [lastWorkingDate, setLastWorkingDate] = useState('');
  const [reason, setReason] = useState('');
  const [confirmLastPharmacist, setConfirmLastPharmacist] = useState(false);

  useEffect(() => {
    if (pharmacist) {
      queueMicrotask(() => {
        setLastWorkingDate(new Date().toISOString().slice(0, 10));
        setReason('');
        setConfirmLastPharmacist(false);
      });
    }
  }, [pharmacist]);

  if (!pharmacist) return null;

  const needsLastCheck = Boolean(lastPharmacistWarning) && !confirmLastPharmacist;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-2xl border border-[#E2E9E6] w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E9E6] flex items-center justify-between gap-3">
          <h3 className="text-[17px] font-bold text-[#172B29]">
            {lang === 'hi'
              ? 'क्या यह फार्मासिस्ट स्टोर छोड़ चुके हैं?'
              : 'Has this pharmacist left the store?'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="w-8 h-8 rounded-lg border border-[#E2E9E6] flex items-center justify-center text-[#536563]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-[#536563] leading-relaxed">
            {lang === 'hi'
              ? 'इस फार्मासिस्ट को वर्तमान स्टाफ सूची और सार्वजनिक वेबसाइट से हटा दिया जाएगा। उनके पिछले रिकॉर्ड उपलब्ध रहेंगे।'
              : 'This pharmacist will be removed from the current staff list and public website. Their previous records will remain available.'}
          </p>

          <div className="rounded-xl bg-[#F6F8F9] border border-[#E2E9E6] px-3.5 py-2.5 text-sm">
            <p className="font-bold text-[#172B29]">{pharmacist.name}</p>
            <p className="text-xs text-[#657572]">
              {pharmacist.qualification} · {pharmacist.registrationNumber}
            </p>
          </div>

          <FormField label={lang === 'hi' ? 'अंतिम कार्य दिवस' : 'Last working date'}>
            <TextInput
              type="date"
              value={lastWorkingDate}
              onChange={(e) => setLastWorkingDate(e.target.value)}
            />
          </FormField>

          <FormField label={lang === 'hi' ? 'कारण (वैकल्पिक)' : 'Reason (optional)'}>
            <TextAreaInput
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                lang === 'hi' ? 'वैकल्पिक टिप्पणी...' : 'Optional reason for leaving...'
              }
            />
          </FormField>

          {lastPharmacistWarning && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2 text-amber-900">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <p className="text-xs font-medium leading-relaxed">{lastPharmacistWarning}</p>
              </div>
              <label className="flex items-start gap-2 text-xs text-amber-950 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmLastPharmacist}
                  onChange={(e) => setConfirmLastPharmacist(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400 text-[#007D69] focus:ring-[#007D69]"
                />
                <span>
                  {lang === 'hi'
                    ? 'मैं समझता हूँ कि इससे सार्वजनिक वेबसाइट पर कोई वर्तमान फार्मासिस्ट नहीं दिखेगा।'
                    : 'I understand this will remove the last current pharmacist from the public website.'}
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
            className="h-[42px] px-4 rounded-xl border border-[#E2E9E6] bg-white text-sm font-semibold text-[#536563]"
          >
            {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={submitting || needsLastCheck}
            onClick={() =>
              onConfirm({ lastWorkingDate, reason, confirmLastPharmacist })
            }
            className="h-[42px] px-4 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold disabled:opacity-50"
          >
            {submitting
              ? lang === 'hi'
                ? 'सहेजा जा रहा है...'
                : 'Confirming...'
              : lang === 'hi'
                ? 'पुष्टि करें'
                : 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
