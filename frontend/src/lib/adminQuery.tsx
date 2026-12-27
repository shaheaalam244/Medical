'use client';

import React, { createContext, useContext, useState } from 'react';
import { usePathname } from 'next/navigation';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, setCsrfToken } from '@/lib/api';
import { AdminUserInfo } from '@/types/api';

export const adminKeys = {
  all: ['admin'] as const,
  auth: () => [...adminKeys.all, 'auth'] as const,
  brand: () => ['public', 'brand'] as const,
  notifications: () => [...adminKeys.all, 'notifications'] as const,
  dashboard: () => [...adminKeys.all, 'dashboard'] as const,
  settings: () => [...adminKeys.all, 'settings'] as const,
  categories: () => [...adminKeys.all, 'categories'] as const,
  medicines: (params: Record<string, unknown>) => [...adminKeys.all, 'medicines', params] as const,
  medicineDetail: (id: string) => [...adminKeys.all, 'medicines', 'detail', id] as const,
  stock: (params: Record<string, unknown>) => [...adminKeys.all, 'stock', params] as const,
  expiryAlerts: (params: Record<string, unknown>) => [...adminKeys.all, 'expiry-alerts', params] as const,
  reviews: () => [...adminKeys.all, 'reviews'] as const,
  licences: () => [...adminKeys.all, 'licences'] as const,
  pharmacists: () => [...adminKeys.all, 'pharmacists'] as const,
  faqs: () => [...adminKeys.all, 'faqs'] as const,
  staff: () => [...adminKeys.all, 'staff'] as const,
  audit: (params: Record<string, unknown>) => [...adminKeys.all, 'audit', params] as const,
  reports: () => [...adminKeys.all, 'reports'] as const,
};

export const STALE_TIMES = {
  settings: 5 * 60 * 1000,
  categories: 5 * 60 * 1000,
  licencesAndPharmacists: 3 * 60 * 1000,
  dashboard: 20 * 1000,
  medicines: 45 * 1000,
  inventory: 15 * 1000,
  notifications: 60 * 1000,
};

interface AdminContextValue {
  user: AdminUserInfo | null;
  authLoading: boolean;
  brand: { storeName: string; logoUrl: string | null };
  lang: 'en' | 'hi';
  setLang: (lang: 'en' | 'hi') => void;
  hasUnsavedChanges: boolean;
  setHasUnsavedChanges: (dirty: boolean) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (c: boolean) => void;
  shellMounted: boolean;
  logout: () => Promise<void>;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function useAdminContext() {
  return useContext(AdminContext);
}

function AdminSessionProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLoginPage = pathname === '/admin/login';
  const queryClient = useQueryClient();
  const [lang, setLangState] = useState<'en' | 'hi'>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('sp_admin_lang');
      if (saved === 'hi') return 'hi';
    }
    return 'en';
  });
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const authQuery = useQuery({
    queryKey: adminKeys.auth(),
    queryFn: async ({ signal }) => {
      const res = await apiFetch<{ user: AdminUserInfo; csrfToken: string }>('/auth/me', { signal });
      if (!res.ok || !res.data) {
        return null;
      }
      setCsrfToken(res.data.csrfToken);
      const pref = res.data.user.preferredLanguage;
      if (pref === 'en' || pref === 'hi') {
        setLangState(pref);
      }
      return res.data.user;
    },
    enabled: !isLoginPage,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const brandQuery = useQuery({
    queryKey: adminKeys.brand(),
    queryFn: async ({ signal }) => {
      const res = await apiFetch<{ storeName: string; logoUrl: string | null }>('/public/brand', { signal });
      return res.ok && res.data ? res.data : { storeName: 'Medical Store', logoUrl: null };
    },
    staleTime: STALE_TIMES.settings,
  });

  const setLang = (next: 'en' | 'hi') => {
    setLangState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('sp_admin_lang', next);
    }
  };

  const logout = async () => {
    await apiFetch('/auth/logout', { method: 'POST' });
    setCsrfToken('');
    queryClient.clear();
  };

  return (
    <AdminContext.Provider
      value={{
        user: authQuery.data ?? null,
        authLoading: authQuery.isLoading,
        brand: brandQuery.data ?? { storeName: 'Medical Store', logoUrl: null },
        lang,
        setLang,
        hasUnsavedChanges,
        setHasUnsavedChanges,
        sidebarCollapsed,
        setSidebarCollapsed,
        shellMounted: true,
        logout,
      }}
    >
      {children}
    </AdminContext.Provider>
  );
}

export function AdminQueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            retry: 1,
            staleTime: 30 * 1000,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AdminSessionProvider>{children}</AdminSessionProvider>
    </QueryClientProvider>
  );
}
