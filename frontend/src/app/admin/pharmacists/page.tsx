'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { useQueryClient } from '@tanstack/react-query';
import {
  Camera,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  UserCheck,
  UserRound,
  X,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { AdminPageContainer } from '@/components/admin/AdminUI';
import { MarkFormerModal } from '@/components/admin/MarkFormerModal';
import {
  PharmacistDrawer,
  PharmacistFormPayload,
} from '@/components/admin/PharmacistDrawer';
import { formatAdminDate } from '@/components/admin/licenceConstants';
import { getScheduledDutyStatus } from '@/components/admin/pharmacistConstants';
import { apiFetch } from '@/lib/api';
import { adminKeys, useAdminContext } from '@/lib/adminQuery';
import { AdminPharmacistItem } from '@/types/api';

interface PharmacistsResponse {
  items: AdminPharmacistItem[];
  suggestedCouncil?: string;
  storeOpeningHours?: {
    openingHours?: string;
    schedule?: Record<string, unknown> | null;
  };
}

export default function AdminPharmacistsPage() {
  const ctx = useAdminContext();
  const lang = ctx?.lang || 'en';
  const user = ctx?.user || null;
  const queryClient = useQueryClient();

  const [pharmacists, setPharmacists] = useState<AdminPharmacistItem[]>([]);
  const [suggestedCouncil, setSuggestedCouncil] = useState('Uttar Pradesh Pharmacy Council');
  const [storeOpeningHours, setStoreOpeningHours] = useState<PharmacistsResponse['storeOpeningHours'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'current' | 'former'>('current');

  // Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'add' | 'edit' | 'view'>('add');
  const [selectedPharmacist, setSelectedPharmacist] = useState<AdminPharmacistItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  // Photo & Certificate upload states
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoProgress, setPhotoProgress] = useState(0);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [uploadingCert, setUploadingCert] = useState(false);

  // Photo Preview Lightbox
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; name: string } | null>(null);

  // Mark as Former Modal
  const [formerTarget, setFormerTarget] = useState<AdminPharmacistItem | null>(null);
  const [markingFormer, setMarkingFormer] = useState(false);
  const [lastPharmacistWarning, setLastPharmacistWarning] = useState<string | null>(null);

  // Menus & Reappoint
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [reappointingId, setReappointingId] = useState<string | null>(null);

  // 3-second Toast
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

  const loadAll = useCallback(async () => {
    const res = await apiFetch<PharmacistsResponse>('/admin/pharmacists');
    if (res.ok && res.data) {
      setPharmacists(res.data.items);
      if (res.data.suggestedCouncil) setSuggestedCouncil(res.data.suggestedCouncil);
      if (res.data.storeOpeningHours) setStoreOpeningHours(res.data.storeOpeningHours);
      setSelectedPharmacist((prev) =>
        prev ? res.data!.items.find((i) => i.id === prev.id) || prev : null
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void loadAll();
    });
  }, [loadAll]);

  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [openMenuId]);

  const currentPharmacists = useMemo(
    () => pharmacists.filter((p) => p.appointmentStatus !== 'archived'),
    [pharmacists]
  );
  const formerPharmacists = useMemo(
    () => pharmacists.filter((p) => p.appointmentStatus === 'archived'),
    [pharmacists]
  );

  const invalidateRelated = () => {
    queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
  };

  const openAddDrawer = () => {
    setDrawerError(null);
    setPhotoError(null);
    setSelectedPharmacist(null);
    setDrawerMode('add');
    setDrawerOpen(true);
  };

  const openEditDrawer = (p: AdminPharmacistItem) => {
    setDrawerError(null);
    setPhotoError(null);
    setSelectedPharmacist(p);
    setDrawerMode('edit');
    setDrawerOpen(true);
    setOpenMenuId(null);
  };

  const openViewDrawer = (p: AdminPharmacistItem) => {
    setDrawerError(null);
    setSelectedPharmacist(p);
    setDrawerMode('view');
    setDrawerOpen(true);
    setOpenMenuId(null);
  };

  const handleSave = async (payload: PharmacistFormPayload) => {
    setSaving(true);
    setDrawerError(null);

    const body = {
      name: payload.name.trim(),
      qualification: payload.qualification.trim(),
      registrationNumber: payload.registrationNumber.trim(),
      registrationCouncil: payload.registrationCouncil.trim(),
      appointmentStatus: payload.appointmentStatus,
      appointedDate: payload.appointedDate || null,
      dutySchedule: payload.dutySchedule,
      registrationIssueDate: payload.registrationIssueDate || null,
      registrationRenewalDate: payload.registrationRenewalDate || null,
      internalNotes: payload.internalNotes.trim(),
    };

    const isEdit = drawerMode === 'edit' && selectedPharmacist;
    const res = await apiFetch<{ id: string; item?: AdminPharmacistItem }>(
      isEdit ? `/admin/pharmacists/${selectedPharmacist.id}` : '/admin/pharmacists',
      { method: isEdit ? 'PUT' : 'POST', body: JSON.stringify(body) }
    );
    setSaving(false);

    if (!res.ok) {
      setDrawerError(
        res.error?.message ||
          (lang === 'hi' ? 'फार्मासिस्ट सहेजने में त्रुटि हुई।' : 'Failed to save pharmacist.')
      );
      return;
    }

    await loadAll();
    invalidateRelated();

    if (!isEdit && res.data?.item) {
      setSelectedPharmacist(res.data.item);
      setDrawerMode('edit');
      showToast(
        'success',
        lang === 'hi'
          ? 'फार्मासिस्ट सहेजे गए। अब आप पोर्ट्रेट फोटो और प्रमाणपत्र अपलोड कर सकते हैं।'
          : 'Pharmacist saved. You can now upload their portrait photo and certificate.'
      );
    } else {
      setDrawerOpen(false);
      showToast(
        'success',
        lang === 'hi' ? 'फार्मासिस्ट विवरण अपडेट हो गए।' : 'Pharmacist details updated.'
      );
    }
  };

  const handleUploadPhoto = async (pharmacistId: string, file: File) => {
    setUploadingPhoto(true);
    setPhotoProgress(30);
    setPhotoError(null);
    const fd = new FormData();
    fd.append('file', file);
    const res = await apiFetch<{ photoUrl: string }>(
      `/admin/pharmacists/${pharmacistId}/photo`,
      { method: 'POST', body: fd }
    );
    setPhotoProgress(100);
    setUploadingPhoto(false);

    if (!res.ok) {
      setPhotoError(res.error?.message || 'Photo upload failed');
      return;
    }

    await loadAll();
    invalidateRelated();
    showToast(
      'success',
      lang === 'hi' ? 'फार्मासिस्ट की फोटो अपडेट हो गई।' : 'Pharmacist photograph updated.'
    );
  };

  const handleRemovePhoto = async (pharmacistId: string) => {
    setUploadingPhoto(true);
    const res = await apiFetch(`/admin/pharmacists/${pharmacistId}/photo`, {
      method: 'DELETE',
    });
    setUploadingPhoto(false);
    if (!res.ok) {
      showToast('error', res.error?.message || 'Unable to remove photo');
      return;
    }
    await loadAll();
    invalidateRelated();
    showToast('success', lang === 'hi' ? 'फ़ोटो हटा दी गई।' : 'Photograph removed.');
  };

  const handleUploadCertificate = async (pharmacistId: string, file: File) => {
    setUploadingCert(true);
    const fd = new FormData();
    fd.append('file', file);
    const res = await apiFetch(`/admin/pharmacists/${pharmacistId}/certificate`, {
      method: 'POST',
      body: fd,
    });
    setUploadingCert(false);

    if (!res.ok) {
      showToast('error', res.error?.message || 'Certificate upload failed');
      return;
    }
    await loadAll();
    invalidateRelated();
    showToast(
      'success',
      lang === 'hi' ? 'पंजीकरण प्रमाणपत्र सुरक्षित रूप से अपलोड हो गया।' : 'Registration certificate uploaded securely.'
    );
  };

  const handleMarkFormer = async ({
    lastWorkingDate,
    reason,
    confirmLastPharmacist,
  }: {
    lastWorkingDate: string;
    reason: string;
    confirmLastPharmacist: boolean;
  }) => {
    if (!formerTarget) return;
    setMarkingFormer(true);
    const res = await apiFetch(`/admin/pharmacists/${formerTarget.id}/mark-former`, {
      method: 'POST',
      body: JSON.stringify({ lastWorkingDate, reason, confirmLastPharmacist }),
    });
    setMarkingFormer(false);

    if (!res.ok) {
      if (res.error?.code === 'LAST_PUBLIC_PHARMACIST') {
        setLastPharmacistWarning(res.error.message);
        return;
      }
      showToast('error', res.error?.message || 'Unable to update pharmacist');
      return;
    }

    setFormerTarget(null);
    setLastPharmacistWarning(null);
    await loadAll();
    invalidateRelated();
    showToast(
      'success',
      lang === 'hi'
        ? 'फार्मासिस्ट को पूर्व फार्मासिस्ट सूची में स्थानांतरित किया गया।'
        : 'Pharmacist moved to Former Pharmacists.'
    );
  };

  const handleReappoint = async (p: AdminPharmacistItem) => {
    setReappointingId(p.id);
    const res = await apiFetch(`/admin/pharmacists/${p.id}/reappoint`, { method: 'POST' });
    setReappointingId(null);

    if (!res.ok) {
      showToast('error', res.error?.message || 'Unable to reappoint pharmacist');
      return;
    }
    await loadAll();
    invalidateRelated();
    setActiveTab('current');
    showToast(
      'success',
      lang === 'hi' ? 'फार्मासिस्ट पुनः नियुक्त किए गए।' : 'Pharmacist reappointed.'
    );
  };

  const canManage = Boolean(user);

  return (
    <AdminShell title={lang === 'hi' ? 'फार्मासिस्ट' : 'Pharmacists'}>
      <AdminPageContainer variant="full" className="space-y-5">
        {/* 3-second Toast */}
        {toast && (
          <div
            role="status"
            className={`fixed top-5 right-5 z-[60] max-w-sm rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${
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
                  : 'text-[#536563] hover:text-[#172E2B]'
              }`}
            >
              <span>{lang === 'hi' ? 'वर्तमान फार्मासिस्ट' : 'Current Pharmacists'}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs ${
                  activeTab === 'current'
                    ? 'bg-[#007D69] text-white'
                    : 'bg-[#F5F7F8] text-[#536563]'
                }`}
              >
                {currentPharmacists.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'former'}
              onClick={() => setActiveTab('former')}
              className={`h-9 px-4 rounded-lg text-sm font-semibold transition-all duration-150 flex items-center gap-2 ${
                activeTab === 'former'
                  ? 'bg-[#E5F6F1] text-[#007D69]'
                  : 'text-[#536563] hover:text-[#172E2B]'
              }`}
            >
              <span>{lang === 'hi' ? 'पूर्व फार्मासिस्ट' : 'Former Pharmacists'}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-xs ${
                  activeTab === 'former'
                    ? 'bg-[#007D69] text-white'
                    : 'bg-[#F5F7F8] text-[#536563]'
                }`}
              >
                {formerPharmacists.length}
              </span>
            </button>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={openAddDrawer}
              className="inline-flex items-center gap-2 h-[44px] px-4 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold shadow-sm transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === 'hi' ? 'फार्मासिस्ट जोड़ें' : 'Add Pharmacist'}</span>
            </button>
          )}
        </div>

        {/* Loading Skeletons */}
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="bg-white border border-[#E2E9E6] rounded-[16px] p-6 flex gap-5 animate-pulse"
              >
                <div className="w-[128px] h-[160px] rounded-[14px] bg-slate-200 shrink-0" />
                <div className="flex-1 space-y-3">
                  <div className="h-5 w-44 bg-slate-200 rounded" />
                  <div className="h-4 w-full bg-slate-100 rounded" />
                  <div className="h-4 w-5/6 bg-slate-100 rounded" />
                  <div className="h-4 w-4/6 bg-slate-100 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : activeTab === 'current' ? (
          currentPharmacists.length === 0 ? (
            <div className="bg-white border border-[#E2E9E6] rounded-[16px] p-10 text-center space-y-3">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-[#E5F6F1] text-[#007D69] flex items-center justify-center">
                <UserRound className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-[#172E2B]">
                {lang === 'hi' ? 'कोई वर्तमान फार्मासिस्ट नहीं' : 'No current pharmacists added yet'}
              </h3>
              <p className="text-sm text-[#657572] max-w-md mx-auto">
                {lang === 'hi'
                  ? 'अपने पंजीकृत फार्मासिस्ट जोड़ें ताकि उनके विवरण और पोर्ट्रेट स्टोर जानकारी पृष्ठ पर दिखें।'
                  : 'Add your registered pharmacists with their portrait and duty schedule for public Store Info display.'}
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={openAddDrawer}
                  className="inline-flex items-center gap-2 h-[44px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  <span>{lang === 'hi' ? 'फार्मासिस्ट जोड़ें' : 'Add Pharmacist'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {currentPharmacists.map((p) => {
                const dutyStatus = getScheduledDutyStatus(p.dutySchedule);
                const menuOpen = openMenuId === p.id;
                const isActive = p.appointmentStatus === 'active';

                return (
                  <article
                    key={p.id}
                    className="bg-white border border-[#E2E9E6] rounded-[16px] p-6 shadow-[0_1px_2px_rgba(16,59,53,0.04)] flex flex-col justify-between gap-5"
                  >
                    <div className="flex flex-col sm:flex-row gap-5">
                      {/* LEFT SIDE: 128x160 4:5 Portrait */}
                      <div className="shrink-0">
                        {p.photoUrl ? (
                          <button
                            type="button"
                            onClick={() => setPreviewPhoto({ url: p.photoUrl!, name: p.name })}
                            className="group relative block w-[128px] h-[160px] rounded-[14px] overflow-hidden border border-[#E2E9E6] focus:outline-none focus:ring-2 focus:ring-[#007D69]"
                            title={lang === 'hi' ? 'बड़ा देखने के लिए क्लिक करें' : 'Click to preview photo'}
                          >
                            <Image
                              src={p.photoUrl}
                              alt={p.name}
                              width={128}
                              height={160}
                              unoptimized
                              className="w-full h-full object-cover object-top transition-transform duration-150 group-hover:scale-[1.02]"
                            />
                          </button>
                        ) : (
                          <div className="w-[128px] h-[160px] rounded-[14px] border border-dashed border-[#CBD8D3] bg-[#F6F8F9] flex flex-col items-center justify-center gap-2 p-3 text-center">
                            <div className="w-10 h-10 rounded-full bg-[#E5F6F1] text-[#007D69] flex items-center justify-center text-sm font-bold">
                              {p.name.slice(0, 2).toUpperCase()}
                            </div>
                            <button
                              type="button"
                              onClick={() => openEditDrawer(p)}
                              className="text-[11px] font-semibold text-[#007D69] hover:underline"
                            >
                              {lang === 'hi' ? 'फोटो अपलोड करें' : 'Upload Photo'}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* RIGHT SIDE: Name, Status Badges, Aligned Details */}
                      <div className="flex-1 min-w-0 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1.5">
                            <h3 className="text-[19px] sm:text-[20px] font-semibold text-[#172E2B] leading-tight">
                              {p.name}
                            </h3>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                                  isActive
                                    ? 'bg-[#E5F6F1] text-[#007D69] border-[#BBE5D8]'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              >
                                {isActive
                                  ? lang === 'hi'
                                    ? 'वर्तमान'
                                    : 'Current'
                                  : lang === 'hi'
                                    ? 'निष्क्रिय'
                                    : 'Inactive'}
                              </span>

                              {dutyStatus && (
                                <span
                                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${dutyStatus.badgeClass}`}
                                >
                                  {lang === 'hi' ? dutyStatus.hi : dutyStatus.en}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <dl className="space-y-1.5 text-[14px]">
                          <div className="grid grid-cols-[120px_1fr] gap-2">
                            <dt className="text-[13px] text-[#657572]">
                              {lang === 'hi' ? 'योग्यता' : 'Qualification'}
                            </dt>
                            <dd className="font-medium text-[#172E2B]">{p.qualification}</dd>
                          </div>
                          <div className="grid grid-cols-[120px_1fr] gap-2">
                            <dt className="text-[13px] text-[#657572]">
                              {lang === 'hi' ? 'पंजीकरण संख्या' : 'Registration No.'}
                            </dt>
                            <dd className="font-mono font-semibold text-[#172E2B] select-all break-all">
                              {p.registrationNumber}
                            </dd>
                          </div>
                          <div className="grid grid-cols-[120px_1fr] gap-2">
                            <dt className="text-[13px] text-[#657572]">
                              {lang === 'hi' ? 'परिषद' : 'Council'}
                            </dt>
                            <dd className="text-[#172E2B]">
                              {p.registrationCouncil ||
                                (lang === 'hi' ? 'उपलब्ध नहीं' : 'Not provided')}
                            </dd>
                          </div>
                          <div className="grid grid-cols-[120px_1fr] gap-2">
                            <dt className="text-[13px] text-[#657572]">
                              {lang === 'hi' ? 'ड्यूटी समय' : 'Duty Hours'}
                            </dt>
                            <dd className="text-[#172E2B]">
                              {p.dutyHours || (lang === 'hi' ? 'निर्धारित नहीं' : 'Not set')}
                            </dd>
                          </div>
                          {p.appointedDate && (
                            <div className="grid grid-cols-[120px_1fr] gap-2">
                              <dt className="text-[13px] text-[#657572]">
                                {lang === 'hi' ? 'कार्यग्रहण तिथि' : 'Joining Date'}
                              </dt>
                              <dd className="text-[#172E2B]">
                                {formatAdminDate(p.appointedDate, lang)}
                              </dd>
                            </div>
                          )}
                        </dl>
                      </div>
                    </div>

                    {/* Card Footer */}
                    <div className="pt-3 border-t border-[#E2E9E6] flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditDrawer(p)}
                          className="inline-flex items-center gap-1.5 h-[40px] px-3.5 rounded-xl border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172E2B] transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5 text-[#007D69]" />
                          <span>{lang === 'hi' ? 'विवरण संपादित करें' : 'Edit Details'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditDrawer(p)}
                          className="inline-flex items-center gap-1.5 h-[40px] px-3.5 rounded-xl border border-[#007D69]/30 bg-[#E5F6F1] hover:bg-[#D7F5E9] text-xs font-semibold text-[#007D69] transition-colors"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>{lang === 'hi' ? 'फोटो बदलें' : 'Change Photo'}</span>
                        </button>
                      </div>

                      {/* Three-dot Menu */}
                      <div className="relative" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          aria-label="More actions"
                          onClick={() => setOpenMenuId(menuOpen ? null : p.id)}
                          className="w-10 h-10 rounded-xl border border-[#E2E9E6] hover:bg-[#F5F7F8] flex items-center justify-center text-[#536563]"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {menuOpen && (
                          <div className="absolute right-0 bottom-12 w-56 rounded-xl border border-[#E2E9E6] bg-white shadow-lg py-1.5 z-30 text-sm">
                            <button
                              type="button"
                              onClick={() => openViewDrawer(p)}
                              className="w-full px-3.5 py-2 text-left text-[#172E2B] hover:bg-[#F5FAF8]"
                            >
                              {lang === 'hi' ? 'पूरी प्रोफ़ाइल देखें' : 'View Full Profile'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditDrawer(p)}
                              className="w-full px-3.5 py-2 text-left text-[#172E2B] hover:bg-[#F5FAF8]"
                            >
                              {lang === 'hi' ? 'विवरण संपादित करें' : 'Edit Details'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditDrawer(p)}
                              className="w-full px-3.5 py-2 text-left text-[#172E2B] hover:bg-[#F5FAF8]"
                            >
                              {lang === 'hi' ? 'प्रमाणपत्र प्रबंधित करें' : 'Manage Certificate'}
                            </button>
                            <div className="border-t border-[#E2E9E6] my-1" />
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setLastPharmacistWarning(null);
                                setFormerTarget(p);
                              }}
                              className="w-full px-3.5 py-2 text-left text-[#B33D3D] hover:bg-red-50 font-medium"
                            >
                              {lang === 'hi'
                                ? 'पूर्व फार्मासिस्ट के रूप में चिह्नित करें'
                                : 'Mark as Former Pharmacist'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : formerPharmacists.length === 0 ? (
          <div className="bg-white border border-[#E2E9E6] rounded-[16px] p-10 text-center space-y-2">
            <h3 className="text-base font-bold text-[#172E2B]">
              {lang === 'hi' ? 'कोई पूर्व फार्मासिस्ट रिकॉर्ड नहीं' : 'No former pharmacist records'}
            </h3>
            <p className="text-sm text-[#657572]">
              {lang === 'hi'
                ? 'स्टोर छोड़ने वाले फार्मासिस्ट का इतिहास यहाँ सुरक्षित रखा जाता है।'
                : 'Pharmacists who have left the store are preserved here with their service history.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {formerPharmacists.map((p) => (
              <article
                key={p.id}
                className="bg-white border border-[#E2E9E6] rounded-[16px] p-6 flex flex-col justify-between gap-4"
              >
                <div className="flex gap-4">
                  {p.photoUrl ? (
                    <Image
                      src={p.photoUrl}
                      alt={p.name}
                      width={96}
                      height={120}
                      unoptimized
                      className="w-[96px] h-[120px] rounded-[12px] object-cover object-top border border-[#E2E9E6] shrink-0"
                    />
                  ) : (
                    <div className="w-[96px] h-[120px] rounded-[12px] bg-slate-100 text-slate-600 flex items-center justify-center font-bold shrink-0">
                      {p.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="flex-1 min-w-0 space-y-1.5 text-sm">
                    <h3 className="text-[18px] font-semibold text-[#172E2B]">{p.name}</h3>
                    <p className="font-mono text-xs font-semibold text-[#536563]">
                      {p.registrationNumber}
                    </p>
                    <p className="text-xs text-[#657572]">
                      {lang === 'hi' ? 'कार्यग्रहण:' : 'Joined:'}{' '}
                      {formatAdminDate(p.appointedDate, lang)}
                    </p>
                    <p className="text-xs text-[#657572]">
                      {lang === 'hi' ? 'अंतिम कार्य दिवस:' : 'Last working date:'}{' '}
                      {formatAdminDate(p.leftDate || p.updatedAt, lang)}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#E2E9E6] flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openViewDrawer(p)}
                    className="h-9 px-3.5 rounded-lg border border-[#E2E9E6] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172E2B]"
                  >
                    {lang === 'hi' ? 'विवरण देखें' : 'View Details'}
                  </button>

                  <button
                    type="button"
                    disabled={reappointingId === p.id}
                    onClick={() => handleReappoint(p)}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#007D69]/30 bg-[#E5F6F1] hover:bg-[#D7F5E9] text-xs font-semibold text-[#007D69] disabled:opacity-50"
                  >
                    {reappointingId === p.id ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UserCheck className="w-3.5 h-3.5" />
                    )}
                    <span>{lang === 'hi' ? 'पुनः नियुक्त करें' : 'Reappoint Pharmacist'}</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </AdminPageContainer>

      {/* Photo Preview Lightbox */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-[70] bg-black/65 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="bg-white rounded-2xl p-3 max-w-md w-full shadow-2xl space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1">
              <p className="text-sm font-bold text-[#172E2B]">{previewPhoto.name}</p>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="w-8 h-8 rounded-lg border border-[#E2E9E6] flex items-center justify-center text-[#536563]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <Image
              src={previewPhoto.url}
              alt={previewPhoto.name}
              width={480}
              height={600}
              unoptimized
              className="w-full aspect-[4/5] object-cover object-top rounded-xl"
            />
          </div>
        </div>
      )}

      <PharmacistDrawer
        open={drawerOpen}
        mode={drawerMode}
        pharmacist={selectedPharmacist}
        suggestedCouncil={suggestedCouncil}
        storeOpeningHours={storeOpeningHours || null}
        existingCurrentRegs={currentPharmacists.map((p) => ({
          id: p.id,
          registrationNumber: p.registrationNumber,
          registrationCouncil: p.registrationCouncil,
        }))}
        lang={lang}
        saving={saving}
        uploadingPhoto={uploadingPhoto}
        photoProgress={photoProgress}
        photoError={photoError}
        uploadingCert={uploadingCert}
        serverError={drawerError}
        onClose={() => setDrawerOpen(false)}
        onSwitchToEdit={() => setDrawerMode('edit')}
        onSubmit={handleSave}
        onUploadPhoto={handleUploadPhoto}
        onRemovePhoto={handleRemovePhoto}
        onUploadCertificate={handleUploadCertificate}
      />

      <MarkFormerModal
        pharmacist={formerTarget}
        lang={lang}
        submitting={markingFormer}
        lastPharmacistWarning={lastPharmacistWarning}
        onClose={() => {
          setFormerTarget(null);
          setLastPharmacistWarning(null);
        }}
        onConfirm={handleMarkFormer}
      />
    </AdminShell>
  );
}
