'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArchiveRestore,
  Check,
  Copy,
  Eye,
  FileUp,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { AdminPageContainer } from '@/components/admin/AdminUI';
import {
  DrugLicenceDrawer,
  LicenceFormPayload,
} from '@/components/admin/DrugLicenceDrawer';
import { MoveToPreviousModal } from '@/components/admin/MoveToPreviousModal';
import {
  STATUS_META,
  formatAdminDate,
  getRetentionFeeReminder,
} from '@/components/admin/licenceConstants';
import { apiFetch } from '@/lib/api';
import { adminKeys, useAdminContext } from '@/lib/adminQuery';
import { AdminLicenceItem, LicenceRegulatoryStatus } from '@/types/api';

interface LicencesResponse {
  items: AdminLicenceItem[];
  defaultHolderName?: string;
  storeName?: string;
}

export default function AdminLicencesPage() {
  const ctx = useAdminContext();
  const lang = ctx?.lang || 'en';
  const user = ctx?.user || null;
  const queryClient = useQueryClient();

  const [licences, setLicences] = useState<AdminLicenceItem[]>([]);
  const [defaultHolderName, setDefaultHolderName] = useState('');
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'current' | 'previous'>('current');

  // Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'add' | 'edit' | 'view'>('add');
  const [selectedLicence, setSelectedLicence] = useState<AdminLicenceItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  // Move to previous modal state
  const [moveTarget, setMoveTarget] = useState<AdminLicenceItem | null>(null);
  const [moving, setMoving] = useState(false);
  const [lastLicenceWarning, setLastLicenceWarning] = useState<string | null>(null);

  // Card menus & status quick-change
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [statusMenuId, setStatusMenuId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  // 3s Toast notification
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const loadLicences = useCallback(async () => {
    const res = await apiFetch<LicencesResponse>('/admin/licences');
    if (res.ok && res.data) {
      setLicences(res.data.items);
      setDefaultHolderName(res.data.defaultHolderName || '');
      setSelectedLicence((prev) =>
        prev ? res.data!.items.find((i) => i.id === prev.id) || prev : null
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadLicences();
    });
  }, [loadLicences]);

  // Close open 3-dot menus on outside click
  useEffect(() => {
    if (!openMenuId) return;
    const handleDocClick = () => {
      setOpenMenuId(null);
      setStatusMenuId(null);
    };
    document.addEventListener('click', handleDocClick);
    return () => document.removeEventListener('click', handleDocClick);
  }, [openMenuId]);

  const currentLicences = useMemo(
    () => licences.filter((l) => l.status === 'active'),
    [licences]
  );
  const previousLicences = useMemo(
    () => licences.filter((l) => l.status === 'archived'),
    [licences]
  );

  const invalidateRelated = () => {
    queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
  };

  const handleCopyNumber = async (id: string, num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      showToast('error', lang === 'hi' ? 'कॉपी नहीं हो सका' : 'Unable to copy licence number');
    }
  };

  const openAddDrawer = () => {
    setDrawerError(null);
    setSelectedLicence(null);
    setDrawerMode('add');
    setDrawerOpen(true);
  };

  const openEditDrawer = (licence: AdminLicenceItem) => {
    setDrawerError(null);
    setSelectedLicence(licence);
    setDrawerMode('edit');
    setDrawerOpen(true);
    setOpenMenuId(null);
  };

  const openViewDrawer = (licence: AdminLicenceItem) => {
    setDrawerError(null);
    setSelectedLicence(licence);
    setDrawerMode('view');
    setDrawerOpen(true);
    setOpenMenuId(null);
  };

  const handleSaveLicence = async (payload: LicenceFormPayload) => {
    setSaving(true);
    setDrawerError(null);
    const body = {
      licenceType: payload.licenceType.trim(),
      licenceNumber: payload.licenceNumber.trim(),
      issuedTo: payload.issuedTo.trim(),
      issuingAuthority: payload.issuingAuthority.trim(),
      validFrom: payload.validFrom || null,
      validUntil: payload.validUntil || null,
      retentionFeeDue: payload.retentionFeeDue || null,
      regulatoryStatus: payload.regulatoryStatus,
      internalNotes: payload.internalNotes.trim(),
    };

    const isEdit = drawerMode === 'edit' && selectedLicence;
    const res = await apiFetch<{ id: string; item?: AdminLicenceItem }>(
      isEdit ? `/admin/licences/${selectedLicence.id}` : '/admin/licences',
      {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify(body),
      }
    );

    setSaving(false);
    if (!res.ok) {
      setDrawerError(
        res.error?.message ||
          (lang === 'hi' ? 'लाइसेंस सहेजने में त्रुटि हुई।' : 'Failed to save licence.')
      );
      return;
    }

    await loadLicences();
    invalidateRelated();

    if (!isEdit && res.data?.item) {
      setSelectedLicence(res.data.item);
      setDrawerMode('edit');
      showToast(
        'success',
        lang === 'hi'
          ? 'लाइसेंस सहेजा गया। आप चाहें तो दस्तावेज़ अपलोड कर सकते हैं।'
          : 'Licence saved. You can now upload the licence document if needed.'
      );
    } else {
      setDrawerOpen(false);
      showToast(
        'success',
        lang === 'hi' ? 'लाइसेंस विवरण अपडेट हो गए।' : 'Licence details updated.'
      );
    }
  };

  const handleUploadDocument = async (licenceId: string, file: File) => {
    setUploadingDoc(true);
    const fd = new FormData();
    fd.append('file', file);
    const res = await apiFetch<{ hasDocument: boolean; item?: AdminLicenceItem }>(
      `/admin/licences/${licenceId}/document`,
      { method: 'POST', body: fd }
    );
    setUploadingDoc(false);

    if (!res.ok) {
      showToast(
        'error',
        res.error?.message ||
          (lang === 'hi' ? 'दस्तावेज़ अपलोड विफल रहा।' : 'Document upload failed.')
      );
      return;
    }

    await loadLicences();
    invalidateRelated();
    showToast(
      'success',
      lang === 'hi' ? 'लाइसेंस दस्तावेज़ सुरक्षित रूप से अपलोड हो गया।' : 'Licence document uploaded securely.'
    );
  };

  const handleStatusChange = async (licence: AdminLicenceItem, nextStatus: LicenceRegulatoryStatus) => {
    setOpenMenuId(null);
    setStatusMenuId(null);
    const res = await apiFetch<{ item: AdminLicenceItem }>(`/admin/licences/${licence.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ regulatoryStatus: nextStatus }),
    });
    if (!res.ok) {
      showToast('error', res.error?.message || 'Unable to update status');
      return;
    }
    await loadLicences();
    invalidateRelated();
    showToast(
      'success',
      lang === 'hi' ? 'लाइसेंस स्थिति अपडेट हो गई।' : 'Licence status updated.'
    );
  };

  const handleMoveToPrevious = async ({
    reason,
    notes,
    confirmLastLicence,
  }: {
    reason: string;
    notes: string;
    confirmLastLicence: boolean;
  }) => {
    if (!moveTarget) return;
    setMoving(true);
    const res = await apiFetch(`/admin/licences/${moveTarget.id}/move-to-previous`, {
      method: 'POST',
      body: JSON.stringify({ reason, notes, confirmLastLicence }),
    });
    setMoving(false);

    if (!res.ok) {
      if (res.error?.code === 'LAST_PUBLIC_LICENCE') {
        setLastLicenceWarning(res.error.message);
        return;
      }
      showToast('error', res.error?.message || 'Unable to move licence');
      return;
    }

    setMoveTarget(null);
    setLastLicenceWarning(null);
    await loadLicences();
    invalidateRelated();
    showToast(
      'success',
      lang === 'hi'
        ? 'लाइसेंस पिछले रिकॉर्ड में ले जाया गया।'
        : 'Licence moved to Previous Licences.'
    );
  };

  const handleRestore = async (licence: AdminLicenceItem) => {
    setRestoringId(licence.id);
    const res = await apiFetch<{ item: AdminLicenceItem }>(`/admin/licences/${licence.id}/restore`, {
      method: 'POST',
    });
    setRestoringId(null);

    if (!res.ok) {
      showToast('error', res.error?.message || 'Unable to restore licence');
      return;
    }

    await loadLicences();
    invalidateRelated();
    setActiveTab('current');
    showToast(
      'success',
      lang === 'hi'
        ? 'रिकॉर्ड पुनर्स्थापित किया गया (सत्यापन लंबित)। सार्वजनिक करने से पहले स्थिति जांचें।'
        : 'Record restored as Pending Verification. Review its status before publishing.'
    );
  };

  const canManage = Boolean(user);

  return (
    <AdminShell title={lang === 'hi' ? 'औषधि लाइसेंस' : 'Drug Licences'}>
      <AdminPageContainer variant="full" className="space-y-5">
        {/* Lightweight 3-second Toast */}
        {toast && (
          <div
            role="status"
            className={`fixed top-5 right-5 z-[60] max-w-sm rounded-xl border px-4 py-3 text-sm font-medium shadow-lg transition-all ${
              toast.type === 'success'
                ? 'bg-[#0B3B36] border-[#007D69] text-white'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* Clean Page Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            className="inline-flex items-center rounded-xl bg-white border border-[#E2E9E6] p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'current'}
              onClick={() => setActiveTab('current')}
              className={`h-9 px-4 rounded-lg text-sm font-semibold transition-all duration-150 flex items-center gap-2 ${
                activeTab === 'current'
                  ? 'bg-[#E5F6F1] text-[#007D69]'
                  : 'text-[#536563] hover:text-[#172B29]'
              }`}
            >
              <span>{lang === 'hi' ? 'वर्तमान लाइसेंस' : 'Current Licences'}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs ${
                  activeTab === 'current'
                    ? 'bg-[#007D69] text-white'
                    : 'bg-[#F5F7F8] text-[#536563]'
                }`}
              >
                {currentLicences.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'previous'}
              onClick={() => setActiveTab('previous')}
              className={`h-9 px-4 rounded-lg text-sm font-semibold transition-all duration-150 flex items-center gap-2 ${
                activeTab === 'previous'
                  ? 'bg-[#E5F6F1] text-[#007D69]'
                  : 'text-[#536563] hover:text-[#172B29]'
              }`}
            >
              <span>{lang === 'hi' ? 'पिछले लाइसेंस' : 'Previous Licences'}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs ${
                  activeTab === 'previous'
                    ? 'bg-[#007D69] text-white'
                    : 'bg-[#F5F7F8] text-[#536563]'
                }`}
              >
                {previousLicences.length}
              </span>
            </button>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={openAddDrawer}
              className="inline-flex items-center gap-2 h-[42px] px-4 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold shadow-sm transition-colors duration-150"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === 'hi' ? 'लाइसेंस जोड़ें' : 'Add Licence'}</span>
            </button>
          )}
        </div>

        {/* Loading Skeletons */}
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="bg-white border border-[#E2E9E6] rounded-[16px] p-6 space-y-4 animate-pulse"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#E5F6F1]" />
                    <div className="h-5 w-48 bg-slate-200 rounded" />
                  </div>
                  <div className="h-6 w-20 bg-slate-200 rounded-full" />
                </div>
                <div className="space-y-3 pt-2">
                  <div className="h-4 w-full bg-slate-100 rounded" />
                  <div className="h-4 w-5/6 bg-slate-100 rounded" />
                  <div className="h-4 w-4/6 bg-slate-100 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : activeTab === 'current' ? (
          currentLicences.length === 0 ? (
            <div className="bg-white border border-[#E2E9E6] rounded-[16px] p-10 text-center space-y-3">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-[#E5F6F1] text-[#007D69] flex items-center justify-center">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-[#172B29]">
                {lang === 'hi' ? 'कोई वर्तमान लाइसेंस नहीं' : 'No current licences added yet'}
              </h3>
              <p className="text-sm text-[#657572] max-w-md mx-auto">
                {lang === 'hi'
                  ? 'अपने मेडिकल स्टोर के सक्रिय औषधि लाइसेंस जोड़ें ताकि वे स्टोर जानकारी पृष्ठ पर दिखाई दें।'
                  : 'Add your pharmacy drug licences to track validity, store private documents, and display active licence numbers on Store Info.'}
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={openAddDrawer}
                  className="inline-flex items-center gap-2 h-[42px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  <span>{lang === 'hi' ? 'पहला लाइसेंस जोड़ें' : 'Add Licence'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {currentLicences.map((licence) => {
                const statusMeta = STATUS_META[licence.regulatoryStatus || 'active'];
                const retentionRem = getRetentionFeeReminder(licence.retentionFeeDue);
                const menuOpen = openMenuId === licence.id;
                const statusSubOpen = statusMenuId === licence.id;

                return (
                  <article
                    key={licence.id}
                    className="bg-white border border-[#E2E9E6] rounded-[16px] p-6 shadow-[0_1px_2px_rgba(16,59,53,0.04)] flex flex-col justify-between gap-5 transition-shadow duration-150 hover:shadow-sm"
                  >
                    <div className="space-y-4">
                      {/* Card Header */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-[#E5F6F1] text-[#007D69] flex items-center justify-center shrink-0">
                            <ShieldCheck className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-[16px] font-bold text-[#172B29] leading-snug">
                              {licence.licenceType}
                            </h3>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${statusMeta.badgeClass}`}
                          >
                            {lang === 'hi' ? statusMeta.hi : statusMeta.en}
                          </span>

                          {/* Three-dot Menu */}
                          <div className="relative" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              aria-label="More actions"
                              onClick={() => {
                                setOpenMenuId(menuOpen ? null : licence.id);
                                setStatusMenuId(null);
                              }}
                              className="w-8 h-8 rounded-lg border border-transparent hover:border-[#E2E9E6] hover:bg-[#F5F7F8] flex items-center justify-center text-[#536563] transition-colors"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {menuOpen && (
                              <div className="absolute right-0 mt-1.5 w-56 rounded-xl border border-[#E2E9E6] bg-white shadow-lg py-1.5 z-30 text-sm">
                                <button
                                  type="button"
                                  onClick={() => openViewDrawer(licence)}
                                  className="w-full px-3.5 py-2 text-left text-[#172B29] hover:bg-[#F5FAF8]"
                                >
                                  {lang === 'hi' ? 'विवरण देखें' : 'View Details'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditDrawer(licence)}
                                  className="w-full px-3.5 py-2 text-left text-[#172B29] hover:bg-[#F5FAF8]"
                                >
                                  {lang === 'hi' ? 'विवरण संपादित करें' : 'Edit Details'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditDrawer(licence)}
                                  className="w-full px-3.5 py-2 text-left text-[#172B29] hover:bg-[#F5FAF8]"
                                >
                                  {lang === 'hi' ? 'दस्तावेज़ प्रबंधित करें' : 'Manage Document'}
                                </button>

                                <div className="border-t border-[#E2E9E6] my-1" />

                                <button
                                  type="button"
                                  onClick={() => setStatusMenuId(statusSubOpen ? null : licence.id)}
                                  className="w-full px-3.5 py-2 text-left text-[#172B29] hover:bg-[#F5FAF8] flex items-center justify-between"
                                >
                                  <span>{lang === 'hi' ? 'स्थिति बदलें' : 'Update Status'}</span>
                                  <span className="text-xs text-[#657572]">
                                    {statusSubOpen ? '▾' : '▸'}
                                  </span>
                                </button>

                                {statusSubOpen && (
                                  <div className="bg-[#F6F8F9] border-y border-[#E2E9E6] py-1">
                                    {(Object.keys(STATUS_META) as LicenceRegulatoryStatus[]).map(
                                      (stKey) => (
                                        <button
                                          key={stKey}
                                          type="button"
                                          onClick={() => handleStatusChange(licence, stKey)}
                                          className="w-full px-5 py-1.5 text-left text-xs font-medium text-[#172B29] hover:bg-[#E5F6F1] flex items-center justify-between"
                                        >
                                          <span>
                                            {lang === 'hi'
                                              ? STATUS_META[stKey].hi
                                              : STATUS_META[stKey].en}
                                          </span>
                                          {licence.regulatoryStatus === stKey && (
                                            <Check className="w-3.5 h-3.5 text-[#007D69]" />
                                          )}
                                        </button>
                                      )
                                    )}
                                  </div>
                                )}

                                <div className="border-t border-[#E2E9E6] my-1" />

                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    setLastLicenceWarning(null);
                                    setMoveTarget(licence);
                                  }}
                                  className="w-full px-3.5 py-2 text-left text-[#B33D3D] hover:bg-red-50 font-medium"
                                >
                                  {lang === 'hi'
                                    ? 'पिछले लाइसेंस में भेजें'
                                    : 'Move to Previous Licences'}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Card Body: Aligned Label-Value Rows */}
                      <dl className="divide-y divide-[#EEF2F0] text-sm">
                        <div className="py-2.5 flex items-center justify-between gap-4">
                          <dt className="text-[#657572] shrink-0">
                            {lang === 'hi' ? 'लाइसेंस नंबर' : 'Licence Number'}
                          </dt>
                          <dd className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono font-bold text-[#172B29] select-all truncate">
                              {licence.licenceNumber}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyNumber(licence.id, licence.licenceNumber)}
                              className="p-1 rounded-md text-[#657572] hover:text-[#007D69] hover:bg-[#E5F6F1] transition-colors shrink-0"
                              title={lang === 'hi' ? 'कॉपी करें' : 'Copy licence number'}
                              aria-label="Copy licence number"
                            >
                              {copiedId === licence.id ? (
                                <Check className="w-3.5 h-3.5 text-[#007D69]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </dd>
                        </div>

                        <div className="py-2.5 flex items-center justify-between gap-4">
                          <dt className="text-[#657572] shrink-0">
                            {lang === 'hi' ? 'लाइसेंस धारक' : 'Licence Holder'}
                          </dt>
                          <dd className="font-medium text-[#172B29] text-right truncate">
                            {licence.issuedTo || (lang === 'hi' ? 'उपलब्ध नहीं' : 'Not provided')}
                          </dd>
                        </div>

                        <div className="py-2.5 flex items-center justify-between gap-4">
                          <dt className="text-[#657572] shrink-0">
                            {lang === 'hi' ? 'जारीकर्ता प्राधिकरण' : 'Issuing Authority'}
                          </dt>
                          <dd className="text-[#172B29] text-right truncate">
                            {licence.issuingAuthority ||
                              (lang === 'hi' ? 'उपलब्ध नहीं' : 'Not provided')}
                          </dd>
                        </div>

                        <div className="py-2.5 flex items-center justify-between gap-4">
                          <dt className="text-[#657572] shrink-0">
                            {lang === 'hi' ? 'जारी तिथि' : 'Issue Date'}
                          </dt>
                          <dd className="text-[#172B29] text-right">
                            {formatAdminDate(licence.validFrom, lang)}
                          </dd>
                        </div>

                        <div className="py-2.5 flex items-center justify-between gap-4">
                          <dt className="text-[#657572] shrink-0">
                            {lang === 'hi' ? 'वैधता तिथि' : 'Valid Until'}
                          </dt>
                          <dd className="text-[#172B29] text-right">
                            {formatAdminDate(licence.validUntil, lang)}
                          </dd>
                        </div>

                        <div className="py-2.5 flex items-center justify-between gap-4">
                          <dt className="text-[#657572] shrink-0">
                            {lang === 'hi' ? 'अगला रिटेंशन शुल्क' : 'Next Retention Fee Due'}
                          </dt>
                          <dd className="text-right flex items-center gap-2 justify-end flex-wrap">
                            <span className="text-[#172B29]">
                              {formatAdminDate(licence.retentionFeeDue, lang)}
                            </span>
                            {retentionRem && retentionRem.level !== 'normal' && (
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${retentionRem.badgeClass}`}
                              >
                                {lang === 'hi' ? retentionRem.hi : retentionRem.en}
                              </span>
                            )}
                          </dd>
                        </div>

                        <div className="py-2.5 flex items-center justify-between gap-4">
                          <dt className="text-[#657572] shrink-0">
                            {lang === 'hi' ? 'दस्तावेज़ स्थिति' : 'Document Status'}
                          </dt>
                          <dd className="text-right">
                            {licence.hasDocument ? (
                              <span className="text-[#007D69] font-medium">
                                {lang === 'hi' ? 'अपलोड किया गया' : 'Uploaded'}
                              </span>
                            ) : (
                              <span className="text-[#657572]">
                                {lang === 'hi' ? 'अपलोड नहीं' : 'Not uploaded'}
                              </span>
                            )}
                          </dd>
                        </div>

                        <div className="py-2.5 flex items-center justify-between gap-4">
                          <dt className="text-[#657572] shrink-0">
                            {lang === 'hi' ? 'वेबसाइट दृश्यता' : 'Website Visibility'}
                          </dt>
                          <dd className="text-right">
                            {licence.isPubliclyVisible ? (
                              <span className="inline-flex items-center gap-1.5 text-[#007D69] font-medium">
                                <span className="w-2 h-2 rounded-full bg-[#007D69]" />
                                {lang === 'hi' ? 'स्टोर जानकारी पर दिखाई देता है' : 'Visible on Store Info'}
                              </span>
                            ) : (
                              <span className="text-[#657572]">
                                {lang === 'hi' ? 'सार्वजनिक वेबसाइट से छिपा' : 'Hidden from public'}
                              </span>
                            )}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {/* Card Footer */}
                    <div className="pt-3 border-t border-[#E2E9E6] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditDrawer(licence)}
                          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29] transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#007D69]" />
                          <span>{lang === 'hi' ? 'विवरण संपादित करें' : 'Edit Details'}</span>
                        </button>

                        {licence.hasDocument ? (
                          <button
                            type="button"
                            onClick={() => openViewDrawer(licence)}
                            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#007D69]/30 bg-[#E5F6F1] hover:bg-[#D7F5E9] text-xs font-semibold text-[#007D69] transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{lang === 'hi' ? 'दस्तावेज़ देखें' : 'View Document'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openEditDrawer(licence)}
                            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29] transition-colors"
                          >
                            <FileUp className="w-3.5 h-3.5 text-[#007D69]" />
                            <span>{lang === 'hi' ? 'दस्तावेज़ अपलोड करें' : 'Upload Document'}</span>
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuId(menuOpen ? null : licence.id);
                          setStatusMenuId(null);
                        }}
                        className="inline-flex items-center gap-1 h-9 px-3 rounded-lg text-xs font-semibold text-[#536563] hover:text-[#172B29] hover:bg-[#F5F7F8] transition-colors"
                      >
                        <span>{lang === 'hi' ? 'अधिक विकल्प' : 'More Actions'}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : previousLicences.length === 0 ? (
          <div className="bg-white border border-[#E2E9E6] rounded-[16px] p-10 text-center space-y-2">
            <h3 className="text-base font-bold text-[#172B29]">
              {lang === 'hi' ? 'कोई पिछला लाइसेंस रिकॉर्ड नहीं' : 'No previous licence records'}
            </h3>
            <p className="text-sm text-[#657572]">
              {lang === 'hi'
                ? 'जब आप किसी लाइसेंस को पिछले रिकॉर्ड में भेजेंगे, तो उसका पूरा इतिहास यहाँ सुरक्षित रहेगा।'
                : 'Licences moved to previous records remain preserved here with their documents and reason.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {previousLicences.map((licence) => {
              const statusMeta = STATUS_META[licence.regulatoryStatus || 'active'];
              return (
                <article
                  key={licence.id}
                  className="bg-white border border-[#E2E9E6] rounded-[16px] p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                          <ShieldCheck className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-[16px] font-bold text-[#172B29] leading-snug">
                            {licence.licenceType}
                          </h3>
                          <p className="font-mono text-sm font-semibold text-[#536563] mt-0.5 select-all">
                            {licence.licenceNumber}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${statusMeta.badgeClass}`}
                      >
                        {lang === 'hi' ? statusMeta.hi : statusMeta.en}
                      </span>
                    </div>

                    <dl className="divide-y divide-[#EEF2F0] text-sm">
                      <div className="py-2 flex items-center justify-between gap-4">
                        <dt className="text-[#657572]">
                          {lang === 'hi' ? 'लाइसेंस धारक' : 'Licence Holder'}
                        </dt>
                        <dd className="text-[#172B29] font-medium">{licence.issuedTo}</dd>
                      </div>
                      <div className="py-2 flex items-center justify-between gap-4">
                        <dt className="text-[#657572]">
                          {lang === 'hi' ? 'स्थानांतरण तिथि' : 'Date Moved'}
                        </dt>
                        <dd className="text-[#172B29]">
                          {formatAdminDate(licence.archivedAt || licence.updatedAt, lang)}
                        </dd>
                      </div>
                      <div className="py-2 flex items-center justify-between gap-4">
                        <dt className="text-[#657572]">{lang === 'hi' ? 'कारण' : 'Reason'}</dt>
                        <dd className="text-[#172B29] text-right">
                          {licence.archivedReason || (lang === 'hi' ? 'उपलब्ध नहीं' : 'Not provided')}
                        </dd>
                      </div>
                      <div className="py-2 flex items-center justify-between gap-4">
                        <dt className="text-[#657572]">
                          {lang === 'hi' ? 'अपडेट किया गया' : 'Updated By'}
                        </dt>
                        <dd className="text-[#172B29]">
                          {licence.archivedBy || licence.updatedBy}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="pt-3 border-t border-[#E2E9E6] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {licence.hasDocument && (
                        <button
                          type="button"
                          onClick={() => openViewDrawer(licence)}
                          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29]"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#007D69]" />
                          <span>{lang === 'hi' ? 'दस्तावेज़ देखें' : 'View Document'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openViewDrawer(licence)}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#536563]"
                      >
                        <span>{lang === 'hi' ? 'विवरण देखें' : 'View Details'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={restoringId === licence.id}
                      onClick={() => handleRestore(licence)}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#007D69]/30 bg-[#E5F6F1] hover:bg-[#D7F5E9] text-xs font-semibold text-[#007D69] disabled:opacity-50"
                    >
                      {restoringId === licence.id ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ArchiveRestore className="w-3.5 h-3.5" />
                      )}
                      <span>{lang === 'hi' ? 'रिकॉर्ड पुनर्स्थापित करें' : 'Restore Record'}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </AdminPageContainer>

      <DrugLicenceDrawer
        open={drawerOpen}
        mode={drawerMode}
        licence={selectedLicence}
        defaultHolderName={defaultHolderName}
        existingCurrentNumbers={currentLicences.map((l) => ({
          id: l.id,
          licenceNumber: l.licenceNumber,
        }))}
        lang={lang}
        saving={saving}
        uploadingDoc={uploadingDoc}
        serverError={drawerError}
        onClose={() => setDrawerOpen(false)}
        onSwitchToEdit={() => setDrawerMode('edit')}
        onSubmit={handleSaveLicence}
        onUploadDocument={handleUploadDocument}
      />

      <MoveToPreviousModal
        licence={moveTarget}
        lang={lang}
        submitting={moving}
        lastLicenceWarning={lastLicenceWarning}
        onClose={() => {
          setMoveTarget(null);
          setLastLicenceWarning(null);
        }}
        onConfirm={handleMoveToPrevious}
      />
    </AdminShell>
  );
}
