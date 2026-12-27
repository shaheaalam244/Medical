'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, ImagePlus, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { STALE_TIMES, adminKeys, useAdminContext } from '@/lib/adminQuery';
import { MedicineImage } from '@/components/MedicineImage';
import {
  AdminCard,
  AdminPageContainer,
  EmptyState,
  FormField,
  LoadingSkeleton,
  SelectInput,
  StatusBadge,
  TextInput,
} from '@/components/admin/AdminUI';

interface MedicineDetail {
  id: string;
  sku: string;
  medicineName: string;
  genericName: string;
  salt: string;
  strength: string;
  form: string;
  categorySlug: string;
  imageUrl: string;
  isFeatured: boolean;
  homepageOrder: number;
  manufacturer: string;
  packSize: string;
  unit: string;
  mrpPaise: number;
  sellingPricePaise: number;
  purchasePricePaise: number;
  status: 'active' | 'archived';
  version: number;
}

export default function EditMedicinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const router = useRouter();
  const ctx = useAdminContext();

  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [form, setForm] = useState({
    medicineName: '',
    genericName: '',
    salt: '',
    strength: '',
    form: 'Tablet',
    categorySlug: '',
    imageUrl: '',
    isFeatured: false,
    homepageOrder: '1',
    manufacturer: '',
    packSize: '',
    unit: '',
    mrpRupees: '',
    sellingRupees: '',
    purchaseRupees: '',
    priceChangeReason: '',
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

  const medQuery = useQuery({
    queryKey: adminKeys.medicineDetail(id),
    queryFn: async ({ signal }) => {
      const res = await apiFetch<{ item: MedicineDetail }>(`/admin/medicines/${id}`, { signal });
      if (!res.ok || !res.data) throw new Error(res.error?.message || 'Medicine not found');
      return res.data.item;
    },
    staleTime: STALE_TIMES.medicines,
  });

  const med = medQuery.data ?? null;

  const setUnsaved = ctx?.setHasUnsavedChanges;

  useEffect(() => {
    if (!med) return;
    queueMicrotask(() => {
      setForm({
        medicineName: med.medicineName,
      genericName: med.genericName || '',
      salt: med.salt,
      strength: med.strength,
      form: med.form,
      categorySlug: med.categorySlug || '',
      imageUrl: med.imageUrl || '',
      isFeatured: Boolean(med.isFeatured),
      homepageOrder:
        med.homepageOrder && med.homepageOrder < 999 ? String(med.homepageOrder) : '1',
      manufacturer: med.manufacturer,
      packSize: med.packSize,
      unit: med.unit,
      mrpRupees: (med.mrpPaise / 100).toFixed(2),
      sellingRupees: (med.sellingPricePaise / 100).toFixed(2),
      purchaseRupees: (med.purchasePricePaise / 100).toFixed(2),
      priceChangeReason: '',
    });
    setUnsaved?.(false);
    });
  }, [med, setUnsaved]);

  const updateField = (k: keyof typeof form, v: string | boolean) => {
    setForm((p) => ({ ...p, [k]: v }));
    ctx?.setHasUnsavedChanges(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!med) return;
    setMsg(null);
    setSaving(true);
    const res = await apiFetch<{ item: MedicineDetail }>(`/admin/medicines/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        sku: med.sku,
        medicineName: form.medicineName,
        genericName: form.genericName,
        salt: form.salt,
        strength: form.strength,
        form: form.form,
        categorySlug: form.categorySlug,
        imageUrl: form.imageUrl,
        isFeatured: form.isFeatured,
        homepageOrder: form.isFeatured ? Number(form.homepageOrder) || 1 : 999,
        manufacturer: form.manufacturer,
        packSize: form.packSize,
        unit: form.unit,
        mrpPaise: Math.round(Number(form.mrpRupees) * 100),
        sellingPricePaise: Math.round(Number(form.sellingRupees) * 100),
        purchasePricePaise: Math.round(Number(form.purchaseRupees || '0') * 100),
        priceChangeReason: form.priceChangeReason,
        version: med.version,
      }),
    });
    setSaving(false);
    if (!res.ok) {
      setMsg({ type: 'err', text: res.error?.message || 'Save failed' });
      return;
    }
    ctx?.setHasUnsavedChanges(false);
    setMsg({ type: 'ok', text: 'Medicine updated.' });
    queryClient.invalidateQueries({ queryKey: adminKeys.medicineDetail(id) });
    queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'medicines'] });
    queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
  };

  const handleImageUpload = async (file: File) => {
    setUploading(true);
    const fd = new FormData();
    fd.append('file', file);
    const res = await apiFetch<{ imageUrl: string }>(`/admin/medicines/${id}/image`, {
      method: 'POST',
      body: fd,
    });
    setUploading(false);
    if (res.ok && res.data) {
      setForm((p) => ({ ...p, imageUrl: res.data!.imageUrl }));
      setMsg({ type: 'ok', text: 'Product image updated.' });
      queryClient.invalidateQueries({ queryKey: adminKeys.medicineDetail(id) });
      queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'medicines'] });
    } else {
      setMsg({ type: 'err', text: res.error?.message || 'Image upload failed' });
    }
  };

  const handleRemoveImage = async () => {
    if (!window.confirm('Remove product image?')) return;
    const res = await apiFetch(`/admin/medicines/${id}/image`, { method: 'DELETE' });
    if (res.ok) {
      setForm((p) => ({ ...p, imageUrl: '' }));
      setMsg({ type: 'ok', text: 'Product image removed.' });
      queryClient.invalidateQueries({ queryKey: adminKeys.medicineDetail(id) });
      queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'medicines'] });
    }
  };

  const handleMoveToRecycleBin = async () => {
    if (!med) return;
    if (!window.confirm(`Move "${med.medicineName}" to Recycle Bin?`)) return;
    const res = await apiFetch(`/admin/medicines/${id}/recycle`, { method: 'POST' });
    if (res.ok) {
      queryClient.invalidateQueries({ queryKey: [...adminKeys.all, 'medicines'] });
      queryClient.invalidateQueries({ queryKey: adminKeys.dashboard() });
      router.push('/admin/medicines');
    } else {
      setMsg({ type: 'err', text: res.error?.message || 'Unable to move medicine to Recycle Bin.' });
    }
  };

  if (medQuery.isLoading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (medQuery.isError || !med) {
    return (
      <EmptyState
        title="Medicine not found"
        description="This medicine may have been removed or the ID is invalid."
        action={
          <Link
            href="/admin/medicines"
            className="px-4 py-2 rounded-xl bg-[#007D69] text-white text-xs font-semibold"
          >
            Back to Medicines
          </Link>
        }
      />
    );
  }

  return (
    <AdminPageContainer variant="form" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-white border border-[#E2E8E5] text-[#536563]">
            SKU: {med.sku}
          </span>
          <StatusBadge tone={med.status === 'active' ? 'success' : 'neutral'}>
            {med.status === 'active' ? 'Active' : 'Archived'}
          </StatusBadge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/admin/stock?q=${encodeURIComponent(med.sku)}`}
            className="h-[38px] px-3.5 rounded-xl border border-[#E2E8E5] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29] inline-flex items-center"
          >
            Manage Stock &amp; Batches
          </Link>
          <button
            type="button"
            onClick={handleMoveToRecycleBin}
            className="h-[38px] px-3.5 rounded-xl border border-[#E2E8E5] bg-white hover:bg-rose-50 text-xs font-semibold text-[#C43D42] inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Move to Recycle Bin</span>
          </button>
        </div>
      </div>

      {msg && (
        <div
          className={`p-3 rounded-xl text-xs border ${
            msg.type === 'ok'
              ? 'bg-[#D7F5E9] border-[#007D69]/20 text-[#103C36]'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="grid w-full grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(260px,30%)_minmax(0,1fr)]">
        {/* Left Column: Product Image & Website Visibility */}
        <div className="space-y-5 min-w-0">
          <AdminCard title="Product Image">
            <div className="space-y-3">
              <MedicineImage
                variant="detail"
                imageUrl={form.imageUrl}
                medicineName={form.medicineName || 'Medicine preview'}
                form={form.form}
                packSize={form.packSize}
                unit={form.unit}
                showIllustrativeLabel
                illustrativeText="Automatic illustration (no photo uploaded)"
                className="aspect-square max-h-[240px] mx-auto w-full"
              />
              <label className="w-full h-[42px] px-3 rounded-xl border border-[#E2E8E5] bg-white hover:bg-[#F5F7F8] text-xs font-semibold text-[#172B29] flex items-center justify-center gap-1.5 cursor-pointer">
                <ImagePlus className="w-4 h-4 text-[#007D69]" />
                <span>
                  {uploading ? 'Uploading...' : form.imageUrl ? 'Replace Image' : 'Upload Image'}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleImageUpload(file);
                  }}
                />
              </label>
              {form.imageUrl && (
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  className="w-full h-[38px] px-3 rounded-xl border border-rose-200 text-xs font-semibold text-[#C43D42] hover:bg-rose-50 flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove Image</span>
                </button>
              )}
            </div>
          </AdminCard>

          <AdminCard title="Website Visibility">
            <div className="space-y-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#536563]">Product Status</span>
                <StatusBadge tone={med.status === 'active' ? 'success' : 'neutral'}>
                  {med.status === 'active' ? 'Active' : 'Archived'}
                </StatusBadge>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-[#172B29] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isFeatured}
                  onChange={(e) => updateField('isFeatured', e.target.checked)}
                  className="w-4 h-4 accent-[#007D69]"
                />
                <span>Feature on Homepage</span>
              </label>

              {form.isFeatured && (
                <FormField label="Homepage Position">
                  <TextInput
                    type="number"
                    min="1"
                    value={form.homepageOrder}
                    onChange={(e) => updateField('homepageOrder', e.target.value)}
                  />
                </FormField>
              )}

              <Link
                href={`/medicines/${med.id}`}
                target="_blank"
                className="w-full h-[40px] px-3 rounded-xl border border-[#E2E8E5] bg-[#F5F8F7] hover:bg-[#E5F6F1] text-xs font-semibold text-[#007D69] flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Product Preview</span>
              </Link>
            </div>
          </AdminCard>
        </div>

        {/* Right Column: Medicine Information Form */}
        <AdminCard title="Medicine Information" className="min-w-0">
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <FormField label="Medicine Name" required>
                <TextInput
                  required
                  value={form.medicineName}
                  onChange={(e) => updateField('medicineName', e.target.value)}
                />
              </FormField>
              <FormField label="Generic Name">
                <TextInput
                  value={form.genericName}
                  onChange={(e) => updateField('genericName', e.target.value)}
                />
              </FormField>
              <FormField label="Composition / Salt" required>
                <TextInput
                  required
                  value={form.salt}
                  onChange={(e) => updateField('salt', e.target.value)}
                />
              </FormField>
              <FormField label="Strength">
                <TextInput
                  value={form.strength}
                  onChange={(e) => updateField('strength', e.target.value)}
                />
              </FormField>
              <FormField label="Dosage Form">
                <SelectInput
                  value={form.form}
                  onChange={(e) => updateField('form', e.target.value)}
                >
                  {['Tablet', 'Capsule', 'Syrup', 'Cream', 'Drops', 'Injection', 'Ointment', 'Device', 'Other'].map(
                    (f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    )
                  )}
                </SelectInput>
              </FormField>
              <FormField label="Category">
                <SelectInput
                  value={form.categorySlug}
                  onChange={(e) => updateField('categorySlug', e.target.value)}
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
                  onChange={(e) => updateField('manufacturer', e.target.value)}
                />
              </FormField>
              <FormField label="Pack Size" required>
                <TextInput
                  required
                  value={form.packSize}
                  onChange={(e) => updateField('packSize', e.target.value)}
                />
              </FormField>
              <FormField label="Unit" required>
                <TextInput
                  required
                  value={form.unit}
                  onChange={(e) => updateField('unit', e.target.value)}
                />
              </FormField>
              <FormField label="MRP (₹)" required>
                <TextInput
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.mrpRupees}
                  onChange={(e) => updateField('mrpRupees', e.target.value)}
                />
              </FormField>
              <FormField label="Selling Price (₹)" required>
                <TextInput
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.sellingRupees}
                  onChange={(e) => updateField('sellingRupees', e.target.value)}
                />
              </FormField>
              <FormField label="Purchase Price (₹, admin only)">
                <TextInput
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.purchaseRupees}
                  onChange={(e) => updateField('purchaseRupees', e.target.value)}
                />
              </FormField>
            </div>

            <FormField label="Price Change Reason">
              <TextInput
                placeholder="Optional note if price changed"
                value={form.priceChangeReason}
                onChange={(e) => updateField('priceChangeReason', e.target.value)}
              />
            </FormField>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="h-[44px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
              <Link
                href="/admin/medicines"
                className="h-[44px] px-4 rounded-xl border border-[#E2E8E5] inline-flex items-center text-sm text-[#536563] hover:bg-[#F5F7F8]"
              >
                Back to Medicines
              </Link>
            </div>
          </form>
        </AdminCard>
      </div>
    </AdminPageContainer>
  );
}
