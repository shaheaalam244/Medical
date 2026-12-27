'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Check, Search, ShieldCheck, X } from 'lucide-react';
import { AdminLicenceItem, LicenceRegulatoryStatus } from '@/types/api';
import { FormField, SelectInput, TextAreaInput, TextInput } from './AdminUI';
import { LicenceDocumentPanel } from './LicenceDocumentPanel';
import {
  LICENCE_TYPE_OPTIONS,
  STATUS_META,
  formatAdminDate,
  getRetentionFeeReminder,
} from './licenceConstants';

export interface LicenceFormPayload {
  licenceType: string;
  licenceNumber: string;
  issuedTo: string;
  issuingAuthority: string;
  validFrom: string;
  validUntil: string;
  retentionFeeDue: string;
  regulatoryStatus: LicenceRegulatoryStatus;
  internalNotes: string;
}

interface DrugLicenceDrawerProps {
  open: boolean;
  mode: 'add' | 'edit' | 'view';
  licence: AdminLicenceItem | null;
  defaultHolderName: string;
  existingCurrentNumbers: { id: string; licenceNumber: string }[];
  lang: 'en' | 'hi';
  saving: boolean;
  uploadingDoc: boolean;
  serverError: string | null;
  onClose: () => void;
  onSwitchToEdit: () => void;
  onSubmit: (payload: LicenceFormPayload) => Promise<void>;
  onUploadDocument: (licenceId: string, file: File) => Promise<void>;
}

function toDateInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function DrugLicenceDrawer({
  open,
  mode,
  licence,
  defaultHolderName,
  existingCurrentNumbers,
  lang,
  saving,
  uploadingDoc,
  serverError,
  onClose,
  onSwitchToEdit,
  onSubmit,
  onUploadDocument,
}: DrugLicenceDrawerProps) {
  const [form, setForm] = useState<LicenceFormPayload>({
    licenceType: '',
    licenceNumber: '',
    issuedTo: '',
    issuingAuthority: '',
    validFrom: '',
    validUntil: '',
    retentionFeeDue: '',
    regulatoryStatus: 'active',
    internalNotes: '',
  });
  const [initialJson, setInitialJson] = useState('');
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const [typeQuery, setTypeQuery] = useState('');
  const [customTypeMode, setCustomTypeMode] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setErrors({});
    setTypeDropdownOpen(false);
    setTypeQuery('');

    if (licence && (mode === 'edit' || mode === 'view')) {
      const next: LicenceFormPayload = {
        licenceType: licence.licenceType || '',
        licenceNumber: licence.licenceNumber || '',
        issuedTo: licence.issuedTo || '',
        issuingAuthority: licence.issuingAuthority || '',
        validFrom: toDateInput(licence.validFrom),
        validUntil: toDateInput(licence.validUntil),
        retentionFeeDue: toDateInput(licence.retentionFeeDue),
        regulatoryStatus: licence.regulatoryStatus || 'active',
        internalNotes: licence.internalNotes || '',
      };
      const isKnown = LICENCE_TYPE_OPTIONS.some((opt) => opt.value === next.licenceType);
      setCustomTypeMode(Boolean(next.licenceType && !isKnown));
      setForm(next);
      setInitialJson(JSON.stringify(next));
    } else {
      const next: LicenceFormPayload = {
        licenceType: '',
        licenceNumber: '',
        issuedTo: defaultHolderName || '',
        issuingAuthority: '',
        validFrom: '',
        validUntil: '',
        retentionFeeDue: '',
        regulatoryStatus: 'active',
        internalNotes: '',
      };
      setCustomTypeMode(false);
      setForm(next);
      setInitialJson(JSON.stringify(next));
    }
    });
  }, [open, mode, licence, defaultHolderName]);

  const isDirty = mode !== 'view' && JSON.stringify(form) !== initialJson;

  const filteredTypeOptions = useMemo(() => {
    const q = typeQuery.trim().toLowerCase();
    if (!q) return LICENCE_TYPE_OPTIONS;
    return LICENCE_TYPE_OPTIONS.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.descriptionEn.toLowerCase().includes(q) ||
        opt.descriptionHi.toLowerCase().includes(q)
    );
  }, [typeQuery]);

  const selectedTypeMeta = useMemo(
    () => LICENCE_TYPE_OPTIONS.find((opt) => opt.value === form.licenceType) || null,
    [form.licenceType]
  );

  const handleCloseAttempt = () => {
    if (saving || uploadingDoc) return;
    if (isDirty) {
      const confirmed = window.confirm(
        lang === 'hi'
          ? 'आपके पास सहेजे न गए बदलाव हैं। क्या आप बिना सहेजे बंद करना चाहते हैं?'
          : 'You have unsaved changes. Discard changes and close?'
      );
      if (!confirmed) return;
    }
    onClose();
  };

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};
    if (!form.licenceType.trim() || form.licenceType.trim().length < 2) {
      nextErrors.licenceType =
        lang === 'hi' ? 'लाइसेंस प्रकार चुनें या दर्ज करें।' : 'Please select or enter a licence type.';
    }
    const trimmedNum = form.licenceNumber.trim();
    if (!trimmedNum || trimmedNum.length < 2) {
      nextErrors.licenceNumber =
        lang === 'hi' ? 'लाइसेंस नंबर आवश्यक है।' : 'Licence number is required.';
    } else {
      const duplicate = existingCurrentNumbers.find(
        (item) =>
          item.licenceNumber.trim().toLowerCase() === trimmedNum.toLowerCase() &&
          item.id !== licence?.id
      );
      if (duplicate) {
        nextErrors.licenceNumber =
          lang === 'hi'
            ? 'इस नंबर का एक वर्तमान लाइसेंस पहले से मौजूद है।'
            : 'A current licence with this number already exists.';
      }
    }

    if (!form.issuedTo.trim() || form.issuedTo.trim().length < 2) {
      nextErrors.issuedTo =
        lang === 'hi' ? 'लाइसेंस धारक का नाम आवश्यक है।' : 'Licence holder name is required.';
    }

    if (form.validFrom && form.validUntil && form.validUntil < form.validFrom) {
      nextErrors.validUntil =
        lang === 'hi'
          ? 'वैधता समाप्त होने की तिथि जारी करने की तिथि से पहले नहीं हो सकती।'
          : 'Valid Until date cannot be earlier than Issue Date.';
    }
    if (form.validFrom && form.retentionFeeDue && form.retentionFeeDue < form.validFrom) {
      nextErrors.retentionFeeDue =
        lang === 'hi'
          ? 'रिटेंशन शुल्क देय तिथि जारी करने की तिथि से पहले नहीं हो सकती।'
          : 'Next Retention Fee Due date cannot be earlier than Issue Date.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !validate()) return;
    await onSubmit(form);
  };

  if (!open) return null;

  const title =
    mode === 'add'
      ? lang === 'hi'
        ? 'नया लाइसेंस जोड़ें'
        : 'Add Drug Licence'
      : mode === 'edit'
        ? lang === 'hi'
          ? 'लाइसेंस विवरण संपादित करें'
          : 'Edit Licence Details'
        : lang === 'hi'
          ? 'लाइसेंस विवरण'
          : 'Licence Details';

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 transition-opacity"
        onClick={handleCloseAttempt}
        aria-hidden="true"
      />

      {/* Drawer Panel: 520px-600px on desktop, full screen on mobile */}
      <div className="relative z-10 w-full sm:w-[560px] max-w-full h-full bg-white border-l border-[#E2E9E6] shadow-2xl flex flex-col">
        {/* Sticky Header */}
        <div className="px-6 py-4 border-b border-[#E2E9E6] flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E5F6F1] text-[#007D69] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[18px] font-bold text-[#172B29] truncate">{title}</h2>
              {licence && (
                <p className="text-xs text-[#657572] truncate">{licence.licenceNumber}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseAttempt}
            className="w-9 h-9 rounded-lg border border-[#E2E9E6] flex items-center justify-center text-[#536563] hover:bg-[#F5F7F8] transition-colors"
            aria-label="Close drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        {mode === 'view' && licence ? (
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            <div className="rounded-2xl border border-[#E2E9E6] bg-[#F6F8F9] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#657572]">
                  {lang === 'hi' ? 'लाइसेंस स्थिति' : 'Licence Status'}
                </span>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                    STATUS_META[licence.regulatoryStatus || 'active'].badgeClass
                  }`}
                >
                  {lang === 'hi'
                    ? STATUS_META[licence.regulatoryStatus || 'active'].hi
                    : STATUS_META[licence.regulatoryStatus || 'active'].en}
                </span>
              </div>
              <dl className="divide-y divide-[#E2E9E6] text-sm">
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-[#657572]">{lang === 'hi' ? 'प्रकार' : 'Licence Type'}</dt>
                  <dd className="font-medium text-[#172B29] text-right">{licence.licenceType}</dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-[#657572]">{lang === 'hi' ? 'नंबर' : 'Licence Number'}</dt>
                  <dd className="font-mono font-bold text-[#172B29] select-all text-right">
                    {licence.licenceNumber}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-[#657572]">{lang === 'hi' ? 'धारक' : 'Licence Holder'}</dt>
                  <dd className="text-[#172B29] text-right">{licence.issuedTo}</dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-[#657572]">
                    {lang === 'hi' ? 'जारीकर्ता प्राधिकरण' : 'Issuing Authority'}
                  </dt>
                  <dd className="text-[#172B29] text-right">
                    {licence.issuingAuthority || (lang === 'hi' ? 'उपलब्ध नहीं' : 'Not provided')}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-[#657572]">{lang === 'hi' ? 'जारी तिथि' : 'Issue Date'}</dt>
                  <dd className="text-[#172B29] text-right">
                    {formatAdminDate(licence.validFrom, lang)}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-[#657572]">{lang === 'hi' ? 'वैधता तिथि' : 'Valid Until'}</dt>
                  <dd className="text-[#172B29] text-right">
                    {formatAdminDate(licence.validUntil, lang)}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3 items-center">
                  <dt className="text-[#657572]">
                    {lang === 'hi' ? 'अगला रिटेंशन शुल्क देय' : 'Next Retention Fee Due'}
                  </dt>
                  <dd className="text-[#172B29] text-right flex items-center gap-2">
                    <span>{formatAdminDate(licence.retentionFeeDue, lang)}</span>
                    {(() => {
                      const rem = getRetentionFeeReminder(licence.retentionFeeDue);
                      if (!rem || rem.level === 'normal') return null;
                      return (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${rem.badgeClass}`}
                        >
                          {lang === 'hi' ? rem.hi : rem.en}
                        </span>
                      );
                    })()}
                  </dd>
                </div>
                {licence.internalNotes && (
                  <div className="py-2">
                    <dt className="text-[#657572] mb-1">
                      {lang === 'hi' ? 'आंतरिक नोट्स' : 'Internal Notes'}
                    </dt>
                    <dd className="text-[#172B29] text-xs bg-white rounded-lg p-2.5 border border-[#E2E9E6]">
                      {licence.internalNotes}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            <LicenceDocumentPanel
              licence={licence}
              lang={lang}
              uploading={uploadingDoc}
              onUploadFile={(file) => onUploadDocument(licence.id, file)}
            />
          </div>
        ) : (
          <form id="drug-licence-drawer-form" onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            {serverError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {serverError}
              </div>
            )}

            {/* Searchable Licence Type Dropdown */}
            <FormField
              label={lang === 'hi' ? 'लाइसेंस प्रकार' : 'Licence Type'}
              required
              error={errors.licenceType}
            >
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setTypeDropdownOpen((o) => !o)}
                  className="w-full h-[44px] px-3.5 rounded-[9px] border border-[#E2E8E5] bg-white text-left text-[14px] text-[#172B29] flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-[#007D69]/25 focus:border-[#007D69]"
                >
                  <span className={form.licenceType ? 'truncate' : 'text-[#8B9B97] truncate'}>
                    {customTypeMode
                      ? lang === 'hi'
                        ? 'अन्य (कस्टम प्रकार)'
                        : 'Other (Custom type)'
                      : form.licenceType ||
                        (lang === 'hi' ? 'लाइसेंस प्रकार चुनें...' : 'Select licence type...')}
                  </span>
                  <ChevronDown className="w-4 h-4 text-[#657572] shrink-0" />
                </button>

                {typeDropdownOpen && (
                  <div className="absolute z-30 mt-1.5 w-full rounded-xl border border-[#E2E9E6] bg-white shadow-lg overflow-hidden">
                    <div className="p-2 border-b border-[#E2E9E6] flex items-center gap-2 bg-[#F6F8F9]">
                      <Search className="w-4 h-4 text-[#657572] shrink-0" />
                      <input
                        type="text"
                        value={typeQuery}
                        onChange={(e) => setTypeQuery(e.target.value)}
                        placeholder={lang === 'hi' ? 'फॉर्म खोजें...' : 'Search licence form...'}
                        className="w-full bg-transparent text-sm text-[#172B29] focus:outline-none"
                        autoFocus
                      />
                    </div>
                    <div className="max-h-60 overflow-y-auto divide-y divide-[#F0F4F2]">
                      {filteredTypeOptions.map((opt) => {
                        const selected = !customTypeMode && form.licenceType === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              setCustomTypeMode(false);
                              setForm((prev) => ({ ...prev, licenceType: opt.value }));
                              setTypeDropdownOpen(false);
                            }}
                            className={`w-full text-left px-3.5 py-2.5 hover:bg-[#F5FAF8] transition-colors flex items-start justify-between gap-2 ${
                              selected ? 'bg-[#E5F6F1]/60' : ''
                            }`}
                          >
                            <div>
                              <p className="text-sm font-semibold text-[#172B29]">{opt.label}</p>
                              <p className="text-xs text-[#657572] mt-0.5">
                                {lang === 'hi' ? opt.descriptionHi : opt.descriptionEn}
                              </p>
                            </div>
                            {selected && <Check className="w-4 h-4 text-[#007D69] shrink-0 mt-0.5" />}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          setCustomTypeMode(true);
                          if (LICENCE_TYPE_OPTIONS.some((o) => o.value === form.licenceType)) {
                            setForm((prev) => ({ ...prev, licenceType: '' }));
                          }
                          setTypeDropdownOpen(false);
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-[#F5FAF8] transition-colors"
                      >
                        <p className="text-sm font-semibold text-[#007D69]">
                          {lang === 'hi' ? 'अन्य (कस्टम लाइसेंस प्रकार)' : 'Other (Enter custom licence type)'}
                        </p>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {customTypeMode && (
                <div className="mt-2">
                  <TextInput
                    value={form.licenceType}
                    onChange={(e) => setForm({ ...form, licenceType: e.target.value })}
                    placeholder={
                      lang === 'hi'
                        ? 'जैसे: Form 21B · थोक औषधि लाइसेंस'
                        : 'Enter licence type as printed on certificate'
                    }
                  />
                </div>
              )}

              {selectedTypeMeta && !customTypeMode && (
                <p className="text-xs text-[#657572] mt-1">
                  {lang === 'hi' ? selectedTypeMeta.descriptionHi : selectedTypeMeta.descriptionEn}
                </p>
              )}
            </FormField>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                label={lang === 'hi' ? 'लाइसेंस नंबर' : 'Licence Number'}
                required
                error={errors.licenceNumber}
              >
                <TextInput
                  required
                  value={form.licenceNumber}
                  onChange={(e) => setForm({ ...form, licenceNumber: e.target.value })}
                  placeholder={lang === 'hi' ? 'प्रमाणपत्र के अनुसार नंबर दर्ज करें' : 'As printed on licence'}
                />
              </FormField>

              <FormField
                label={lang === 'hi' ? 'लाइसेंस स्थिति' : 'Licence Status'}
                required
              >
                <SelectInput
                  value={form.regulatoryStatus}
                  onChange={(e) =>
                    setForm({ ...form, regulatoryStatus: e.target.value as LicenceRegulatoryStatus })
                  }
                >
                  {(Object.keys(STATUS_META) as LicenceRegulatoryStatus[]).map((key) => (
                    <option key={key} value={key}>
                      {lang === 'hi' ? STATUS_META[key].hi : STATUS_META[key].en}
                    </option>
                  ))}
                </SelectInput>
              </FormField>
            </div>

            <FormField
              label={lang === 'hi' ? 'लाइसेंस धारक का नाम' : 'Licence Holder Name'}
              required
              helper={
                defaultHolderName && mode === 'add'
                  ? lang === 'hi'
                    ? 'स्टोर प्रोफ़ाइल से सुझाया गया — आवश्यकतानुसार बदलें।'
                    : 'Suggested from Store Profile — edit if printed differently.'
                  : undefined
              }
              error={errors.issuedTo}
            >
              <TextInput
                required
                value={form.issuedTo}
                onChange={(e) => setForm({ ...form, issuedTo: e.target.value })}
                placeholder={lang === 'hi' ? 'लाइसेंस धारक का पूरा नाम' : 'Full name of licence holder'}
              />
            </FormField>

            <FormField
              label={lang === 'hi' ? 'जारीकर्ता प्राधिकरण' : 'Issuing Authority'}
              helper={
                lang === 'hi'
                  ? 'दस्तावेज़ पर मुद्रित विभाग या प्राधिकरण का नाम दर्ज करें।'
                  : 'Enter the issuing authority exactly as printed on your certificate.'
              }
            >
              <TextInput
                value={form.issuingAuthority}
                onChange={(e) => setForm({ ...form, issuingAuthority: e.target.value })}
                placeholder={
                  lang === 'hi' ? 'जैसे: औषधि एवं खाद्य सुरक्षा प्रशासन' : 'Enter issuing authority'
                }
              />
            </FormField>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label={lang === 'hi' ? 'जारी करने की तिथि' : 'Issue Date'}>
                <TextInput
                  type="date"
                  value={form.validFrom}
                  onChange={(e) => setForm({ ...form, validFrom: e.target.value })}
                />
              </FormField>

              <FormField
                label={lang === 'hi' ? 'वैधता तिथि (यदि लागू हो)' : 'Valid Until (if applicable)'}
                helper={
                  lang === 'hi'
                    ? 'स्थायी या बिना समाप्ति तिथि वाले लाइसेंस के लिए खाली छोड़ें।'
                    : 'Leave blank if the licence has no fixed expiry date.'
                }
                error={errors.validUntil}
              >
                <TextInput
                  type="date"
                  value={form.validUntil}
                  onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
                />
              </FormField>
            </div>

            <FormField
              label={
                lang === 'hi'
                  ? 'अगला रिटेंशन शुल्क देय तिथि (यदि लागू हो)'
                  : 'Next Retention Fee Due (if applicable)'
              }
              helper={
                lang === 'hi'
                  ? 'रिटेंशन शुल्क अनुस्मारक तिथि वैधता तिथि से अलग रखी जाती है।'
                  : 'Tracked separately for 90 / 30 / 7 day fee reminders without expiring the licence.'
              }
              error={errors.retentionFeeDue}
            >
              <TextInput
                type="date"
                value={form.retentionFeeDue}
                onChange={(e) => setForm({ ...form, retentionFeeDue: e.target.value })}
              />
            </FormField>

            <LicenceDocumentPanel
              licence={mode === 'edit' ? licence : null}
              lang={lang}
              uploading={uploadingDoc}
              onUploadFile={(file) =>
                licence ? onUploadDocument(licence.id, file) : Promise.resolve()
              }
            />

            <FormField label={lang === 'hi' ? 'आंतरिक नोट्स (वैकल्पिक)' : 'Internal Notes (optional)'}>
              <TextAreaInput
                rows={3}
                value={form.internalNotes}
                onChange={(e) => setForm({ ...form, internalNotes: e.target.value })}
                placeholder={
                  lang === 'hi'
                    ? 'केवल स्टाफ के लिए आंतरिक टिप्पणी (सार्वजनिक वेबसाइट पर नहीं दिखेगी)'
                    : 'Staff-only notes (never shown on public website)'
                }
              />
            </FormField>
          </form>
        )}

        {/* Sticky Footer */}
        <div className="px-6 py-4 border-t border-[#E2E9E6] bg-white flex items-center justify-end gap-3 shrink-0">
          {mode === 'view' ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-[42px] px-4 rounded-xl border border-[#E2E9E6] text-sm font-semibold text-[#536563] hover:bg-[#F5F7F8] transition-colors"
              >
                {lang === 'hi' ? 'बंद करें' : 'Close'}
              </button>
              <button
                type="button"
                onClick={onSwitchToEdit}
                className="h-[42px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold transition-colors"
              >
                {lang === 'hi' ? 'विवरण संपादित करें' : 'Edit Details'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={handleCloseAttempt}
                className="h-[42px] px-4 rounded-xl border border-[#E2E9E6] text-sm font-semibold text-[#536563] hover:bg-[#F5F7F8] transition-colors disabled:opacity-50"
              >
                {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                form="drug-licence-drawer-form"
                disabled={saving}
                className="h-[42px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                {saving
                  ? lang === 'hi'
                    ? 'सहेजा जा रहा है...'
                    : 'Saving...'
                  : mode === 'edit'
                    ? lang === 'hi'
                      ? 'बदलाव सहेजें'
                      : 'Save Changes'
                    : lang === 'hi'
                      ? 'लाइसेंस सहेजें'
                      : 'Save Licence'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
