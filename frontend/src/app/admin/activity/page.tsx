'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoadingSkeleton } from '@/components/admin/AdminUI';

export default function LegacyActivityRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/admin/activity-log');
  }, [router]);
  return <LoadingSkeleton rows={4} />;
}
