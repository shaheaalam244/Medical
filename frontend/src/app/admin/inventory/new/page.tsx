'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoadingSkeleton } from '@/components/admin/AdminUI';

export default function LegacyNewInventoryRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/admin/medicines/new');
  }, [router]);
  return <LoadingSkeleton rows={4} />;
}
