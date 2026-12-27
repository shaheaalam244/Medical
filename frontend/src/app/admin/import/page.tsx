'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoadingSkeleton } from '@/components/admin/AdminUI';

export default function LegacyImportRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/admin/import-export');
  }, [router]);
  return <LoadingSkeleton rows={4} />;
}
