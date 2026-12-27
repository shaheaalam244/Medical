'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Search,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { AdminPharmacistItem, PharmacistDutySchedule } from '@/types/api';
import { FormField, SelectInput, TextAreaInput, TextInput } from './AdminUI';
import { PharmacistCertificatePanel } from './PharmacistCertificatePanel';
import { PharmacistPhotoUploader } from './PharmacistPhotoUploader';
import { formatAdminDate } from './licenceConstants';
import {
  DAYS_ORDER,
  DAY_LABELS,
  QUALIFICATION_OPTIONS,
  buildReadableScheduleLines,
  createDefaultDutySchedule,
  getRenewalReminder,
} from './pharmacistConstants';

export interface PharmacistFormPayload {
  name: string;
  qualification: string;
  registrationNumber: string;
  registrationCouncil: string;
  appointmentStatus: 'active' | 'inactive';
  appointedDate: string;
  dutySchedule: PharmacistDutySchedule;
  registrationIssueDate: string;
  registrationRenewalDate: string;
  internalNotes: string;
}

interface StoreOpeningHoursInput {
  openingHours?: string;
  schedule?: {
    mode?: 'same' | 'custom';
    openTime?: string;
    closeTime?: string;
    weeklyOffDay?: string | null;
    days?: Record<string, { open?: string; close?: string; closed?: boolean }>;
  } | null;
}

interface PharmacistDrawerProps {
  open: boolean;
  mode: 'add' | 'edit' | 'view';
  pharmacist: AdminPharmacistItem | null;
  suggestedCouncil: string;
  storeOpeningHours: StoreOpeningHoursInput | null;
  existingCurrentRegs: { id: string; registrationNumber: string; registrationCouncil: string }[];
  lang: 'en' | 'hi';
  saving: boolean;
  uploadingPhoto: boolean;
  photoProgress: number;
  photoError: string | null;
  uploadingCert: boolean;
  serverError: string | null;
  onClose: () => void;
  onSwitchToEdit: () => void;
  onSubmit: (payload: PharmacistFormPayload) => Promise<void>;
  onUploadPhoto: (pharmacistId: string, file: File) => Promise<void>;
  onRemovePhoto: (pharmacistId: string) => Promise<void>;
  onUploadCertificate: (pharmacistId: string, file: File) => Promise<void>;
}

function toDateInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function PharmacistDrawer({
  open,
  mode,
  pharmacist,
  suggestedCouncil,
  storeOpeningHours,
  existingCurrentRegs,
  lang,
  saving,
  uploadingPhoto,
  photoProgress,
  photoError,
  uploadingCert,
  serverError,
  onClose,
  onSwitchToEdit,
  onSubmit,
  onUploadPhoto,
  onRemovePhoto,
  onUploadCertificate,
}: PharmacistDrawerProps) {
  const [form, setForm] = useState<PharmacistFormPayload>({
    name: '',
    qualification: 'D.Pharm',
    registrationNumber: '',
    registrationCouncil: '',
    appointmentStatus: 'active',
    appointedDate: '',
    dutySchedule: createDefaultDutySchedule(),
    registrationIssueDate: '',
    registrationRenewalDate: '',
    internalNotes: '',
  });
  const [initialJson, setInitialJson] = useState('');
  const [qualDropdownOpen, setQualDropdownOpen] = useState(false);
  const [qualQuery, setQualQuery] = useState('');
  const [customQualMode, setCustomQualMode] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [, setPendingPhotoPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setErrors({});
    setQualDropdownOpen(false);
    setQualQuery('');
    setPendingPhotoPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPendingPhotoFile(null);

    if (pharmacist && (mode === 'edit' || mode === 'view')) {
      const next: PharmacistFormPayload = {
        name: pharmacist.name || '',
        qualification: pharmacist.qualification || 'D.Pharm',
        registrationNumber: pharmacist.registrationNumber || '',
        registrationCouncil: pharmacist.registrationCouncil || suggestedCouncil || '',
        appointmentStatus:
          pharmacist.appointmentStatus === 'inactive' ? 'inactive' : 'active',
        appointedDate: toDateInput(pharmacist.appointedDate),
        dutySchedule: pharmacist.dutySchedule || createDefaultDutySchedule(),
        registrationIssueDate: toDateInput(pharmacist.registrationIssueDate),
        registrationRenewalDate: toDateInput(pharmacist.registrationRenewalDate),
        internalNotes: pharmacist.internalNotes || '',
      };
      const isKnown = QUALIFICATION_OPTIONS.some((q) => q.value === next.qualification);
      setCustomQualMode(Boolean(next.qualification && !isKnown));
      setDocsOpen(
        Boolean(
          pharmacist.hasCertificate ||
            pharmacist.registrationIssueDate ||
            pharmacist.registrationRenewalDate ||
            pharmacist.internalNotes
        )
      );
      setForm(next);
      setInitialJson(JSON.stringify(next));
    } else {
      const next: PharmacistFormPayload = {
        name: '',
        qualification: 'D.Pharm',
        registrationNumber: '',
        registrationCouncil: suggestedCouncil || '',
        appointmentStatus: 'active',
        appointedDate: '',
        dutySchedule: createDefaultDutySchedule(),
        registrationIssueDate: '',
        registrationRenewalDate: '',
        internalNotes: '',
      };
      setCustomQualMode(false);
      setDocsOpen(false);
      setForm(next);
      setInitialJson(JSON.stringify(next));
    }
    });
  }, [open, mode, pharmacist, suggestedCouncil]);

  const isDirty = mode === 'add' || JSON.stringify(form) !== initialJson;

  const filteredQualOptions = useMemo(() => {
    const q = qualQuery.trim().toLowerCase();
    if (!q) return QUALIFICATION_OPTIONS;
    return QUALIFICATION_OPTIONS.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.descEn.toLowerCase().includes(q) ||
        opt.descHi.toLowerCase().includes(q)
    );
  }, [qualQuery]);

  const readableSchedule = useMemo(
    () => buildReadableScheduleLines(form.dutySchedule, lang),
    [form.dutySchedule, lang]
  );

  const handleCloseAttempt = () => {
    if (saving || uploadingPhoto || uploadingCert) return;
    if (mode !== 'view' && JSON.stringify(form) !== initialJson) {
      const ok = window.confirm(
        lang === 'hi'
          ? 'आपके पास सहेजे न गए बदलाव हैं। क्या आप बिना सहेजे बंद करना चाहते हैं?'
          : 'You have unsaved changes. Discard changes and close?'
      );
      if (!ok) return;
    }
    onClose();
  };

  const applyStoreHours = () => {
    const sched = storeOpeningHours?.schedule;
    const def = createDefaultDutySchedule();
    if (sched) {
      const openTime = sched.openTime || '09:00';
      const closeTime = sched.closeTime || '21:00';
      const offDay = sched.weeklyOffDay || null;
      const workingDays = DAYS_ORDER.filter((d) => d !== offDay);
      const dayTimings = { ...def.dayTimings };
      DAYS_ORDER.forEach((d) => {
        const dayCfg = sched.days?.[d.toLowerCase()];
        if (dayCfg) {
          dayTimings[d] = {
            enabled: !dayCfg.closed,
            start: dayCfg.open || openTime,
            end: dayCfg.close || closeTime,
          };
        } else {
          dayTimings[d] = {
            enabled: d !== offDay,
            start: openTime,
            end: closeTime,
          };
        }
      });
      setForm((prev) => ({
        ...prev,
        dutySchedule: {
          ...prev.dutySchedule,
          mode: sched.mode === 'custom' ? 'custom' : 'same',
          workingDays,
          startTime: openTime,
          endTime: closeTime,
          dayTimings,
        },
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        dutySchedule: {
          ...prev.dutySchedule,
          mode: 'same',
          workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
          startTime: '09:00',
          endTime: '21:00',
        },
      }));
    }
  };

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};
    if (!form.name.trim() || form.name.trim().length < 2) {
      nextErrors.name =
        lang === 'hi' ? 'फार्मासिस्ट का पूरा नाम आवश्यक है।' : 'Full name is required.';
    }
    if (!form.qualification.trim() || form.qualification.trim().length < 2) {
      nextErrors.qualification =
        lang === 'hi' ? 'योग्यता चुनें या दर्ज करें।' : 'Please select or enter a qualification.';
    }
    const trimmedReg = form.registrationNumber.trim();
    if (!trimmedReg || trimmedReg.length < 2) {
      nextErrors.registrationNumber =
        lang === 'hi' ? 'पंजीकरण संख्या आवश्यक है।' : 'Registration number is required.';
    } else {
      const trimmedCouncil = form.registrationCouncil.trim().toLowerCase();
      const dup = existingCurrentRegs.find(
        (r) =>
          r.id !== pharmacist?.id &&
          r.registrationNumber.trim().toLowerCase() === trimmedReg.toLowerCase() &&
          (!trimmedCouncil ||
            !r.registrationCouncil ||
            r.registrationCouncil.trim().toLowerCase() === trimmedCouncil)
      );
      if (dup) {
        nextErrors.registrationNumber =
          lang === 'hi'
            ? 'इस पंजीकरण संख्या वाला फार्मासिस्ट पहले से दर्ज है।'
            : 'A current pharmacist with this registration number already exists.';
      }
    }

    if (
      form.registrationIssueDate &&
      form.registrationRenewalDate &&
      form.registrationRenewalDate < form.registrationIssueDate
    ) {
      nextErrors.registrationRenewalDate =
        lang === 'hi'
          ? 'नवीनीकरण तिथि जारी करने की तिथि से पहले नहीं हो सकती।'
          : 'Renewal date cannot be earlier than issue date.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !validate()) return;
    await onSubmit(form);
    // Note: if pendingPhotoFile was staged in add mode, parent handles it after save or user can upload right away
  };

  if (!open) return null;

  const title =
    mode === 'add'
      ? lang === 'hi'
        ? 'नया फार्मासिस्ट जोड़ें'
        : 'Add Pharmacist'
      : mode === 'edit'
        ? lang === 'hi'
          ? 'फार्मासिस्ट विवरण संपादित करें'
          : 'Edit Pharmacist Details'
        : lang === 'hi'
          ? 'फार्मासिस्ट प्रोफ़ाइल'
          : 'Pharmacist Profile';

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div
        className="fixed inset-0 bg-black/40 transition-opacity"
        onClick={handleCloseAttempt}
        aria-hidden="true"
      />

      {/* Drawer: 560px-620px desktop, full screen mobile */}
      <div className="relative z-10 w-full sm:w-[600px] max-w-full h-full bg-white border-l border-[#E2E9E6] shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E2E9E6] flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E5F6F1] text-[#007D69] flex items-center justify-center shrink-0">
              <UserRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[18px] font-bold text-[#172E2B] truncate">{title}</h2>
              {pharmacist && (
                <p className="text-xs text-[#657572] truncate">
                  {pharmacist.name} · {pharmacist.registrationNumber}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseAttempt}
            className="w-9 h-9 rounded-lg border border-[#E2E9E6] flex items-center justify-center text-[#536563] hover:bg-[#F5F7F8]"
            aria-label="Close drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {mode === 'view' && pharmacist ? (
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            <div className="flex items-start gap-4">
              {pharmacist.photoUrl ? (
                <Image
                  src={pharmacist.photoUrl}
                  alt={pharmacist.name}
                  width={112}
                  height={140}
                  unoptimized
                  className="w-[112px] h-[140px] rounded-[14px] object-cover object-top border border-[#E2E9E6] shrink-0"
                />
              ) : (
                <div className="w-[112px] h-[140px] rounded-[14px] bg-[#E5F6F1] text-[#007D69] flex items-center justify-center text-xl font-bold shrink-0">
                  {pharmacist.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 space-y-1.5">
                <h3 className="text-lg font-bold text-[#172E2B]">{pharmacist.name}</h3>
                <p className="text-sm text-[#536563]">{pharmacist.qualification}</p>
                <p className="text-sm font-semibold text-[#007D69] select-all">
                  {pharmacist.registrationNumber}
                </p>
                {pharmacist.registrationCouncil && (
                  <p className="text-xs text-[#657572]">{pharmacist.registrationCouncil}</p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-[#E2E9E6] bg-[#F6F8F9] p-4">
              <dl className="divide-y divide-[#E2E9E6] text-sm">
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-[#657572]">
                    {lang === 'hi' ? 'कार्य समय' : 'Duty Schedule'}
                  </dt>
                  <dd className="text-right text-[#172E2B]">
                    {pharmacist.dutyHours || (lang === 'hi' ? 'निर्धारित नहीं' : 'Not set')}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-[#657572]">
                    {lang === 'hi' ? 'कार्यग्रहण तिथि' : 'Joining Date'}
                  </dt>
                  <dd className="text-[#172E2B]">
                    {formatAdminDate(pharmacist.appointedDate, lang)}
                  </dd>
                </div>
                {pharmacist.leftDate && (
                  <div className="py-2 flex justify-between gap-3">
                    <dt className="text-[#657572]">
                      {lang === 'hi' ? 'अंतिम कार्य दिवस' : 'Last Working Date'}
                    </dt>
                    <dd className="text-[#172E2B]">
                      {formatAdminDate(pharmacist.leftDate, lang)}
                    </dd>
                  </div>
                )}
                <div className="py-2 flex justify-between gap-3 items-center">
                  <dt className="text-[#657572]">
                    {lang === 'hi' ? 'पंजीकरण नवीनीकरण' : 'Registration Renewal'}
                  </dt>
                  <dd className="text-[#172E2B] flex items-center gap-2">
                    <span>{formatAdminDate(pharmacist.registrationRenewalDate, lang)}</span>
                    {(() => {
                      const rem = getRenewalReminder(pharmacist.registrationRenewalDate);
                      if (!rem) return null;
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
              </dl>
            </div>

            <PharmacistCertificatePanel
              pharmacist={pharmacist}
              lang={lang}
              uploading={uploadingCert}
              onUploadFile={(file) => onUploadCertificate(pharmacist.id, file)}
            />

            {pharmacist.employmentHistory && pharmacist.employmentHistory.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#657572]">
                  {lang === 'hi' ? 'सेवा इतिहास' : 'Employment History'}
                </h4>
                <div className="space-y-1.5">
                  {pharmacist.employmentHistory.map((h, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-[#E2E9E6] bg-white px-3.5 py-2.5 text-xs flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-semibold text-[#172E2B] capitalize">
                          {h.action.replace('_', ' ')}
                        </span>
                        {h.reason && <span className="text-[#657572]"> · {h.reason}</span>}
                      </div>
                      <span className="text-[#657572] shrink-0">
                        {formatAdminDate(h.date, lang)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <form
            id="pharmacist-drawer-form"
            onSubmit={handleSubmit}
            className="flex-1 overflow-y-auto px-6 py-5 space-y-6"
          >
            {serverError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {serverError}
              </div>
            )}

            {/* SECTION A — Profile */}
            <section className="space-y-4">
              <div className="border-b border-[#E2E9E6] pb-2">
                <h3 className="text-sm font-bold uppercase tracking-wider text-[#007D69]">
                  {lang === 'hi' ? 'अनुभाग A — प्रोफ़ाइल' : 'Section A — Profile'}
                </h3>
              </div>

              {mode === 'edit' && pharmacist ? (
                <PharmacistPhotoUploader
                  currentPhotoUrl={pharmacist.photoUrl}
                  pharmacistName={form.name}
                  lang={lang}
                  uploading={uploadingPhoto}
                  progress={photoProgress}
                  uploadError={photoError}
                  onUploadCroppedFile={(file) => onUploadPhoto(pharmacist.id, file)}
                  onRemovePhoto={() => onRemovePhoto(pharmacist.id)}
                />
              ) : (
                <div className="rounded-xl border border-dashed border-[#CBD8D3] bg-[#F6F8F9] p-3.5 text-xs text-[#657572]">
                  {lang === 'hi'
                    ? 'प्रोफ़ाइल सहेजने के बाद आप 4:5 पोर्ट्रेट क्रॉप के साथ फार्मासिस्ट की फोटो अपलोड कर सकते हैं।'
                    : 'Save the pharmacist details first to upload and crop their 4:5 portrait photograph.'}
                  {pendingPhotoFile && <span className="block mt-1">{pendingPhotoFile.name}</span>}
                </div>
              )}

              <FormField
                label={lang === 'hi' ? 'पूरा नाम' : 'Full Name'}
                required
                error={errors.name}
              >
                <TextInput
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder={lang === 'hi' ? 'जैसे: राघवेन्द्र वर्मा' : 'Full name as on registration'}
                />
              </FormField>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Searchable Qualification Dropdown */}
                <FormField
                  label={lang === 'hi' ? 'योग्यता' : 'Qualification'}
                  required
                  error={errors.qualification}
                >
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setQualDropdownOpen((o) => !o)}
                      className="w-full h-[44px] px-3.5 rounded-[9px] border border-[#E2E8E5] bg-white text-left text-[14px] text-[#172B29] flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-[#007D69]/25 focus:border-[#007D69]"
                    >
                      <span className="truncate">
                        {customQualMode
                          ? form.qualification || (lang === 'hi' ? 'अन्य' : 'Other')
                          : form.qualification || (lang === 'hi' ? 'योग्यता चुनें...' : 'Select...')}
                      </span>
                      <ChevronDown className="w-4 h-4 text-[#657572] shrink-0" />
                    </button>

                    {qualDropdownOpen && (
                      <div className="absolute z-30 mt-1.5 w-full rounded-xl border border-[#E2E9E6] bg-white shadow-lg overflow-hidden">
                        <div className="p-2 border-b border-[#E2E9E6] flex items-center gap-2 bg-[#F6F8F9]">
                          <Search className="w-4 h-4 text-[#657572] shrink-0" />
                          <input
                            type="text"
                            value={qualQuery}
                            onChange={(e) => setQualQuery(e.target.value)}
                            placeholder={lang === 'hi' ? 'खोजें...' : 'Search qualification...'}
                            className="w-full bg-transparent text-sm text-[#172B29] focus:outline-none"
                            autoFocus
                          />
                        </div>
                        <div className="max-h-52 overflow-y-auto divide-y divide-[#F0F4F2]">
                          {filteredQualOptions.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setCustomQualMode(false);
                                setForm((prev) => ({ ...prev, qualification: opt.value }));
                                setQualDropdownOpen(false);
                              }}
                              className="w-full text-left px-3.5 py-2 hover:bg-[#F5FAF8] flex items-center justify-between gap-2"
                            >
                              <div>
                                <p className="text-sm font-semibold text-[#172B29]">{opt.label}</p>
                                <p className="text-[11px] text-[#657572]">
                                  {lang === 'hi' ? opt.descHi : opt.descEn}
                                </p>
                              </div>
                              {!customQualMode && form.qualification === opt.value && (
                                <Check className="w-4 h-4 text-[#007D69]" />
                              )}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              setCustomQualMode(true);
                              setForm((prev) => ({ ...prev, qualification: '' }));
                              setQualDropdownOpen(false);
                            }}
                            className="w-full text-left px-3.5 py-2 hover:bg-[#F5FAF8] text-sm font-semibold text-[#007D69]"
                          >
                            {lang === 'hi' ? 'अन्य योग्यता दर्ज करें' : 'Other (Enter manually)'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  {customQualMode && (
                    <div className="mt-2">
                      <TextInput
                        value={form.qualification}
                        onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                        placeholder={lang === 'hi' ? 'योग्यता दर्ज करें' : 'Enter qualification'}
                      />
                    </div>
                  )}
                </FormField>

                <FormField
                  label={lang === 'hi' ? 'नियुक्ति स्थिति' : 'Appointment Status'}
                >
                  <SelectInput
                    value={form.appointmentStatus}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        appointmentStatus: e.target.value as 'active' | 'inactive',
                      })
                    }
                  >
                    <option value="active">{lang === 'hi' ? 'वर्तमान (सक्रिय)' : 'Current (Active)'}</option>
                    <option value="inactive">{lang === 'hi' ? 'निष्क्रिय (अस्थायी)' : 'Inactive (On leave)'}</option>
                  </SelectInput>
                </FormField>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField
                  label={lang === 'hi' ? 'पंजीकरण संख्या' : 'Registration Number'}
                  required
                  error={errors.registrationNumber}
                >
                  <TextInput
                    required
                    value={form.registrationNumber}
                    onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
                    placeholder={lang === 'hi' ? 'दस्तावेज़ के अनुसार दर्ज करें' : 'Exact number on certificate'}
                  />
                </FormField>

                <FormField
                  label={lang === 'hi' ? 'पंजीकरण परिषद' : 'Registration Council'}
                >
                  <TextInput
                    value={form.registrationCouncil}
                    onChange={(e) => setForm({ ...form, registrationCouncil: e.target.value })}
                    placeholder="e.g. Uttar Pradesh Pharmacy Council"
                  />
                </FormField>
              </div>
            </section>

            {/* SECTION B — Duty Schedule */}
            <section className="space-y-4">
              <div className="border-b border-[#E2E9E6] pb-2 flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold uppercase tracking-wider text-[#007D69]">
                  {lang === 'hi' ? 'अनुभाग B — ड्यूटी समय' : 'Section B — Duty Schedule'}
                </h3>
                <button
                  type="button"
                  onClick={applyStoreHours}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#007D69] hover:underline"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'hi' ? 'स्टोर समय लागू करें' : 'Apply store opening hours'}
                  </span>
                </button>
              </div>

              <FormField label={lang === 'hi' ? 'कार्यग्रहण तिथि' : 'Joining Date'}>
                <TextInput
                  type="date"
                  value={form.appointedDate}
                  onChange={(e) => setForm({ ...form, appointedDate: e.target.value })}
                />
              </FormField>

              {/* Same vs Custom Timing Switch */}
              <div className="flex items-center gap-2 rounded-xl bg-[#F6F8F9] p-1 border border-[#E2E9E6]">
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      dutySchedule: { ...prev.dutySchedule, mode: 'same' },
                    }))
                  }
                  className={`flex-1 h-9 rounded-lg text-xs font-semibold transition-colors ${
                    form.dutySchedule.mode === 'same'
                      ? 'bg-white text-[#007D69] shadow-sm'
                      : 'text-[#536563]'
                  }`}
                >
                  {lang === 'hi' ? 'सभी चयनित दिनों के लिए एक समय' : 'Same timing for selected days'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      dutySchedule: { ...prev.dutySchedule, mode: 'custom' },
                    }))
                  }
                  className={`flex-1 h-9 rounded-lg text-xs font-semibold transition-colors ${
                    form.dutySchedule.mode === 'custom'
                      ? 'bg-white text-[#007D69] shadow-sm'
                      : 'text-[#536563]'
                  }`}
                >
                  {lang === 'hi' ? 'दिन के अनुसार कस्टम समय' : 'Custom day-wise timing'}
                </button>
              </div>

              {form.dutySchedule.mode === 'same' ? (
                <div className="space-y-3">
                  <div>
                    <span className="block text-[13px] font-medium text-[#172B29] mb-2">
                      {lang === 'hi' ? 'कार्य दिवस चुनें (बाकी साप्ताहिक अवकाश)' : 'Working Days (unselected = Weekly Off)'}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {DAYS_ORDER.map((day) => {
                        const active = form.dutySchedule.workingDays.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => {
                              const nextDays = active
                                ? form.dutySchedule.workingDays.filter((d) => d !== day)
                                : [...form.dutySchedule.workingDays, day];
                              setForm((prev) => ({
                                ...prev,
                                dutySchedule: { ...prev.dutySchedule, workingDays: nextDays },
                              }));
                            }}
                            className={`h-9 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                              active
                                ? 'bg-[#E5F6F1] border-[#007D69] text-[#007D69]'
                                : 'bg-white border-[#E2E9E6] text-[#657572]'
                            }`}
                          >
                            {lang === 'hi' ? DAY_LABELS[day].shortHi : DAY_LABELS[day].shortEn}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <FormField label={lang === 'hi' ? 'शुरू होने का समय' : 'Duty Start Time'}>
                      <input
                        type="time"
                        value={form.dutySchedule.startTime}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            dutySchedule: { ...prev.dutySchedule, startTime: e.target.value },
                          }))
                        }
                        className="w-full h-[44px] px-3.5 rounded-[9px] border border-[#E2E8E5] bg-white text-[14px] text-[#172B29]"
                      />
                    </FormField>
                    <FormField label={lang === 'hi' ? 'समाप्त होने का समय' : 'Duty End Time'}>
                      <input
                        type="time"
                        value={form.dutySchedule.endTime}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            dutySchedule: { ...prev.dutySchedule, endTime: e.target.value },
                          }))
                        }
                        className="w-full h-[44px] px-3.5 rounded-[9px] border border-[#E2E8E5] bg-white text-[14px] text-[#172B29]"
                      />
                    </FormField>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 rounded-xl border border-[#E2E9E6] p-3 bg-[#F6F8F9]">
                  {DAYS_ORDER.map((day) => {
                    const row = form.dutySchedule.dayTimings[day] || {
                      enabled: true,
                      start: '09:00',
                      end: '17:00',
                    };
                    return (
                      <div key={day} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <label className="flex items-center gap-2 min-w-[100px] font-medium text-[#172B29] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={row.enabled}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                dutySchedule: {
                                  ...prev.dutySchedule,
                                  dayTimings: {
                                    ...prev.dutySchedule.dayTimings,
                                    [day]: { ...row, enabled: e.target.checked },
                                  },
                                },
                              }))
                            }
                            className="rounded border-[#CBD8D3] text-[#007D69]"
                          />
                          <span>{lang === 'hi' ? DAY_LABELS[day].hi : DAY_LABELS[day].en}</span>
                        </label>
                        {row.enabled ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="time"
                              value={row.start}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  dutySchedule: {
                                    ...prev.dutySchedule,
                                    dayTimings: {
                                      ...prev.dutySchedule.dayTimings,
                                      [day]: { ...row, start: e.target.value },
                                    },
                                  },
                                }))
                              }
                              className="h-9 px-2 rounded-lg border border-[#E2E9E6] bg-white text-xs"
                            />
                            <span>–</span>
                            <input
                              type="time"
                              value={row.end}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  dutySchedule: {
                                    ...prev.dutySchedule,
                                    dayTimings: {
                                      ...prev.dutySchedule.dayTimings,
                                      [day]: { ...row, end: e.target.value },
                                    },
                                  },
                                }))
                              }
                              className="h-9 px-2 rounded-lg border border-[#E2E9E6] bg-white text-xs"
                            />
                          </div>
                        ) : (
                          <span className="text-[#657572] italic">
                            {lang === 'hi' ? 'साप्ताहिक अवकाश' : 'Weekly Off'}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Live Generated Schedule Preview */}
              <div className="rounded-xl border border-[#E2E9E6] bg-[#FAFDFC] p-3.5 space-y-1.5">
                <p className="text-xs font-semibold text-[#007D69] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{lang === 'hi' ? 'ड्यूटी समय पूर्वावलोकन (IST)' : 'Schedule Preview (IST)'}</span>
                </p>
                {readableSchedule.map((line, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs text-[#172E2B]">
                    <span className="font-medium">{line.daysText}</span>
                    <span className="text-[#536563]">{line.timeText}</span>
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2.5 text-sm text-[#172E2B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.dutySchedule.showOnPublicWebsite}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      dutySchedule: { ...prev.dutySchedule, showOnPublicWebsite: e.target.checked },
                    }))
                  }
                  className="rounded border-[#CBD8D3] text-[#007D69]"
                />
                <span>
                  {lang === 'hi'
                    ? 'सार्वजनिक स्टोर जानकारी पृष्ठ पर ड्यूटी समय दिखाएँ'
                    : 'Display duty schedule on public Store Info page'}
                </span>
              </label>
            </section>

            {/* SECTION C — Registration Documents (Collapsible Optional) */}
            <section className="rounded-xl border border-[#E2E9E6] overflow-hidden">
              <button
                type="button"
                onClick={() => setDocsOpen((o) => !o)}
                className="w-full px-4 py-3 bg-[#F6F8F9] flex items-center justify-between text-left"
              >
                <span className="text-sm font-bold text-[#172E2B]">
                  {lang === 'hi'
                    ? 'अनुभाग C — पंजीकरण दस्तावेज़ एवं नोट्स (वैकल्पिक)'
                    : 'Section C — Registration Documents & Notes (Optional)'}
                </span>
                {docsOpen ? (
                  <ChevronDown className="w-4 h-4 text-[#536563]" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-[#536563]" />
                )}
              </button>

              {docsOpen && (
                <div className="p-4 space-y-4 bg-white">
                  <PharmacistCertificatePanel
                    pharmacist={mode === 'edit' ? pharmacist : null}
                    lang={lang}
                    uploading={uploadingCert}
                    onUploadFile={(file) =>
                      pharmacist ? onUploadCertificate(pharmacist.id, file) : Promise.resolve()
                    }
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField label={lang === 'hi' ? 'पंजीकरण जारी तिथि' : 'Registration Issue Date'}>
                      <TextInput
                        type="date"
                        value={form.registrationIssueDate}
                        onChange={(e) =>
                          setForm({ ...form, registrationIssueDate: e.target.value })
                        }
                      />
                    </FormField>

                    <FormField
                      label={lang === 'hi' ? 'पंजीकरण नवीनीकरण तिथि' : 'Registration Renewal Date'}
                      error={errors.registrationRenewalDate}
                    >
                      <TextInput
                        type="date"
                        value={form.registrationRenewalDate}
                        onChange={(e) =>
                          setForm({ ...form, registrationRenewalDate: e.target.value })
                        }
                      />
                    </FormField>
                  </div>

                  <FormField label={lang === 'hi' ? 'आंतरिक नोट्स (वैकल्पिक)' : 'Internal Notes (optional)'}>
                    <TextAreaInput
                      rows={3}
                      value={form.internalNotes}
                      onChange={(e) => setForm({ ...form, internalNotes: e.target.value })}
                      placeholder={
                        lang === 'hi'
                          ? 'केवल स्टाफ के लिए (सार्वजनिक वेबसाइट पर नहीं दिखेगा)'
                          : 'Internal staff notes (never shown on public website)'
                      }
                    />
                  </FormField>
                </div>
              )}
            </section>
          </form>
        )}

        {/* Sticky Footer */}
        <div className="px-6 py-4 border-t border-[#E2E9E6] bg-white flex items-center justify-end gap-3 shrink-0">
          {mode === 'view' ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-[44px] px-4 rounded-xl border border-[#E2E9E6] text-sm font-semibold text-[#536563]"
              >
                {lang === 'hi' ? 'बंद करें' : 'Close'}
              </button>
              <button
                type="button"
                onClick={onSwitchToEdit}
                className="h-[44px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold"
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
                className="h-[44px] px-4 rounded-xl border border-[#E2E9E6] text-sm font-semibold text-[#536563] disabled:opacity-50"
              >
                {lang === 'hi' ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                form="pharmacist-drawer-form"
                disabled={saving || (mode === 'edit' && !isDirty)}
                className="h-[44px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold disabled:opacity-50"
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
                      ? 'फार्मासिस्ट सहेजें'
                      : 'Save Pharmacist'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
