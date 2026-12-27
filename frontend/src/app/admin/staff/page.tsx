'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { apiFetch } from '@/lib/api';

interface StaffItem {
  id: string;
  username: string;
  displayName: string;
  role: 'owner' | 'manager' | 'staff';
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export default function AdminStaffPage() {
  const [items, setItems] = useState<StaffItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    username: '',
    displayName: '',
    role: 'staff' as 'owner' | 'manager' | 'staff',
    password: '',
  });
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadStaff = () => {
    apiFetch<{ items: StaffItem[] }>('/admin/staff')
      .then((res) => {
        if (res.ok && res.data) setItems(res.data.items);
        else setMsg({ type: 'err', text: res.error?.message || 'Unable to load staff accounts' });
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadStaff();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await apiFetch('/admin/staff', {
      method: 'POST',
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setForm({ username: '', displayName: '', role: 'staff', password: '' });
      setMsg({ type: 'ok', text: 'Staff account created.' });
      loadStaff();
    } else {
      setMsg({ type: 'err', text: res.error?.message || 'Failed to create staff account' });
    }
  };

  const toggleActive = async (s: StaffItem) => {
    const action = s.isActive ? 'disable' : 'enable';
    if (!window.confirm(`Are you sure you want to ${action} ${s.displayName}?`)) return;
    const res = await apiFetch(`/admin/staff/${s.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !s.isActive }),
    });
    if (res.ok) {
      setMsg({ type: 'ok', text: `Account ${s.isActive ? 'disabled' : 'enabled'}.` });
      loadStaff();
    } else {
      setMsg({ type: 'err', text: res.error?.message || 'Update failed' });
    }
  };

  const changeRole = async (s: StaffItem, role: 'owner' | 'manager' | 'staff') => {
    const res = await apiFetch(`/admin/staff/${s.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    if (res.ok) {
      setMsg({ type: 'ok', text: `Role updated to ${role}.` });
      loadStaff();
    } else {
      setMsg({ type: 'err', text: res.error?.message || 'Role update failed' });
    }
  };

  const handleResetPassword = async (s: StaffItem) => {
    const newPassword = window.prompt(`Enter new password (min 10 chars) for ${s.username}:`);
    if (!newPassword) return;
    const res = await apiFetch(`/admin/staff/${s.id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    });
    if (res.ok) {
      setMsg({ type: 'ok', text: `Password reset and sessions revoked for ${s.username}.` });
    } else {
      setMsg({ type: 'err', text: res.error?.message || 'Password reset failed' });
    }
  };

  return (
    <AdminShell title="Staff Management">
      <div className="space-y-6">
        {msg && (
          <div
            className={`p-3 rounded-xl text-sm border ${
              msg.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {msg.text}
          </div>
        )}

        <form
          onSubmit={handleCreate}
          className="bg-white border border-[#E3E9E7] rounded-[14px] p-5 space-y-4"
        >
          <h2 className="font-bold text-base text-[#172B29]">Create Staff Account</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
            <input
              required
              minLength={3}
              placeholder="Username (e.g. rahul)"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              className="h-[42px] px-3 rounded-xl border border-[#E3E9E7]"
            />
            <input
              required
              minLength={2}
              placeholder="Full Name"
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              className="h-[42px] px-3 rounded-xl border border-[#E3E9E7]"
            />
            <select
              value={form.role}
              onChange={(e) =>
                setForm({ ...form, role: e.target.value as 'owner' | 'manager' | 'staff' })
              }
              className="h-[42px] px-3 rounded-xl border border-[#E3E9E7] bg-white"
            >
              <option value="staff">Staff (Stock updates only)</option>
              <option value="manager">Manager (Inventory &amp; Review)</option>
              <option value="owner">Owner (Full access)</option>
            </select>
            <input
              required
              type="password"
              minLength={10}
              placeholder="Initial Password (min 10 chars)"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="h-[42px] px-3 rounded-xl border border-[#E3E9E7]"
            />
          </div>
          <button
            type="submit"
            className="h-[42px] px-5 rounded-xl bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold"
          >
            Create Staff Account
          </button>
        </form>

        <div className="bg-white border border-[#E3E9E7] rounded-[14px] overflow-hidden">
          {loading ? (
            <div className="p-6 text-sm text-[#536563]">Loading staff accounts...</div>
          ) : (
            <div className="divide-y divide-[#E3E9E7]">
              {items.map((s) => (
                <div
                  key={s.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <p className="font-bold text-[#172B29]">
                      {s.displayName}{' '}
                      <span className="text-xs font-normal text-[#536563]">(@{s.username})</span>
                      {!s.isActive && (
                        <span className="ml-2 px-2 py-0.5 rounded-full text-[11px] bg-rose-100 text-[#C43D42] font-semibold">
                          Disabled
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[#536563] mt-0.5">
                      Last sign in:{' '}
                      {s.lastLoginAt ? new Date(s.lastLoginAt).toLocaleString('en-IN') : 'Never'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Role for ${s.username}`}
                      value={s.role}
                      onChange={(e) =>
                        changeRole(s, e.target.value as 'owner' | 'manager' | 'staff')
                      }
                      className="h-[36px] px-2.5 rounded-lg border border-[#E3E9E7] text-xs bg-white"
                    >
                      <option value="staff">Staff</option>
                      <option value="manager">Manager</option>
                      <option value="owner">Owner</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleResetPassword(s)}
                      className="h-[36px] px-3 rounded-lg border border-[#E3E9E7] text-xs font-semibold hover:bg-[#F5F7F8]"
                    >
                      Reset Password
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleActive(s)}
                      className={`h-[36px] px-3 rounded-lg border text-xs font-semibold ${
                        s.isActive
                          ? 'border-rose-200 text-[#C43D42] hover:bg-rose-50'
                          : 'border-emerald-200 text-[#15805D] hover:bg-emerald-50'
                      }`}
                    >
                      {s.isActive ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
