'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { STALE_TIMES, adminKeys, useAdminContext } from '@/lib/adminQuery';
import { MedicineImage } from '@/components/MedicineImage';
import {
  AdminCard,
  AdminPageContainer,
  FormField,
  SelectInput,
  TextInput,
} from '@/components/admin/AdminUI';

export default function NewMedicinePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const ctx = useAdminContext();

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<
    {
      id: string;
      medicineName: string;
      genericName: string;
      salt: string;
      strength: string;
      form: string;
      categorySlug: string;
      manufacturer: string;
      packSize: string;
      unit: string;
    }[]
  >([]);
  const [form, setForm] = useState({
    sku: '',
    medicineName: '',
    genericName: '',
    salt: '',
    strength: '',
    form: 'Tablet',
    categorySlug: '',
    manufacturer: '',
    packSize: '10 Tablets',
    unit: 'Strip',
    mrpRupees: '',
    sellingRupees: '',
    purchaseRupees: '',
    isFeatured: false,
    homepageOrder: '1',
  });

  const categoriesQuery = useQuery({
    queryKey: adminKeys.categories(),
    queryFn: async ({ signal }) => {
      const res = await apiFetch<{ items: { slug: string; name: string }[] }>('/admin/categories', {
        signal,
      });
      return res.ok && res.data ? res.data.items : [];
    },
    staleTime: STALE_TIMES.categories,
  });

  const update = (k: keyof typeof form, v: string | boolean) => {
    setForm((p) => ({ ...p, [k]: v }));
    ctx?.setHasUnsavedChanges(true);
  };

  useEffect(() => {
    const q = form.medicineName.trim();
    if (q.length < 3) {
      queueMicrotask(() => setSuggestions([]));
      return;
    }
    const t = setTimeout(async () => {
      const res = await apiFetch<{ items: typeof suggestions }>(
        `/admin/medicines/suggestions?q=${encodeURIComponent(q)}`
      );
      if (res.ok && res.data) setSuggestions(res.data.items);
    }, 300);
    return () => clearTimeout(t);
  }, [form.medicineName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const res = await apiFetch<{ id: string }>('/admin/medicines', {
      method: 'POST',
      body: JSON.stringify({
        sku: form.sku,
        medicineName: form.medicineName,
        genericName: form.genericName,
        salt: form.salt,
        strength: form.strength,
        form: form.form,
        categorySlug: form.categorySlug,
        manufacturer: form.manufacturer,
        packSize: form.packSize,
        unit: form.unit,
        mrpPaise: Math.round(Number(form.mrpRupees) * 100),
        sellingPricePaise: Math.round(Number(form.sellingRupees) * 100),
        purchasePricePaise: Math.round(Number(form.purchaseRupees || '0') * 100),
        isFeatured: form.isFeatured,
        homepageOrder: form.isFeatured ? Number(form.homepageOrder) || 1 : 999,
      }),
    });
    setSaving(false);
    if (!res.ok || !res.data) {
      setError(res.error?.message || 'Failed to add medicine');
      return;
    }
    ctx?.setHasUnsavedChanges(false);
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'medicines'] });
    queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
    router.push(`/admin/medicines/${res.data.id}/edit`);
  };

  return (
    <AdminPageContainer variant="simpleForm">
      <AdminCard title="Medicine Information">
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900">
              {error}
            </div>
          )}

          <div className="flex items-center gap-4 p-3.5 rounded-xl bg-[#F5FAF8] border border-[#DCE6E1]">
            <MedicineImage
              variant="thumb"
              size={64}
              medicineName={form.medicineName || 'New medicine'}
              form={form.form}
              packSize={form.packSize}
              unit={form.unit}
            />
            <div>
              <p className="text-xs font-bold text-[#172B29]">Automatic Dosage-Form Preview</p>
              <p className="text-[11px] text-[#657572] mt-0.5">
                Updates automatically from Dosage Form ({form.form}). You can upload a product photo after saving.
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="SKU" required>
              <TextInput required value={form.sku} onChange={(e) => update('sku', e.target.value)} />
            </FormField>
            <FormField label="Medicine Name" required>
              <TextInput
                required
                value={form.medicineName}
                onChange={(e) => update('medicineName', e.target.value)}
              />
              {suggestions.length > 0 && (
                <div className="mt-1.5 rounded-xl border border-[#BBE5D8] bg-[#E5F6F1]/50 p-2.5 space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#007D69]">
                    Suggested from verified catalogue (click to fill missing details):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {suggestions.slice(0, 4).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setForm((p) => ({
                            ...p,
                            genericName: p.genericName || s.genericName,
                            salt: p.salt || s.salt,
                            strength: p.strength || s.strength,
                            form: s.form || p.form,
                            categorySlug: p.categorySlug || s.categorySlug,
                            manufacturer: p.manufacturer || s.manufacturer,
                            packSize: p.packSize || s.packSize,
                            unit: s.unit || p.unit,
                          }));
                          setSuggestions([]);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white border border-[#E2E9E6] hover:border-[#007D69] text-[11px] font-medium text-[#172B29]"
                      >
                        {s.medicineName} · {s.manufacturer}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </FormField>
            <FormField label="Generic Name">
              <TextInput
                value={form.genericName}
                onChange={(e) => update('genericName', e.target.value)}
              />
            </FormField>
            <FormField label="Composition / Salt" required>
              <TextInput
                required
                value={form.salt}
                onChange={(e) => update('salt', e.target.value)}
              />
            </FormField>
            <FormField label="Strength">
              <TextInput
                value={form.strength}
                onChange={(e) => update('strength', e.target.value)}
              />
            </FormField>
            <FormField label="Dosage Form">
              <SelectInput value={form.form} onChange={(e) => update('form', e.target.value)}>
                {[
                  'Tablet',
                  'Capsule',
                  'Syrup',
                  'Suspension',
                  'Cream',
                  'Ointment',
                  'Gel',
                  'Injection',
                  'Eye Drops',
                  'Ear Drops',
                  'Nasal Drops',
                  'Nasal Spray',
                  'Powder',
                  'Sachet',
                  'ORS',
                  'Inhaler',
                  'Solution',
                  'Lotion',
                  'Spray',
                  'Insulin Pen',
                  'Insulin Vial',
                  'Glucometer',
                  'Thermometer',
                  'Bandage',
                  'Other',
                ].map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <FormField label="Category">
              <SelectInput
                value={form.categorySlug}
                onChange={(e) => update('categorySlug', e.target.value)}
              >
                <option value="">Uncategorised</option>
                {(categoriesQuery.data || []).map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <FormField label="Manufacturer" required>
              <TextInput
                required
                value={form.manufacturer}
                onChange={(e) => update('manufacturer', e.target.value)}
              />
            </FormField>
            <FormField label="Pack Size" required>
              <TextInput
                required
                value={form.packSize}
                onChange={(e) => update('packSize', e.target.value)}
              />
            </FormField>
            <FormField label="Unit" required>
              <TextInput
                required
                value={form.unit}
                onChange={(e) => update('unit', e.target.value)}
              />
            </FormField>
            <FormField label="MRP (₹)" required>
              <TextInput
                type="number"
                step="0.01"
                min="0"
                required
                value={form.mrpRupees}
                onChange={(e) => update('mrpRupees', e.target.value)}
              />
            </FormField>
            <FormField label="Selling Price (₹)" required>
              <TextInput
                type="number"
                step="0.01"
                min="0"
                required
                value={form.sellingRupees}
                onChange={(e) => update('sellingRupees', e.target.value)}
              />
            </FormField>
            <FormField label="Purchase Price (₹, admin only)">
              <TextInput
                type="number"
                step="0.01"
                min="0"
                value={form.purchaseRupees}
                onChange={(e) => update('purchaseRupees', e.target.value)}
              />
            </FormField>
            {form.isFeatured && (
              <FormField label="Homepage Position">
                <TextInput
                  type="number"
                  min="1"
                  value={form.homepageOrder}
                  onChange={(e) => update('homepageOrder', e.target.value)}
                />
              </FormField>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-[#172B29]">
            <input
              type="checkbox"
              checked={form.isFeatured}
              onChange={(e) => update('isFeatured', e.target.checked)}
              className="w-4 h-4 accent-[#007D69]"
            />
            <span>Feature on Homepage</span>
          </label>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="h-[44px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold disabled:opacity-50"
            >
              {saving ? 'Creating...' : 'Create Medicine'}
            </button>
            <Link
              href="/admin/medicines"
              className="h-[44px] px-4 rounded-xl border border-[#E2E8E5] inline-flex items-center text-sm text-[#536563] hover:bg-[#F5F7F8]"
            >
              Cancel
            </Link>
          </div>
        </form>
      </AdminCard>
    </AdminPageContainer>
  );
}
