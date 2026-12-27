'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoadingSkeleton } from '@/components/admin/AdminUI';

export default function LegacyProfileRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/admin/store-profile');
  }, [router]);
  return <LoadingSkeleton rows={4} />;
}
