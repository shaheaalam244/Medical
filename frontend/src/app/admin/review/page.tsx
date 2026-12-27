'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoadingSkeleton } from '@/components/admin/AdminUI';

export default function LegacyReviewRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/admin/weekly-review');
  }, [router]);
  return <LoadingSkeleton rows={4} />;
}
