'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AdminShell } from '@/components/AdminShell';
import { apiFetch } from '@/lib/api';
import { HindiPreviewField, MarathiPreviewField } from '@/components/admin/HindiPreviewField';

interface SettingsState {
  storeName: string;
  themeColor: string;
  defaultLanguage: 'en' | 'hi';
  licenceHolderName: string;
  licensedAddress: string;
  phone: string;
  openingHours: string;
  reviewIntervalDays: number;
  lowStockThreshold: number;
  businessType: 'retail' | 'hospital';
  developerCredit: string;
  officialNoticeUrl: string;
  enableHindi?: boolean;
  enableMarathi?: boolean;
  showLanguageSwitch?: boolean;
  showCallButton?: boolean;
  showVisitBanner?: boolean;
  showQuickAccess?: boolean;
  quickAccessCards?: {
    priceList: boolean;
    saved: boolean;
    storeInfo: boolean;
    help: boolean;
  };
  heroLine1En?: string;
  heroLine1Hi?: string;
  heroLine1Mr?: string;
  heroLine2En?: string;
  heroLine2Hi?: string;
  heroLine2Mr?: string;
  searchPlaceholderEn?: string;
  searchPlaceholderHi?: string;
  searchPlaceholderMr?: string;
  popularSearches?: string[];
  noticeEnabled?: boolean;
  noticeTextEn?: string;
  noticeTextHi?: string;
  noticeTextMr?: string;
  showStaffButton?: boolean;
  staffButtonAction?: 'login' | 'call';
  openTime24?: string;
  closeTime24?: string;
  weeklyHolidays?: string;
  specialClosures?: string;
  beforeVisitEn?: string;
  beforeVisitHi?: string;
  beforeVisitMr?: string;
  beforeVisitSubEn?: string;
  beforeVisitSubHi?: string;
  beforeVisitSubMr?: string;
  isPublished: boolean;
}

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingBranding, setSavingBranding] = useState(false);
  const [brandingStatus, setBrandingStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    apiFetch<SettingsState>('/admin/settings').then((res) => {
      if (res.ok && res.data) setSettings(res.data);
    });
  }, []);

  const handlePublishToggle = async (nextPublished: boolean) => {
    if (!settings) return;
    const actionLabel = nextPublished ? 'publish this store publicly' : 'move this store back to Draft mode (hiding it from public visitors)';
    if (!window.confirm(`Are you sure you want to ${actionLabel}?`)) return;

    const res = await apiFetch('/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ ...settings, isPublished: nextPublished }),
    });
    if (res.ok) {
      setSettings({ ...settings, isPublished: nextPublished });
      setMsg({
        type: 'ok',
        text: nextPublished ? 'Store is now published live.' : 'Store moved to Draft mode.',
      });
    } else {
      setMsg({ type: 'err', text: res.error?.message || 'Unable to update publication status' });
    }
  };

  const handleBrandingSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings || savingBranding) return;
    setSavingBranding(true);
    setBrandingStatus(null);
    try {
      const res = await apiFetch('/admin/settings', { method: 'PUT', body: JSON.stringify(settings) });
      const nextMsg = res.ok
        ? { type: 'ok' as const, text: 'Branding & language settings saved.' }
        : { type: 'err' as const, text: res.error?.message || 'Save failed' };
      setMsg(nextMsg);
      setBrandingStatus(nextMsg);
    } catch {
      const errMsg = { type: 'err' as const, text: 'Network error while saving settings.' };
      setMsg(errMsg);
      setBrandingStatus(errMsg);
    } finally {
      setSavingBranding(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (res.ok) {
      setCurrentPassword('');
      setNewPassword('');
      setMsg({ type: 'ok', text: 'Password updated and other sessions revoked.' });
    } else {
      setMsg({ type: 'err', text: res.error?.message || 'Password change failed' });
    }
  };

  const handleRevokeOthers = async () => {
    const res = await apiFetch<{ revokedCount: number }>('/auth/revoke-sessions', { method: 'POST', body: '{}' });
    if (res.ok && res.data) {
      setMsg({ type: 'ok', text: `Revoked ${res.data.revokedCount} other active sessions.` });
    }
  };

  return (
    <AdminShell title="Settings, Publishing & Security">
      <div className="space-y-6">
        {msg && (
          <div className={`p-3 rounded-xl text-sm border ${msg.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
            {msg.text}
          </div>
        )}

        {/* Website Active / Inactive Control */}
        {settings && (
          <section className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-base">Website Status</h2>
                <p className="text-xs text-gray-600">
                  Current status:{' '}
                  <b>{settings.isPublished ? 'Active (Visible to customers)' : 'Inactive (Draft)'}</b>
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  When active, every saved medicine, stock, price, and store update appears automatically on your website.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/"
                  target="_blank"
                  className="min-h-[40px] inline-flex items-center px-4 rounded-xl border text-xs font-semibold"
                >
                  View Website
                </Link>
                {settings.isPublished ? (
                  <button
                    type="button"
                    onClick={() => handlePublishToggle(false)}
                    className="min-h-[40px] px-4 rounded-xl border border-rose-300 text-rose-800 text-xs font-semibold"
                  >
                    Set Website Inactive
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handlePublishToggle(true)}
                    className="min-h-[40px] px-4 rounded-xl bg-[#067766] text-white text-xs font-semibold"
                  >
                    Activate Website
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Branding & Language Default */}
        {settings && (
          <form onSubmit={handleBrandingSave} className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
            <h2 className="font-bold text-base">Branding & Default Language</h2>
            <div className="grid sm:grid-cols-3 gap-4 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Theme Color (Hex)</label>
                <div className="flex gap-2">
                  <input type="color" value={settings.themeColor} onChange={(e) => setSettings({ ...settings, themeColor: e.target.value })} className="h-10 w-14 rounded border" />
                  <input value={settings.themeColor} onChange={(e) => setSettings({ ...settings, themeColor: e.target.value })} className="flex-1 px-3 rounded-xl border" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Default Public Language</label>
                <div className="rounded-xl border bg-slate-50 px-3 py-2 text-sm">English · Always enabled</div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Review Interval (Days)</label>
                <input type="number" min={1} max={30} value={settings.reviewIntervalDays} onChange={(e) => setSettings({ ...settings, reviewIntervalDays: Number(e.target.value) })} className="w-full min-h-[40px] px-3 rounded-xl border" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Low Stock Threshold (Packs)</label>
                <input type="number" min={0} max={500} value={settings.lowStockThreshold ?? 5} onChange={(e) => setSettings({ ...settings, lowStockThreshold: Number(e.target.value) })} className="w-full min-h-[40px] px-3 rounded-xl border" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Business Type</label>
                <select value={settings.businessType || 'retail'} onChange={(e) => setSettings({ ...settings, businessType: e.target.value as 'retail' | 'hospital' })} className="w-full min-h-[40px] px-3 rounded-xl border bg-white">
                  <option value="retail">Independent Retail Pharmacy</option>
                  <option value="hospital">Hospital Pharmacy</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Developer Credit (optional)</label>
                <input value={settings.developerCredit || ''} onChange={(e) => setSettings({ ...settings, developerCredit: e.target.value })} className="w-full min-h-[40px] px-3 rounded-xl border" />
              </div>
              <fieldset className="col-span-full rounded-xl border p-4">
                <legend className="px-2 font-semibold">Website languages</legend>
                <div className="flex flex-wrap gap-4 text-sm">
                  <label><input type="checkbox" checked disabled /> English (default)</label>
                  <label><input type="checkbox" checked={settings.enableHindi !== false} onChange={e=>setSettings({...settings,enableHindi:e.target.checked})} /> हिन्दी · Hindi</label>
                  <label><input type="checkbox" checked={settings.enableMarathi === true} onChange={e=>setSettings({...settings,enableMarathi:e.target.checked})} /> मराठी · Marathi</label>
                </div>
                <label className="mt-3 block text-sm"><input type="checkbox" checked={settings.showLanguageSwitch !== false} onChange={e=>setSettings({...settings,showLanguageSwitch:e.target.checked})} /> Show language selector in navbar</label>
                <p className="mt-2 text-xs text-slate-600">Public preview: English{settings.showLanguageSwitch !== false && settings.enableHindi !== false && ' · हिन्दी'}{settings.showLanguageSwitch !== false && settings.enableMarathi && ' · मराठी'}</p>
              </fieldset>
              <label className="inline-flex items-center gap-2 text-xs font-semibold pt-2">
                <input
                  type="checkbox"
                  checked={settings.showCallButton !== false}
                  onChange={(e) => setSettings({ ...settings, showCallButton: e.target.checked })}
                />
                Show Call Now Button in Navbar
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold pt-2">
                <input
                  type="checkbox"
                  checked={settings.showQuickAccess !== false}
                  onChange={(e) => setSettings({ ...settings, showQuickAccess: e.target.checked })}
                />
                Show Quick Access Cards
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold pt-2">
                <input
                  type="checkbox"
                  checked={settings.showVisitBanner !== false}
                  onChange={(e) => setSettings({ ...settings, showVisitBanner: e.target.checked })}
                />
                Show Visit the Pharmacy Banner
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold pt-2">
                <input
                  type="checkbox"
                  checked={settings.noticeEnabled !== false}
                  onChange={(e) => setSettings({ ...settings, noticeEnabled: e.target.checked })}
                />
                Show Information Notice Strip
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold pt-2">
                <input
                  type="checkbox"
                  checked={settings.showStaffButton !== false}
                  onChange={(e) => setSettings({ ...settings, showStaffButton: e.target.checked })}
                />
                Show Staff / Action Button in Navbar
              </label>
              <div>
                <label className="block text-xs font-semibold mb-1">Production Navbar Action</label>
                <select
                  value={settings.staffButtonAction || 'login'}
                  onChange={(e) => setSettings({ ...settings, staffButtonAction: e.target.value as 'login' | 'call' })}
                  className="w-full min-h-[40px] px-3 rounded-xl border bg-white text-sm"
                >
                  <option value="login">Staff Login (/admin/login)</option>
                  <option value="call">Call Now (tel:)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Hero Line 1</label>
                <input value={settings.heroLine1En ?? ''} onChange={(e) => setSettings({ ...settings, heroLine1En: e.target.value })} className="w-full min-h-[40px] px-3 rounded-xl border text-sm" />
                <HindiPreviewField englishValue={settings.heroLine1En ?? ''} hindiValue={settings.heroLine1Hi ?? ''} onChangeHindi={(v) => setSettings({ ...settings, heroLine1Hi: v })} />
                <MarathiPreviewField englishValue={settings.heroLine1En ?? ''} marathiValue={settings.heroLine1Mr ?? ''} onChangeMarathi={(v) => setSettings({ ...settings, heroLine1Mr: v })} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Hero Line 2</label>
                <input value={settings.heroLine2En ?? ''} onChange={(e) => setSettings({ ...settings, heroLine2En: e.target.value })} className="w-full min-h-[40px] px-3 rounded-xl border text-sm" />
                <HindiPreviewField englishValue={settings.heroLine2En ?? ''} hindiValue={settings.heroLine2Hi ?? ''} onChangeHindi={(v) => setSettings({ ...settings, heroLine2Hi: v })} />
                <MarathiPreviewField englishValue={settings.heroLine2En ?? ''} marathiValue={settings.heroLine2Mr ?? ''} onChangeMarathi={(v) => setSettings({ ...settings, heroLine2Mr: v })} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Popular Searches (comma-separated)</label>
                <input
                  value={(settings.popularSearches || ['Dolo 650', 'Vitamin C', 'ORS']).join(', ')}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      popularSearches: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)
                        .slice(0, 8),
                    })
                  }
                  className="w-full min-h-[40px] px-3 rounded-xl border text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Custom Notice Text (optional)</label>
                <input value={settings.noticeTextEn ?? ''} onChange={(e) => setSettings({ ...settings, noticeTextEn: e.target.value })} className="w-full min-h-[40px] px-3 rounded-xl border text-sm" />
                <HindiPreviewField englishValue={settings.noticeTextEn ?? ''} hindiValue={settings.noticeTextHi ?? ''} onChangeHindi={(v) => setSettings({ ...settings, noticeTextHi: v })} />
                <MarathiPreviewField englishValue={settings.noticeTextEn ?? ''} marathiValue={settings.noticeTextMr ?? ''} onChangeMarathi={(v) => setSettings({ ...settings, noticeTextMr: v })} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Open Time (24h IST, e.g. 09:00)</label>
                <input value={settings.openTime24 ?? '09:00'} onChange={(e) => setSettings({ ...settings, openTime24: e.target.value })} className="w-full min-h-[40px] px-3 rounded-xl border text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Close Time (24h IST, e.g. 21:00)</label>
                <input value={settings.closeTime24 ?? '21:00'} onChange={(e) => setSettings({ ...settings, closeTime24: e.target.value })} className="w-full min-h-[40px] px-3 rounded-xl border text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Weekly Holidays (e.g. Sunday)</label>
                <input value={settings.weeklyHolidays ?? ''} onChange={(e) => setSettings({ ...settings, weeklyHolidays: e.target.value })} className="w-full min-h-[40px] px-3 rounded-xl border text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Special Closures (YYYY-MM-DD, comma-separated)</label>
                <input value={settings.specialClosures ?? ''} onChange={(e) => setSettings({ ...settings, specialClosures: e.target.value })} className="w-full min-h-[40px] px-3 rounded-xl border text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Before Your Visit Notice</label>
                <textarea rows={2} value={settings.beforeVisitEn ?? ''} onChange={(e) => setSettings({ ...settings, beforeVisitEn: e.target.value })} className="w-full p-2.5 rounded-xl border text-sm" />
                <HindiPreviewField englishValue={settings.beforeVisitEn ?? ''} hindiValue={settings.beforeVisitHi ?? ''} onChangeHindi={(v) => setSettings({ ...settings, beforeVisitHi: v })} multiline />
                <MarathiPreviewField englishValue={settings.beforeVisitEn ?? ''} marathiValue={settings.beforeVisitMr ?? ''} onChangeMarathi={(v) => setSettings({ ...settings, beforeVisitMr: v })} multiline />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={savingBranding}
                className="min-h-[40px] px-4 rounded-xl bg-[#063E40] text-white text-xs font-semibold disabled:opacity-60"
              >
                {savingBranding ? 'Saving...' : 'Save Branding & Defaults'}
              </button>
              {brandingStatus && (
                <span
                  role="status"
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg border ${
                    brandingStatus.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  {brandingStatus.text}
                </span>
              )}
            </div>
          </form>
        )}

        {/* Credentials & Session Revocation */}
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={handleChangePassword} className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3">
            <h2 className="font-bold text-base">Change Admin Password</h2>
            <input type="password" required placeholder="Current Password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border text-sm" />
            <input type="password" required minLength={10} placeholder="New Password (min 10 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border text-sm" />
            <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-[#067766] text-white text-sm font-semibold">
              Update Password
            </button>
          </form>

          <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3">
            <h2 className="font-bold text-base">Session Revocation</h2>
            <p className="text-xs text-gray-600">
              Sign out all other devices or browsers currently holding an active admin session.
            </p>
            <button type="button" onClick={handleRevokeOthers} className="min-h-[44px] px-4 rounded-xl border border-rose-300 text-rose-800 text-sm font-semibold hover:bg-rose-50">
              Revoke All Other Sessions
            </button>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
