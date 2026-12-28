'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { HindiPreviewField, MarathiPreviewField } from '@/components/admin/HindiPreviewField';
import { STALE_TIMES, adminKeys, useAdminContext } from '@/lib/adminQuery';
import {
  AdminCard,
  AdminPageContainer,
  FormField,
  LoadingSkeleton,
  StickySaveBar,
  TextInput,
} from '@/components/admin/AdminUI';

interface HomepageSettings {
  noticeEnabled: boolean;
  noticeTextEn: string;
  noticeTextHi: string;
  noticeTextMr?: string;
  heroLine1En: string;
  heroLine1Hi: string;
  heroLine1Mr?: string;
  heroLine2En: string;
  heroLine2Hi: string;
  heroLine2Mr?: string;
  searchPlaceholderEn: string;
  searchPlaceholderHi: string;
  searchPlaceholderMr?: string;
  popularSearches: string[];
  showQuickAccess: boolean;
  showVisitBanner: boolean;
  [key: string]: unknown;
}

export default function AdminHomepagePage() {
  const queryClient = useQueryClient();
  const ctx = useAdminContext();

  const settingsQuery = useQuery({
    queryKey: adminKeys.settings(),
    queryFn: async ({ signal }) => {
      const res = await apiFetch<HomepageSettings>('/admin/settings', { signal });
      if (!res.ok || !res.data) throw new Error(res.error?.message || 'Failed to load settings');
      return res.data;
    },
    staleTime: STALE_TIMES.settings,
  });

  const [form, setForm] = useState<HomepageSettings | null>(null);
  const [popularInput, setPopularInput] = useState('');
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (settingsQuery.data && !form) {
      queueMicrotask(() => {
        setForm(settingsQuery.data);
        setPopularInput((settingsQuery.data.popularSearches || []).join(', '));
      });
    }
  }, [settingsQuery.data, form]);

  const update = <K extends keyof HomepageSettings>(k: K, val: HomepageSettings[K]) => {
    setForm((prev) => (prev ? { ...prev, [k]: val } : prev));
    setDirty(true);
    ctx?.setHasUnsavedChanges(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!form) return;
      const payload = {
        ...form,
        popularSearches: popularInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      const res = await apiFetch('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(res.error?.message || 'Failed to save homepage settings');
    },
    onSuccess: () => {
      setDirty(false);
      ctx?.setHasUnsavedChanges(false);
      setToast('Homepage settings saved.');
      queryClient.invalidateQueries({ queryKey: adminKeys.settings() });
    },
  });

  if (settingsQuery.isLoading || !form) {
    return <LoadingSkeleton rows={5} />;
  }

  return (
    <AdminPageContainer variant="settings" className="space-y-5 pb-20">
      <p className="text-sm text-[#657572]">
        Customise public homepage notice banner, hero copy, popular search pills, and section visibility.
      </p>

      {toast && (
        <div className="p-3 rounded-xl bg-[#D7F5E9] border border-[#007D69]/20 text-xs font-semibold text-[#103C36]">
          {toast}
        </div>
      )}

      <AdminCard title="Stock Update Notice Strip" description="Shown directly below the public navbar.">
        <div className="space-y-4">
          <label className="inline-flex items-center gap-2 text-sm text-[#172B29]">
            <input
              type="checkbox"
              checked={Boolean(form.noticeEnabled)}
              onChange={(e) => update('noticeEnabled', e.target.checked)}
            />
            <span>Display notice strip on public homepage</span>
          </label>
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Notice Text">
              <TextInput
                value={form.noticeTextEn || ''}
                onChange={(e) => update('noticeTextEn', e.target.value)}
              />
              <HindiPreviewField
                englishValue={form.noticeTextEn || ''}
                hindiValue={form.noticeTextHi || ''}
                onChangeHindi={(v) => update('noticeTextHi', v)}
              />
              <MarathiPreviewField
                englishValue={form.noticeTextEn || ''}
                marathiValue={form.noticeTextMr || ''}
                onChangeMarathi={(v) => update('noticeTextMr', v)}
              />
            </FormField>
          </div>
        </div>
      </AdminCard>

      <AdminCard title="Hero Search & Popular Medicines" description="Headings and quick-search chips.">
        <div className="grid sm:grid-cols-2 gap-4">
          <FormField label="Hero Line 1">
            <TextInput
              value={form.heroLine1En || ''}
              onChange={(e) => update('heroLine1En', e.target.value)}
            />
            <HindiPreviewField
              englishValue={form.heroLine1En || ''}
              hindiValue={form.heroLine1Hi || ''}
              onChangeHindi={(v) => update('heroLine1Hi', v)}
            />
            <MarathiPreviewField
              englishValue={form.heroLine1En || ''}
              marathiValue={form.heroLine1Mr || ''}
              onChangeMarathi={(v) => update('heroLine1Mr', v)}
            />
          </FormField>
          <FormField label="Hero Line 2">
            <TextInput
              value={form.heroLine2En || ''}
              onChange={(e) => update('heroLine2En', e.target.value)}
            />
            <HindiPreviewField
              englishValue={form.heroLine2En || ''}
              hindiValue={form.heroLine2Hi || ''}
              onChangeHindi={(v) => update('heroLine2Hi', v)}
            />
            <MarathiPreviewField
              englishValue={form.heroLine2En || ''}
              marathiValue={form.heroLine2Mr || ''}
              onChangeMarathi={(v) => update('heroLine2Mr', v)}
            />
          </FormField>
          <FormField label="Search Placeholder">
            <TextInput
              value={form.searchPlaceholderEn || ''}
              onChange={(e) => update('searchPlaceholderEn', e.target.value)}
            />
            <HindiPreviewField
              englishValue={form.searchPlaceholderEn || ''}
              hindiValue={form.searchPlaceholderHi || ''}
              onChangeHindi={(v) => update('searchPlaceholderHi', v)}
            />
            <MarathiPreviewField
              englishValue={form.searchPlaceholderEn || ''}
              marathiValue={form.searchPlaceholderMr || ''}
              onChangeMarathi={(v) => update('searchPlaceholderMr', v)}
            />
          </FormField>
        </div>

        <div className="mt-4">
          <FormField
            label="Popular Searches (comma-separated)"
            helper="Example: Dolo 650, Azithromycin, Pan-D, Metformin"
          >
            <TextInput
              value={popularInput}
              onChange={(e) => {
                setPopularInput(e.target.value);
                setDirty(true);
                ctx?.setHasUnsavedChanges(true);
              }}
            />
          </FormField>
        </div>
      </AdminCard>

      <AdminCard title="Homepage Sections" description="Toggle optional homepage sections.">
        <div className="flex flex-wrap gap-6 text-sm text-[#172B29]">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.showQuickAccess !== false}
              onChange={(e) => update('showQuickAccess', e.target.checked)}
            />
            <span>Show Quick Access Cards</span>
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.showVisitBanner !== false}
              onChange={(e) => update('showVisitBanner', e.target.checked)}
            />
            <span>Show Visit the Pharmacy Banner</span>
          </label>
        </div>
      </AdminCard>

      <StickySaveBar
        dirty={dirty}
        saving={saveMutation.isPending}
        onSave={() => saveMutation.mutate()}
        onCancel={() => {
          if (settingsQuery.data) {
            setForm(settingsQuery.data);
            setPopularInput((settingsQuery.data.popularSearches || []).join(', '));
            setDirty(false);
            ctx?.setHasUnsavedChanges(false);
          }
        }}
      />
    </AdminPageContainer>
  );
}
