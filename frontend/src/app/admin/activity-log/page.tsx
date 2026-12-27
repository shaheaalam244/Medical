'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { apiFetch } from '@/lib/api';

interface AuditItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  actor: string;
  requestId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: string;
}

export default function AdminActivityPage() {
  const [items, setItems] = useState<AuditItem[]>([]);
  const [actionFilter, setActionFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selected, setSelected] = useState<AuditItem | null>(null);

  const loadAudit = async () => {
    const p = new URLSearchParams({ limit: '100' });
    if (actionFilter.trim()) p.set('action', actionFilter.trim());
    if (fromDate) p.set('from', fromDate);
    if (toDate) p.set('to', toDate);
    const res = await apiFetch<{ items: AuditItem[] }>(`/admin/audit?${p.toString()}`);
    if (res.ok && res.data) setItems(res.data.items);
  };

  useEffect(() => {
    const p = new URLSearchParams({ limit: '100' });
    apiFetch<{ items: AuditItem[] }>(`/admin/audit?${p.toString()}`).then((res) => {
      if (res.ok && res.data) setItems(res.data.items);
    });
  }, []);

  return (
    <AdminShell title="Activity & Audit Log">
      <div className="space-y-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadAudit();
          }}
          className="bg-white border border-gray-200 rounded-2xl p-4 flex flex-wrap items-end gap-3 text-sm"
        >
          <div>
            <label className="block text-xs font-semibold mb-1">Action Filter</label>
            <input placeholder="e.g. auth, batch, settings" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} className="min-h-[40px] px-3 rounded-xl border" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">From</label>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="min-h-[40px] px-3 rounded-xl border" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">To</label>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="min-h-[40px] px-3 rounded-xl border" />
          </div>
          <button type="submit" className="min-h-[40px] px-4 rounded-xl bg-[#067766] text-white text-xs font-semibold">
            Filter
          </button>
        </form>

        <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
          <div className="bg-white border border-gray-200 rounded-2xl divide-y text-sm">
            {items.length === 0 ? (
              <div className="p-6 text-gray-500">No audit events match this filter.</div>
            ) : (
              items.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelected(a)}
                  className="w-full text-left p-4 hover:bg-[#F6F9F8] flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-semibold text-gray-900">{a.summary}</p>
                    <p className="text-xs text-gray-500">{a.action} · by {a.actor}</p>
                  </div>
                  <span className="text-xs text-gray-500">{new Date(a.createdAt).toLocaleString('en-IN')}</span>
                </button>
              ))
            )}
          </div>

          <aside className="bg-white border border-gray-200 rounded-2xl p-5 text-xs space-y-3">
            <h2 className="font-bold text-sm text-gray-900">Event Detail (Redacted)</h2>
            {!selected ? (
              <p className="text-gray-500">Select an event to inspect details.</p>
            ) : (
              <div className="space-y-2">
                <p><b>Action:</b> {selected.action}</p>
                <p><b>Entity:</b> {selected.entityType} ({selected.entityId})</p>
                <p><b>Actor:</b> {selected.actor}</p>
                <p><b>Request ID:</b> {selected.requestId}</p>
                {selected.before && (
                  <div>
                    <p className="font-semibold">Before:</p>
                    <pre className="p-2 bg-gray-50 rounded overflow-x-auto">{JSON.stringify(selected.before, null, 2)}</pre>
                  </div>
                )}
                {selected.after && (
                  <div>
                    <p className="font-semibold">After:</p>
                    <pre className="p-2 bg-gray-50 rounded overflow-x-auto">{JSON.stringify(selected.after, null, 2)}</pre>
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>
    </AdminShell>
  );
}
