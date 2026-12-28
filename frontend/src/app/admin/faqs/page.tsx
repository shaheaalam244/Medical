'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { HindiPreviewField, MarathiPreviewField } from '@/components/admin/HindiPreviewField';
import { apiFetch } from '@/lib/api';

interface FaqItem {
  id: string;
  questionEn: string;
  questionHi: string;
  questionMr?: string;
  answerEn: string;
  answerHi: string;
  answerMr?: string;
  sortOrder: number;
  isActive: boolean;
}

export default function AdminFaqsPage() {
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState({
    questionEn: '',
    questionHi: '',
    questionMr: '',
    answerEn: '',
    answerHi: '',
    answerMr: '',
    sortOrder: 1,
    isActive: true,
  });

  const loadFaqs = async () => {
    const res = await apiFetch<{ items: FaqItem[] }>('/admin/faqs');
    if (res.ok && res.data) setFaqs(res.data.items);
  };

  useEffect(() => {
    queueMicrotask(() => {
      void loadFaqs();
    });
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch('/admin/faqs', { method: 'POST', body: JSON.stringify(form) });
    if (res.ok) {
      setMsg('FAQ added.');
      setForm({ questionEn: '', questionHi: '', questionMr: '', answerEn: '', answerHi: '', answerMr: '', sortOrder: faqs.length + 1, isActive: true });
      loadFaqs();
    } else {
      setMsg(res.error?.message || 'Failed to add FAQ');
    }
  };

  const toggleActive = async (f: FaqItem) => {
    await apiFetch(`/admin/faqs/${f.id}`, {
      method: 'PUT',
      body: JSON.stringify({ ...f, isActive: !f.isActive }),
    });
    loadFaqs();
  };

  const handleDelete = async (f: FaqItem) => {
    if (!window.confirm(`Delete FAQ "${f.questionEn}"?`)) return;
    await apiFetch(`/admin/faqs/${f.id}`, { method: 'DELETE' });
    loadFaqs();
  };

  return (
    <AdminShell title="FAQs Management">
      <div className="space-y-6">
        {msg && <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-sm">{msg}</div>}

        <form onSubmit={handleAdd} className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3 text-sm">
          <h2 className="font-bold text-base">Add FAQ</h2>
          <div className="space-y-3">
            <div>
              <input required placeholder="Question (English) *" value={form.questionEn} onChange={(e) => setForm({ ...form, questionEn: e.target.value })} className="w-full min-h-[44px] px-3 rounded-xl border" />
              <HindiPreviewField englishValue={form.questionEn} hindiValue={form.questionHi} onChangeHindi={(v) => setForm({ ...form, questionHi: v })} />
              <MarathiPreviewField englishValue={form.questionEn} marathiValue={form.questionMr} onChangeMarathi={(v) => setForm({ ...form, questionMr: v })} />
            </div>
            <div>
              <textarea required rows={2} placeholder="Answer (English) *" value={form.answerEn} onChange={(e) => setForm({ ...form, answerEn: e.target.value })} className="w-full p-3 rounded-xl border" />
              <HindiPreviewField englishValue={form.answerEn} hindiValue={form.answerHi} onChangeHindi={(v) => setForm({ ...form, answerHi: v })} multiline />
              <MarathiPreviewField englishValue={form.answerEn} marathiValue={form.answerMr} onChangeMarathi={(v) => setForm({ ...form, answerMr: v })} multiline />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <input type="number" min={0} value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} className="w-24 min-h-[40px] px-3 rounded-xl border" />
            <button type="submit" className="min-h-[40px] px-5 rounded-xl bg-[#007555] text-white font-semibold">
              Add FAQ
            </button>
          </div>
        </form>

        <div className="bg-white border border-gray-200 rounded-2xl divide-y">
          {faqs.map((f) => (
            <div key={f.id} className="p-4 flex flex-wrap items-start justify-between gap-3 text-sm">
              <div className="space-y-1 max-w-2xl">
                <p className="font-bold text-gray-900">
                  #{f.sortOrder} {f.questionEn} {!f.isActive && <span className="text-xs px-2 py-0.5 rounded bg-gray-100">Disabled</span>}
                </p>
                {f.questionHi && <p className="text-xs text-gray-600">{f.questionHi}</p>}
                {f.questionMr && <p className="text-xs text-gray-600">{f.questionMr}</p>}
                <p className="text-xs text-gray-700">{f.answerEn}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => toggleActive(f)} className="px-3 py-1.5 rounded-xl border text-xs font-semibold">
                  {f.isActive ? 'Disable' : 'Enable'}
                </button>
                <button type="button" onClick={() => handleDelete(f)} className="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 text-xs font-semibold">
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
