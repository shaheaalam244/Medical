'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Clock,
  Crosshair,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  Navigation,
  Phone,
  Plus,
  RefreshCw,
  Store,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { adminKeys, useAdminContext } from '@/lib/adminQuery';
import { computeIstOpenStatus } from '@/lib/hours';
import {
  AdminCard,
  AdminPageContainer,
  FormField,
  LoadingSkeleton,
  SelectInput,
  StatusBadge,
  TextAreaInput,
  TextInput,
} from '@/components/admin/AdminUI';
import { ImageUploadPreview } from '@/components/admin/ImageUploadPreview';

const StoreMapPicker = dynamic(() => import('@/components/admin/StoreMapPicker'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[300px] rounded-[14px] bg-[#F5F7F8] border border-[#E3E9E7] flex items-center justify-center text-xs text-[#657572]">
      Loading interactive map...
    </div>
  ),
});

const DAYS = [
  { key: 'monday', label: 'Monday', short: 'Mon', hi: 'सोमवार' },
  { key: 'tuesday', label: 'Tuesday', short: 'Tue', hi: 'मंगलवार' },
  { key: 'wednesday', label: 'Wednesday', short: 'Wed', hi: 'बुधवार' },
  { key: 'thursday', label: 'Thursday', short: 'Thu', hi: 'गुरुवार' },
  { key: 'friday', label: 'Friday', short: 'Fri', hi: 'शुक्रवार' },
  { key: 'saturday', label: 'Saturday', short: 'Sat', hi: 'शनिवार' },
  { key: 'sunday', label: 'Sunday', short: 'Sun', hi: 'रविवार' },
] as const;

type DayKey = (typeof DAYS)[number]['key'];
type TabKey = 'details' | 'location' | 'hours' | 'media';

interface DaySchedule {
  open: string;
  close: string;
  closed: boolean;
}

interface StoreProfileData {
  storeName: string;
  storeNameHi: string;
  ownerName: string;
  licenceHolderName: string;
  businessType: 'retail' | 'hospital';
  licensedAddress: string;
  licensedAddressHi: string;
  locality: string;
  city: string;
  district: string;
  stateName: string;
  pinCode: string;
  landmark: string;
  phone: string;
  altPhone: string;
  whatsappNumber: string;
  email: string;
  latitude: string;
  longitude: string;
  location?: {
    latitude: number | null;
    longitude: number | null;
    accuracy: number | null;
    source: 'gps' | 'manual';
    confirmed: boolean;
    updatedAt: string | null;
  };
  openingHours: string;
  openingHoursHi: string;
  openTime24: string;
  closeTime24: string;
  is24Hours: boolean;
  weeklyHolidays: string;
  specialClosures: string;
  structuredHours: Record<DayKey, DaySchedule>;
  logoUrl: string | null;
  storePhotoUrl: string | null;
  interiorPhotoUrl: string | null;
}

function format12h(t24: string): string {
  const [hStr, mStr] = t24.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return t24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function StoreProfileClient() {
  const ctx = useAdminContext();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const rawTab = searchParams.get('tab');
  const activeTab: TabKey =
    rawTab === 'location' || rawTab === 'hours' || rawTab === 'media' ? rawTab : 'details';

  const setTab = (next: TabKey) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'details') params.delete('tab');
    else params.set('tab', next);
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [form, setForm] = useState<StoreProfileData | null>(null);
  const [initialSnapshot, setInitialSnapshot] = useState<string>('');
  const [sameOwnerAndHolder, setSameOwnerAndHolder] = useState(false);
  const [sameWhatsapp, setSameWhatsapp] = useState(false);
  const [showAltPhone, setShowAltPhone] = useState(false);
  const [showExtraAddress, setShowExtraAddress] = useState(false);

  // Hours mode: 'same' | 'custom' | '24h'
  const [hoursMode, setHoursMode] = useState<'same' | 'custom' | '24h'>('same');
  const [tempClosed, setTempClosed] = useState(false);

  // GPS & Map state
  const [gpsStatus, setGpsStatus] = useState<
    'idle' | 'detecting' | 'detected' | 'denied' | 'unavailable' | 'timeout' | 'low_accuracy'
  >('idle');
  const [mapOpen, setMapOpen] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapTimedOut, setMapTimedOut] = useState(false);
  const [mapRetryKey, setMapRetryKey] = useState(0);
  const [pendingPin, setPendingPin] = useState<{
    lat: number;
    lng: number;
    accuracy: number | null;
    source: 'gps' | 'manual';
  } | null>(null);
  const [confirmingPin, setConfirmingPin] = useState(false);
  const [addressSuggestion, setAddressSuggestion] = useState<{
    area: string;
    city: string;
    district: string;
    stateName: string;
    pinCode: string;
  } | null>(null);

  // Image upload progress state
  const [uploadingKind, setUploadingKind] = useState<string | null>(null);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    ctx?.setHasUnsavedChanges(dirty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty]);

  const loadSettings = async () => {
    setLoading(true);
    const res = await apiFetch<StoreProfileData>('/admin/settings');
    if (res.ok && res.data) {
      const d = res.data;
      setForm(d);
      setInitialSnapshot(JSON.stringify(d));
      setSameOwnerAndHolder(Boolean(d.ownerName && d.ownerName === d.licenceHolderName));
      setSameWhatsapp(Boolean(d.phone && d.whatsappNumber === d.phone));
      setShowAltPhone(Boolean(d.altPhone));
      setTempClosed(Boolean(d.specialClosures));
      if (d.is24Hours) setHoursMode('24h');
      else setHoursMode('same');

      if (d.location?.confirmed && d.location.latitude && d.location.longitude) {
        setPendingPin({
          lat: d.location.latitude,
          lng: d.location.longitude,
          accuracy: d.location.accuracy,
          source: d.location.source,
        });
        setMapOpen(true);
      } else if (d.latitude && d.longitude && !Number.isNaN(Number(d.latitude)) && !Number.isNaN(Number(d.longitude))) {
        setPendingPin({
          lat: Number(d.latitude),
          lng: Number(d.longitude),
          accuracy: null,
          source: 'manual',
        });
        setMapOpen(true);
      }
      setDirty(false);
    }
    setLoading(false);
  };

  useEffect(() => {
    queueMicrotask(() => {
      void loadSettings();
    });
  }, []);

  const updateField = <K extends keyof StoreProfileData>(k: K, v: StoreProfileData[K]) => {
    setForm((prev) => (prev ? { ...prev, [k]: v } : prev));
    setDirty(true);
  };

  const syncHoursText = (
    mode: 'same' | 'custom' | '24h',
    open24: string,
    close24: string,
    structured: Record<DayKey, DaySchedule>,
    holidays: string
  ) => {
    let en = '';
    let hi = '';
    if (mode === '24h') {
      en = 'Open 24 hours';
      hi = '24 घंटे खुला';
    } else if (mode === 'same') {
      const offList = holidays
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const timeRange = `${format12h(open24)} – ${format12h(close24)}`;
      en = offList.length > 0 ? `${timeRange} (Closed: ${offList.join(', ')})` : `Daily, ${timeRange}`;
      hi = offList.length > 0 ? `${timeRange} (बंद: ${offList.join(', ')})` : `प्रतिदिन, ${timeRange}`;
    } else {
      const openDays = DAYS.filter((d) => !structured[d.key]?.closed);
      if (openDays.length === 0) {
        en = 'Closed';
        hi = 'बंद';
      } else {
        const first = structured[openDays[0].key];
        en = `${format12h(first.open)} – ${format12h(first.close)} (${openDays.length} days/week)`;
        hi = `${format12h(first.open)} – ${format12h(first.close)}`;
      }
    }
    setForm((prev) =>
      prev
        ? {
            ...prev,
            is24Hours: mode === '24h',
            openTime24: open24,
            closeTime24: close24,
            structuredHours: structured,
            weeklyHolidays: holidays,
            openingHours: en,
            openingHoursHi: hi,
          }
        : prev
    );
    setDirty(true);
  };

  const handleSave = async () => {
    if (!form) return;
    if (!form.storeName.trim()) {
      showToast('err', 'Store Name (English) is required.');
      return;
    }
    if (form.pinCode && !/^\d{6}$/.test(form.pinCode.trim())) {
      showToast('err', 'Please enter a valid 6-digit Indian PIN code.');
      return;
    }
    setSaving(true);
    const res = await apiFetch('/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(form),
    });
    setSaving(false);
    if (!res.ok) {
      showToast('err', res.error?.message || 'Failed to save store profile.');
      return;
    }
    setInitialSnapshot(JSON.stringify(form));
    setDirty(false);
    showToast('ok', 'Store profile saved successfully.');
    queryClient.invalidateQueries({ queryKey: adminKeys.brand() });
    queryClient.invalidateQueries({ queryKey: adminKeys.settings() });
    queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
  };

  const handleDiscard = () => {
    if (!initialSnapshot) return;
    const parsed = JSON.parse(initialSnapshot) as StoreProfileData;
    setForm(parsed);
    setDirty(false);
    showToast('ok', 'Unsaved changes discarded.');
  };

  const fetchReverseGeocode = async (lat: number, lng: number) => {
    const res = await apiFetch<{
      suggestion: {
        area: string;
        city: string;
        district: string;
        stateName: string;
        pinCode: string;
      } | null;
    }>(`/admin/settings/reverse-geocode?lat=${lat}&lng=${lng}`);
    if (res.ok && res.data?.suggestion) {
      setAddressSuggestion(res.data.suggestion);
    }
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('unavailable');
      return;
    }
    setGpsStatus('detecting');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = pos.coords.accuracy;
        setPendingPin({ lat, lng, accuracy: acc, source: 'gps' });
        setMapReady(false);
        setMapTimedOut(false);
        setMapOpen(true);
        setGpsStatus(acc > 50 ? 'low_accuracy' : 'detected');
        fetchReverseGeocode(lat, lng);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) setGpsStatus('denied');
        else if (err.code === err.TIMEOUT) setGpsStatus('timeout');
        else setGpsStatus('unavailable');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleChooseOnMap = () => {
    const defaultLat = pendingPin?.lat || (form?.latitude ? Number(form.latitude) : 26.8467);
    const defaultLng = pendingPin?.lng || (form?.longitude ? Number(form.longitude) : 80.9462);
    setPendingPin({ lat: defaultLat, lng: defaultLng, accuracy: null, source: 'manual' });
    setMapOpen(true);
  };

  const handleConfirmLocation = async () => {
    if (!pendingPin) return;
    setConfirmingPin(true);
    const res = await apiFetch<{
      location: StoreProfileData['location'];
      latitude: string;
      longitude: string;
    }>('/admin/settings/location', {
      method: 'POST',
      body: JSON.stringify({
        latitude: pendingPin.lat,
        longitude: pendingPin.lng,
        accuracy: pendingPin.accuracy,
        source: pendingPin.source,
        confirmed: true,
      }),
    });
    setConfirmingPin(false);
    if (!res.ok || !res.data) {
      showToast('err', res.error?.message || 'Failed to confirm store location.');
      return;
    }
    setForm((prev) =>
      prev
        ? {
            ...prev,
            latitude: res.data!.latitude,
            longitude: res.data!.longitude,
            location: res.data!.location,
          }
        : prev
    );
    showToast('ok', 'Store location confirmed and published to customer directions.');
    queryClient.invalidateQueries({ queryKey: adminKeys.settings() });
  };

  const handleImageUpload = async (
    kind: 'logo' | 'store-photo' | 'interior-photo',
    file: File
  ) => {
    setUploadingKind(kind);
    const fd = new FormData();
    fd.append('file', file);
    const endpoint =
      kind === 'store-photo' ? '/admin/settings/photo' : `/admin/settings/${kind}`;
    const res = await apiFetch<{
      url?: string;
      logoUrl?: string;
      storePhotoUrl?: string;
      interiorPhotoUrl?: string;
    }>(endpoint, {
      method: 'POST',
      body: fd,
    });
    setUploadingKind(null);
    const uploadedUrl =
      res.data?.url || res.data?.logoUrl || res.data?.storePhotoUrl || res.data?.interiorPhotoUrl;
    if (!res.ok || !uploadedUrl) {
      showToast('err', res.error?.message || 'Image upload failed.');
      return;
    }
    const fieldKey =
      kind === 'logo' ? 'logoUrl' : kind === 'store-photo' ? 'storePhotoUrl' : 'interiorPhotoUrl';
    setForm((prev) => (prev ? { ...prev, [fieldKey]: uploadedUrl } : prev));
    setInitialSnapshot((prevSnap) => {
      if (!prevSnap) return prevSnap;
      try {
        const parsed = JSON.parse(prevSnap) as StoreProfileData;
        return JSON.stringify({ ...parsed, [fieldKey]: uploadedUrl });
      } catch {
        return prevSnap;
      }
    });
    queryClient.invalidateQueries({ queryKey: adminKeys.brand() });
    queryClient.invalidateQueries({ queryKey: adminKeys.settings() });
    queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
    showToast('ok', 'Image uploaded and saved.');
  };

  const handleRemoveImage = async (kind: 'logo' | 'store-photo' | 'interior-photo') => {
    if (!window.confirm('Remove this image?')) return;
    const res = await apiFetch(`/admin/settings/image/${kind}`, { method: 'DELETE' });
    if (res.ok) {
      const fieldKey =
        kind === 'logo' ? 'logoUrl' : kind === 'store-photo' ? 'storePhotoUrl' : 'interiorPhotoUrl';
      setForm((prev) => (prev ? { ...prev, [fieldKey]: null } : prev));
      setInitialSnapshot((prevSnap) => {
        if (!prevSnap) return prevSnap;
        try {
          const parsed = JSON.parse(prevSnap) as StoreProfileData;
          return JSON.stringify({ ...parsed, [fieldKey]: null });
        } catch {
          return prevSnap;
        }
      });
      queryClient.invalidateQueries({ queryKey: adminKeys.brand() });
      queryClient.invalidateQueries({ queryKey: adminKeys.settings() });
      queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
      showToast('ok', 'Image removed.');
    } else {
      showToast('err', res.error?.message || 'Unable to remove image.');
    }
  };

  useEffect(() => {
    if (!mapOpen || mapReady) return;
    const timer = setTimeout(() => {
      setMapTimedOut(true);
    }, 10000);
    return () => clearTimeout(timer);
  }, [mapOpen, mapReady, mapRetryKey]);

  const liveOpenStatus = useMemo(() => {
    if (!form) return 'closed';
    if (form.is24Hours && !form.specialClosures) return 'open';
    return computeIstOpenStatus(
      form.openTime24 || '09:00',
      form.closeTime24 || '21:00',
      form.weeklyHolidays,
      form.specialClosures
    );
  }, [form]);

  if (loading || !form) {
    return (
      <AdminPageContainer variant="settings">
        <LoadingSkeleton rows={6} />
      </AdminPageContainer>
    );
  }

  return (
    <AdminPageContainer variant="settings" className="space-y-5 pb-24">
      {/* Lightweight 3-second Toast */}
      {toast && (
        <div
          className={`fixed top-20 right-6 z-50 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 ${
            toast.type === 'ok'
              ? 'bg-[#0B3B36] text-white border-[#007D69]'
              : 'bg-rose-50 text-rose-900 border-rose-200'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4 Clean Tabs */}
      <div className="bg-white border border-[#E3E9E7] rounded-[16px] p-1.5 flex flex-wrap gap-1">
        {[
          { key: 'details', label: 'Store Details', icon: Store },
          { key: 'location', label: 'Location & Contact', icon: MapPin },
          { key: 'hours', label: 'Opening Hours', icon: Clock },
          { key: 'media', label: 'Logo & Photos', icon: ImageIcon },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setTab(tab.key as TabKey)}
              className={`flex-1 min-w-[140px] h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                active
                  ? 'bg-[#E5F6F1] text-[#007D69]'
                  : 'text-[#536563] hover:bg-[#F6F8F9] hover:text-[#172E2B]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: STORE DETAILS */}
      {activeTab === 'details' && (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
          <AdminCard title="Store Details">
            <div className="grid sm:grid-cols-2 gap-4">
              <FormField label="Store Name (English)" required>
                <TextInput
                  required
                  value={form.storeName}
                  onChange={(e) => updateField('storeName', e.target.value)}
                />
              </FormField>
              <FormField label="Store Name (Hindi)">
                <TextInput
                  value={form.storeNameHi || ''}
                  onChange={(e) => updateField('storeNameHi', e.target.value)}
                />
              </FormField>
              <FormField label="Licence Holder Name" required>
                <TextInput
                  required
                  value={form.licenceHolderName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((p) =>
                      p
                        ? {
                            ...p,
                            licenceHolderName: val,
                            ...(sameOwnerAndHolder ? { ownerName: val } : {}),
                          }
                        : p
                    );
                    setDirty(true);
                  }}
                />
              </FormField>
              <FormField label="Pharmacy Type">
                <SelectInput
                  value={form.businessType || 'retail'}
                  onChange={(e) =>
                    updateField('businessType', e.target.value as 'retail' | 'hospital')
                  }
                >
                  <option value="retail">Retail Pharmacy</option>
                  <option value="hospital">Hospital Pharmacy</option>
                </SelectInput>
              </FormField>
            </div>

            <div className="mt-4 pt-4 border-t border-[#E3E9E7] space-y-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172E2B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={sameOwnerAndHolder}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSameOwnerAndHolder(checked);
                    if (checked) updateField('ownerName', form.licenceHolderName);
                  }}
                  className="w-4 h-4 accent-[#007D69]"
                />
                <span>Owner and licence holder are the same person</span>
              </label>

              {!sameOwnerAndHolder && (
                <FormField label="Store Owner Name (Optional)">
                  <TextInput
                    value={form.ownerName || ''}
                    onChange={(e) => updateField('ownerName', e.target.value)}
                  />
                </FormField>
              )}
            </div>
          </AdminCard>

          {/* Compact Live Preview */}
          <AdminCard title="Live Store Preview">
            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-3">
                {form.logoUrl ? (
                  <Image
                    src={form.logoUrl}
                    alt={form.storeName}
                    width={48}
                    height={48}
                    unoptimized
                    className="w-12 h-12 rounded-xl object-contain border border-[#E3E9E7] p-1 bg-white"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-[#0B3B36] text-white font-bold flex items-center justify-center">
                    +
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-bold text-[#172E2B] truncate">
                    {form.storeName || 'Your Medical Store'}
                  </p>
                  <p className="text-xs text-[#657572] truncate">
                    {form.locality || form.city || 'Location not set'}
                  </p>
                </div>
              </div>
              <div className="pt-2 border-t border-[#E3E9E7] space-y-1.5 text-xs">
                <div className="flex items-center gap-2 text-[#536563]">
                  <Phone className="w-3.5 h-3.5 text-[#007D69]" />
                  <span>{form.phone || 'No phone number'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-[#007D69]" />
                  <StatusBadge tone={liveOpenStatus === 'open' ? 'success' : 'neutral'}>
                    {liveOpenStatus === 'open' ? 'Open now' : 'Closed'} · {form.openingHours || 'Hours not set'}
                  </StatusBadge>
                </div>
              </div>
            </div>
          </AdminCard>
        </div>
      )}

      {/* TAB 2: LOCATION & CONTACT */}
      {activeTab === 'location' && (
        <div className="space-y-6">
          {/* GPS Store Location */}
          <AdminCard
            title="Store Location"
            description="Stand near your store entrance and set your location so customers can find you easily."
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleDetectGps}
                  disabled={gpsStatus === 'detecting'}
                  className="inline-flex items-center gap-2 h-[44px] px-4 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-xs sm:text-sm font-semibold disabled:opacity-60"
                >
                  <Crosshair className="w-4 h-4" />
                  <span>
                    {gpsStatus === 'detecting' ? 'Detecting your location...' : 'Use My Current Location'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleChooseOnMap}
                  className="inline-flex items-center gap-2 h-[44px] px-4 rounded-xl border border-[#E3E9E7] bg-white hover:bg-[#F6F8F9] text-xs sm:text-sm font-semibold text-[#172E2B]"
                >
                  <MapPin className="w-4 h-4 text-[#007D69]" />
                  <span>Choose on Map</span>
                </button>

                {form.location?.confirmed && form.latitude && form.longitude && (
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${form.latitude},${form.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 h-[44px] px-4 rounded-xl border border-[#E3E9E7] text-xs font-semibold text-[#007D69] hover:bg-[#E5F6F1]"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Test Directions</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {gpsStatus === 'denied' && (
                <p className="text-xs text-[#C43D42] bg-rose-50 border border-rose-200 rounded-xl p-3">
                  Location permission denied. Enable location access in browser settings or click &ldquo;Choose on Map&rdquo;.
                </p>
              )}
              {gpsStatus === 'timeout' && (
                <p className="text-xs text-[#B7791F] bg-amber-50 border border-amber-200 rounded-xl p-3">
                  Location request timed out. Try again or use &ldquo;Choose on Map&rdquo;.
                </p>
              )}
              {gpsStatus === 'unavailable' && (
                <p className="text-xs text-[#B7791F] bg-amber-50 border border-amber-200 rounded-xl p-3">
                  Location unavailable on this device. Use &ldquo;Choose on Map&rdquo; to place your store pin.
                </p>
              )}
              {gpsStatus === 'low_accuracy' && (
                <p className="text-xs text-[#B7791F] bg-amber-50 border border-amber-200 rounded-xl p-3">
                  Location accuracy is low (±{Math.round(pendingPin?.accuracy || 0)}m). Adjust the pin to your store entrance before confirming.
                </p>
              )}
              {gpsStatus === 'detected' && (
                <p className="text-xs text-[#103C36] bg-[#E5F6F1] rounded-xl p-3">
                  Location detected (±{Math.round(pendingPin?.accuracy || 0)}m). Drag the pin if needed, then click Confirm Store Location.
                </p>
              )}

              {mapOpen && pendingPin && (
                <div className="space-y-3">
                  {mapTimedOut && !mapReady ? (
                    <div className="w-full h-[240px] rounded-[14px] bg-[#F5F7F8] border border-amber-200 p-6 flex flex-col items-center justify-center text-center gap-3">
                      <p className="text-sm font-semibold text-[#172E2B]">
                        Map couldn&apos;t load. Please try again.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setMapTimedOut(false);
                            setMapReady(false);
                            setMapRetryKey((k) => k + 1);
                          }}
                          className="h-[36px] px-3.5 rounded-xl bg-[#007D69] text-white text-xs font-semibold"
                        >
                          Retry Map
                        </button>
                        <button
                          type="button"
                          onClick={handleDetectGps}
                          className="h-[36px] px-3.5 rounded-xl border border-[#E3E9E7] bg-white text-xs font-semibold text-[#172E2B]"
                        >
                          Detect Again
                        </button>
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${pendingPin.lat},${pendingPin.lng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="h-[36px] px-3.5 rounded-xl border border-[#E3E9E7] bg-white text-xs font-semibold text-[#007D69] inline-flex items-center gap-1"
                        >
                          <span>Open in Google Maps</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  ) : (
                    <StoreMapPicker
                      key={mapRetryKey}
                      latitude={pendingPin.lat}
                      longitude={pendingPin.lng}
                      accuracy={pendingPin.accuracy}
                      onReady={() => {
                        setMapReady(true);
                        setMapTimedOut(false);
                      }}
                      onChange={(lat, lng) => {
                        setPendingPin({ lat, lng, accuracy: null, source: 'manual' });
                        fetchReverseGeocode(lat, lng);
                      }}
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleDetectGps}
                      className="inline-flex items-center gap-1.5 h-[38px] px-3 rounded-xl border border-[#E3E9E7] text-xs font-semibold text-[#536563]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Detect Again</span>
                    </button>

                    <button
                      type="button"
                      disabled={confirmingPin}
                      onClick={handleConfirmLocation}
                      className="inline-flex items-center gap-1.5 h-[42px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-xs font-semibold"
                    >
                      <Check className="w-4 h-4" />
                      <span>{confirmingPin ? 'Confirming...' : 'Confirm Store Location'}</span>
                    </button>
                  </div>
                </div>
              )}

              {addressSuggestion && (
                <div className="p-3.5 rounded-xl bg-[#F6F8F9] border border-[#E3E9E7] flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#172E2B]">Suggested address from map pin:</p>
                    <p className="text-[#657572]">
                      {[addressSuggestion.area, addressSuggestion.city, addressSuggestion.stateName, addressSuggestion.pinCode]
                        .filter(Boolean)
                        .join(', ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setForm((prev) =>
                        prev
                          ? {
                              ...prev,
                              locality: addressSuggestion.area || prev.locality,
                              city: addressSuggestion.city || prev.city,
                              district: addressSuggestion.district || prev.district,
                              stateName: addressSuggestion.stateName || prev.stateName,
                              pinCode: addressSuggestion.pinCode || prev.pinCode,
                            }
                          : prev
                      );
                      setDirty(true);
                      setAddressSuggestion(null);
                    }}
                    className="h-[34px] px-3 rounded-lg bg-[#007D69] text-white font-semibold"
                  >
                    Apply Suggested Fields
                  </button>
                </div>
              )}
            </div>
          </AdminCard>

          {/* Address & Contact Grid */}
          <div className="grid lg:grid-cols-2 gap-6">
            <AdminCard title="Registered Store Address">
              <div className="space-y-4">
                <FormField label="Complete Store Address" required>
                  <TextAreaInput
                    rows={2}
                    required
                    value={form.licensedAddress}
                    onChange={(e) => updateField('licensedAddress', e.target.value)}
                  />
                </FormField>
                <FormField label="Address in Hindi">
                  <TextAreaInput
                    rows={2}
                    value={form.licensedAddressHi || ''}
                    onChange={(e) => updateField('licensedAddressHi', e.target.value)}
                  />
                </FormField>
                <div className="grid sm:grid-cols-2 gap-4">
                  <FormField label="City">
                    <TextInput
                      value={form.city || ''}
                      onChange={(e) => updateField('city', e.target.value)}
                    />
                  </FormField>
                  <FormField label="State">
                    <TextInput
                      value={form.stateName || ''}
                      onChange={(e) => updateField('stateName', e.target.value)}
                    />
                  </FormField>
                  <FormField label="PIN Code">
                    <TextInput
                      maxLength={6}
                      inputMode="numeric"
                      value={form.pinCode || ''}
                      onChange={(e) => updateField('pinCode', e.target.value.replace(/\D/g, ''))}
                    />
                  </FormField>
                  <FormField label="Nearby Landmark">
                    <TextInput
                      value={form.landmark || ''}
                      onChange={(e) => updateField('landmark', e.target.value)}
                    />
                  </FormField>
                </div>
                <button
                  type="button"
                  onClick={() => setShowExtraAddress((v) => !v)}
                  className="text-xs font-semibold text-[#007D69] hover:underline"
                >
                  {showExtraAddress ? 'Hide district & area' : '+ District & area details'}
                </button>
                {showExtraAddress && (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <FormField label="Locality / Area">
                      <TextInput
                        value={form.locality || ''}
                        onChange={(e) => updateField('locality', e.target.value)}
                      />
                    </FormField>
                    <FormField label="District">
                      <TextInput
                        value={form.district || ''}
                        onChange={(e) => updateField('district', e.target.value)}
                      />
                    </FormField>
                  </div>
                )}
              </div>
            </AdminCard>

            <AdminCard title="Contact Information">
              <div className="space-y-4">
                <FormField label="Primary Phone Number" required>
                  <TextInput
                    required
                    value={form.phone}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((p) =>
                        p ? { ...p, phone: val, ...(sameWhatsapp ? { whatsappNumber: val } : {}) } : p
                      );
                      setDirty(true);
                    }}
                  />
                </FormField>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172E2B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sameWhatsapp}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSameWhatsapp(checked);
                      if (checked) updateField('whatsappNumber', form.phone);
                    }}
                    className="w-4 h-4 accent-[#007D69]"
                  />
                  <span>Use the same number for WhatsApp</span>
                </label>

                <FormField label="WhatsApp Number">
                  <TextInput
                    disabled={sameWhatsapp}
                    value={form.whatsappNumber || ''}
                    onChange={(e) => updateField('whatsappNumber', e.target.value)}
                  />
                </FormField>

                <FormField label="Business Email">
                  <TextInput
                    type="email"
                    value={form.email || ''}
                    onChange={(e) => updateField('email', e.target.value)}
                  />
                </FormField>

                {!showAltPhone ? (
                  <button
                    type="button"
                    onClick={() => setShowAltPhone(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#007D69] hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add another phone number</span>
                  </button>
                ) : (
                  <FormField label="Alternative Phone Number">
                    <TextInput
                      value={form.altPhone || ''}
                      onChange={(e) => updateField('altPhone', e.target.value)}
                    />
                  </FormField>
                )}
              </div>
            </AdminCard>
          </div>
        </div>
      )}

      {/* TAB 3: OPENING HOURS */}
      {activeTab === 'hours' && (
        <AdminCard title="Opening Hours">
          <div className="space-y-5">
            {/* Real-time Preview */}
            <div className="p-3.5 rounded-xl bg-[#F6F8F9] border border-[#E3E9E7] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#007D69]" />
                <span className="font-semibold text-[#172E2B]">Customer Preview:</span>
                <StatusBadge tone={liveOpenStatus === 'open' ? 'success' : 'neutral'}>
                  {liveOpenStatus === 'open' ? 'Open now' : 'Closed'} · {form.openingHours}
                </StatusBadge>
              </div>
              <span className="text-[#657572]">{form.openingHours}</span>
            </div>

            {/* 3 Main Options */}
            <div className="flex flex-wrap gap-2">
              {[
                { key: 'same', label: 'Same hours every day' },
                { key: 'custom', label: 'Different hours by day' },
                { key: '24h', label: 'Open 24 hours' },
              ].map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => {
                    const nextMode = m.key as typeof hoursMode;
                    setHoursMode(nextMode);
                    syncHoursText(
                      nextMode,
                      form.openTime24 || '09:00',
                      form.closeTime24 || '21:00',
                      form.structuredHours,
                      form.weeklyHolidays || ''
                    );
                  }}
                  className={`h-[40px] px-4 rounded-xl text-xs font-semibold border ${
                    hoursMode === m.key
                      ? 'bg-[#007D69] text-white border-[#007D69]'
                      : 'bg-white text-[#536563] border-[#E3E9E7]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {hoursMode === 'same' && (
              <div className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4 max-w-md">
                  <FormField label="Opening Time">
                    <TextInput
                      type="time"
                      value={form.openTime24 || '09:00'}
                      onChange={(e) =>
                        syncHoursText(
                          'same',
                          e.target.value,
                          form.closeTime24 || '21:00',
                          form.structuredHours,
                          form.weeklyHolidays || ''
                        )
                      }
                    />
                  </FormField>
                  <FormField label="Closing Time">
                    <TextInput
                      type="time"
                      value={form.closeTime24 || '21:00'}
                      onChange={(e) =>
                        syncHoursText(
                          'same',
                          form.openTime24 || '09:00',
                          e.target.value,
                          form.structuredHours,
                          form.weeklyHolidays || ''
                        )
                      }
                    />
                  </FormField>
                </div>

                <div>
                  <p className="text-xs font-medium text-[#172E2B] mb-2">Weekly off (optional)</p>
                  <div className="flex flex-wrap gap-1.5">
                    {DAYS.map((d) => {
                      const currentOff = (form.weeklyHolidays || '')
                        .split(',')
                        .map((s) => s.trim().toLowerCase())
                        .filter(Boolean);
                      const isOff = currentOff.includes(d.key);
                      return (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => {
                            const nextOff = isOff
                              ? currentOff.filter((x) => x !== d.key)
                              : [...currentOff, d.key];
                            syncHoursText(
                              'same',
                              form.openTime24 || '09:00',
                              form.closeTime24 || '21:00',
                              form.structuredHours,
                              nextOff.join(', ')
                            );
                          }}
                          className={`h-[34px] px-3 rounded-lg text-xs font-semibold border ${
                            isOff
                              ? 'bg-rose-50 text-[#C43D42] border-rose-200'
                              : 'bg-white text-[#536563] border-[#E3E9E7]'
                          }`}
                        >
                          {d.short}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {hoursMode === 'custom' && (
              <div className="space-y-3">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      const mon = form.structuredHours?.monday || {
                        open: '09:00',
                        close: '21:00',
                        closed: false,
                      };
                      const next = { ...form.structuredHours };
                      for (const d of DAYS) next[d.key] = { ...mon };
                      syncHoursText(
                        'custom',
                        form.openTime24 || '09:00',
                        form.closeTime24 || '21:00',
                        next,
                        ''
                      );
                    }}
                    className="text-xs font-semibold text-[#007D69] hover:underline"
                  >
                    Apply Monday to All Days
                  </button>
                </div>

                <div className="border border-[#E3E9E7] rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F5F8F7] border-b border-[#E3E9E7] text-[#586B66]">
                      <tr>
                        <th className="py-2.5 px-3">Day</th>
                        <th className="py-2.5 px-3">Open</th>
                        <th className="py-2.5 px-3">Opening Time</th>
                        <th className="py-2.5 px-3">Closing Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3E9E7]">
                      {DAYS.map((d) => {
                        const row = form.structuredHours?.[d.key] || {
                          open: '09:00',
                          close: '21:00',
                          closed: false,
                        };
                        return (
                          <tr key={d.key}>
                            <td className="py-2 px-3 font-semibold text-[#172E2B]">{d.label}</td>
                            <td className="py-2 px-3">
                              <input
                                type="checkbox"
                                checked={!row.closed}
                                onChange={(e) => {
                                  const next = {
                                    ...form.structuredHours,
                                    [d.key]: { ...row, closed: !e.target.checked },
                                  };
                                  syncHoursText(
                                    'custom',
                                    form.openTime24 || '09:00',
                                    form.closeTime24 || '21:00',
                                    next,
                                    form.weeklyHolidays || ''
                                  );
                                }}
                                className="w-4 h-4 accent-[#007D69]"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="time"
                                disabled={row.closed}
                                value={row.open}
                                onChange={(e) => {
                                  const next = {
                                    ...form.structuredHours,
                                    [d.key]: { ...row, open: e.target.value },
                                  };
                                  syncHoursText(
                                    'custom',
                                    form.openTime24 || '09:00',
                                    form.closeTime24 || '21:00',
                                    next,
                                    form.weeklyHolidays || ''
                                  );
                                }}
                                className="h-8 px-2 rounded border border-[#DCE6E1] disabled:opacity-40"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="time"
                                disabled={row.closed}
                                value={row.close}
                                onChange={(e) => {
                                  const next = {
                                    ...form.structuredHours,
                                    [d.key]: { ...row, close: e.target.value },
                                  };
                                  syncHoursText(
                                    'custom',
                                    form.openTime24 || '09:00',
                                    form.closeTime24 || '21:00',
                                    next,
                                    form.weeklyHolidays || ''
                                  );
                                }}
                                className="h-8 px-2 rounded border border-[#DCE6E1] disabled:opacity-40"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Temporary Closure Switch */}
            <div className="pt-4 border-t border-[#E3E9E7] space-y-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#172E2B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={tempClosed}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setTempClosed(checked);
                    if (!checked) updateField('specialClosures', '');
                  }}
                  className="w-4 h-4 accent-[#C43D42]"
                />
                <span>Temporary Closure</span>
              </label>

              {tempClosed && (
                <FormField label="Closure Notice / Reopening Details">
                  <TextInput
                    placeholder="e.g. Closed today for maintenance, reopening tomorrow at 9:00 AM"
                    value={form.specialClosures || ''}
                    onChange={(e) => updateField('specialClosures', e.target.value)}
                  />
                </FormField>
              )}
            </div>
          </div>
        </AdminCard>
      )}

      {/* TAB 4: LOGO & PHOTOS */}
      {activeTab === 'media' && (
        <div className="space-y-4">
          <p className="text-xs text-[#657572]">
            Supported formats: PNG, JPG, or WebP · Maximum file size: 5 MB.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
            <ImageUploadPreview
              title="Store Logo"
              imageUrl={form.logoUrl}
              uploading={uploadingKind === 'logo'}
              aspect="square"
              fit="contain"
              onSelectFile={(f) => handleImageUpload('logo', f)}
              onRemove={() => handleRemoveImage('logo')}
            />
            <ImageUploadPreview
              title="Store Exterior Photo"
              imageUrl={form.storePhotoUrl}
              uploading={uploadingKind === 'store-photo'}
              aspect="video"
              fit="cover"
              onSelectFile={(f) => handleImageUpload('store-photo', f)}
              onRemove={() => handleRemoveImage('store-photo')}
            />
            <ImageUploadPreview
              title="Store Interior Photo"
              imageUrl={form.interiorPhotoUrl}
              uploading={uploadingKind === 'interior-photo'}
              aspect="video"
              fit="cover"
              onSelectFile={(f) => handleImageUpload('interior-photo', f)}
              onRemove={() => handleRemoveImage('interior-photo')}
            />
          </div>
        </div>
      )}

      {/* Sticky Action Bar (only when unsaved changes exist) */}
      {dirty && (
        <div
          className={`fixed bottom-0 left-0 right-0 z-30 bg-[#0B3B36] text-white border-t border-white/10 px-4 md:px-6 xl:px-8 py-3 shadow-xl transition-[left] duration-200 ${
            ctx?.sidebarCollapsed ? 'lg:left-[72px]' : 'lg:left-[240px]'
          }`}
        >
          <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-3">
            <span className="text-xs sm:text-sm font-semibold">Unsaved changes</span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={handleDiscard}
                className="h-[40px] px-4 rounded-xl border border-white/25 text-xs font-semibold text-white hover:bg-white/10"
              >
                Discard Changes
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="h-[40px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-xs font-semibold text-white"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminPageContainer>
  );
}
