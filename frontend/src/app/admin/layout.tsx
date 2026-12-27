'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { AdminQueryProvider } from '@/lib/adminQuery';
import { AdminShell } from '@/components/AdminShell';

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLogin = pathname === '/admin/login';

  return (
    <AdminQueryProvider>
      {isLogin ? children : <AdminShell isRootLayout>{children}</AdminShell>}
    </AdminQueryProvider>
  );
}
