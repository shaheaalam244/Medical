'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { ChevronRight } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { HindiPreviewField, MarathiPreviewField } from '@/components/admin/HindiPreviewField';
import { apiFetch } from '@/lib/api';

interface AdminCategory {
  id: string;
  name: string;
  nameHindi: string;
  nameMarathi?: string;
  slug: string;
  image: string;
  backgroundColor: string;
  displayOrder: number;
  isFeatured: boolean;
  isActive: boolean;
}

export default function AdminCategoriesPage() {
  const [items, setItems] = useState<AdminCategory[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    nameHindi: '',
    nameMarathi: '',
    slug: '',
    image: '',
    backgroundColor: '#FFF4E3',
    displayOrder: 1,
    isFeatured: true,
    isActive: true,
  });

  const loadCategories = async () => {
    const res = await apiFetch<{ items: AdminCategory[] }>('/admin/categories');
    if (res.ok && res.data) setItems(res.data.items);
  };

  useEffect(() => {
    queueMicrotask(() => {
      void loadCategories();
    });
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setForm({
      name: '',
      nameHindi: '',
      nameMarathi: '',
      slug: '',
      image: '',
      backgroundColor: '#FFF4E3',
      displayOrder: items.length + 1,
      isFeatured: true,
      isActive: true,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const payload = {
      ...form,
      slug:
        form.slug.trim() ||
        form.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, ''),
    };
    const res = editingId
      ? await apiFetch(`/admin/categories/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
      : await apiFetch('/admin/categories', {
          method: 'POST',
          body: JSON.stringify(payload),
        });

    if (res.ok) {
      setMsg(editingId ? 'Category updated.' : 'Category created.');
      resetForm();
      loadCategories();
    } else {
      setMsg(res.error?.message || 'Failed to save category');
    }
  };

  const handleImageUpload = async (id: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await apiFetch<{ image: string }>(`/admin/categories/${id}/image`, {
      method: 'POST',
      body: fd,
    });
    setMsg(res.ok ? 'Category image uploaded.' : res.error?.message || 'Image upload failed');
    loadCategories();
  };

  const handleToggleActive = async (c: AdminCategory) => {
    await apiFetch(`/admin/categories/${c.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !c.isActive }),
    });
    loadCategories();
  };

  const handleToggleFeatured = async (c: AdminCategory) => {
    await apiFetch(`/admin/categories/${c.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isFeatured: !c.isFeatured }),
    });
    loadCategories();
  };

  const handleDelete = async (c: AdminCategory) => {
    if (!window.confirm(`Delete category "${c.name}"?`)) return;
    await apiFetch(`/admin/categories/${c.id}`, { method: 'DELETE' });
    loadCategories();
  };

  return (
    <AdminShell title="Category Management">
      <div className="space-y-6">
        {msg && <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-sm">{msg}</div>}

        <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
          <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4 text-sm">
            <h2 className="font-bold text-base">{editingId ? 'Edit Category' : 'Add Category'}</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <input
                  required
                  placeholder="Category Name (English) *"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border"
                />
                <HindiPreviewField
                  englishValue={form.name}
                  hindiValue={form.nameHindi}
                  onChangeHindi={(v) => setForm({ ...form, nameHindi: v })}
                />
                <MarathiPreviewField
                  englishValue={form.name}
                  marathiValue={form.nameMarathi}
                  onChangeMarathi={(v) => setForm({ ...form, nameMarathi: v })}
                />
              </div>
              <input
                placeholder="Slug (auto if blank)"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                className="min-h-[44px] px-3 rounded-xl border self-start"
              />
              <input
                placeholder="Image URL (e.g. /images/categories/vitamins.webp)"
                value={form.image}
                onChange={(e) => setForm({ ...form, image: e.target.value })}
                className="min-h-[44px] px-3 rounded-xl border"
              />
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={form.backgroundColor}
                  onChange={(e) => setForm({ ...form, backgroundColor: e.target.value })}
                  className="h-10 w-14 rounded border"
                />
                <input
                  value={form.backgroundColor}
                  onChange={(e) => setForm({ ...form, backgroundColor: e.target.value })}
                  className="flex-1 min-h-[44px] px-3 rounded-xl border"
                />
              </div>
              <input
                type="number"
                min={0}
                placeholder="Display Order"
                value={form.displayOrder}
                onChange={(e) => setForm({ ...form, displayOrder: Number(e.target.value) })}
                className="min-h-[44px] px-3 rounded-xl border"
              />
            </div>

            <div className="flex flex-wrap gap-4 text-xs font-semibold">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.isFeatured}
                  onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                />
                Featured (shown in top 4 row)
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                Active
              </label>
            </div>

            <div className="flex gap-2">
              <button type="submit" className="min-h-[44px] px-5 rounded-xl bg-[#007555] text-white font-semibold">
                {editingId ? 'Save Changes' : 'Add Category'}
              </button>
              {editingId && (
                <button type="button" onClick={resetForm} className="min-h-[44px] px-4 rounded-xl border">
                  Cancel
                </button>
              )}
            </div>
          </form>

          {/* Live Card Preview */}
          <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3">
            <h3 className="font-bold text-sm">Card Preview</h3>
            <div
              style={{ backgroundColor: form.backgroundColor }}
              className="rounded-[18px] px-5 py-4 h-[128px] flex items-center justify-between gap-3"
            >
              {form.image ? (
                <Image
                  src={form.image}
                  alt="Preview"
                  width={84}
                  height={84}
                  unoptimized
                  className="w-[84px] h-[84px] object-contain shrink-0"
                />
              ) : (
                <div className="w-[84px] h-[84px] rounded-xl bg-black/5 shrink-0" />
              )}
              <span className="flex-1 font-bold text-[18px] text-[#172F2D] leading-[1.3]">
                {form.name || 'Category Name'}
              </span>
              <ChevronRight className="w-[18px] h-[18px] text-[#183D36] shrink-0" />
            </div>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-2xl divide-y">
          {items.map((c) => (
            <div key={c.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="flex items-center gap-3">
                <div
                  style={{ backgroundColor: c.backgroundColor }}
                  className="w-12 h-12 rounded-xl flex items-center justify-center p-1"
                >
                  {c.image && (
                    <Image
                      src={c.image}
                      alt={c.name}
                      width={40}
                      height={40}
                      unoptimized
                      className="w-10 h-10 object-contain"
                    />
                  )}
                </div>
                <div>
                  <p className="font-bold">
                    #{c.displayOrder} {c.name}{' '}
                    {c.isFeatured && <span className="text-xs px-2 py-0.5 rounded bg-emerald-100 text-emerald-900">Featured</span>}{' '}
                    {!c.isActive && <span className="text-xs px-2 py-0.5 rounded bg-gray-100">Disabled</span>}
                  </p>
                  <p className="text-xs text-gray-600">
                    {c.nameHindi || '-'} · {c.nameMarathi || '-'} · slug: <code>{c.slug}</code> · {c.backgroundColor}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <label className="px-3 py-1.5 rounded-xl border text-xs cursor-pointer bg-white">
                  Upload Image
                  <input
                    type="file"
                    className="hidden"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => e.target.files?.[0] && handleImageUpload(c.id, e.target.files[0])}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(c.id);
                    setForm({
                      name: c.name,
                      nameHindi: c.nameHindi,
                      nameMarathi: c.nameMarathi || '',
                      slug: c.slug,
                      image: c.image,
                      backgroundColor: c.backgroundColor,
                      displayOrder: c.displayOrder,
                      isFeatured: c.isFeatured,
                      isActive: c.isActive,
                    });
                  }}
                  className="px-3 py-1.5 rounded-xl border text-xs font-semibold"
                >
                  Edit
                </button>
                <button type="button" onClick={() => handleToggleFeatured(c)} className="px-3 py-1.5 rounded-xl border text-xs">
                  {c.isFeatured ? 'Unfeature' : 'Feature'}
                </button>
                <button type="button" onClick={() => handleToggleActive(c)} className="px-3 py-1.5 rounded-xl border text-xs">
                  {c.isActive ? 'Disable' : 'Enable'}
                </button>
                <button type="button" onClick={() => handleDelete(c)} className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 text-xs">
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AdminShell>
  );
}
