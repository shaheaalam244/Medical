'use client';

import React, { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LoadingSkeleton } from '@/components/admin/AdminUI';

function InventoryRedirectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const filter = searchParams.get('filter');
    if (filter === 'low_stock') {
      router.replace('/admin/stock/low-stock');
    } else if (filter === 'expiring') {
      router.replace('/admin/expiry-alerts?period=30');
    } else if (filter === 'expired') {
      router.replace('/admin/expiry-alerts?period=expired');
    } else if (filter === 'in_stock' || filter === 'zero_stock' || filter === 'out_of_stock') {
      router.replace(
        `/admin/stock?filter=${filter === 'zero_stock' ? 'out_of_stock' : filter}`
      );
    } else {
      router.replace('/admin/medicines');
    }
  }, [router, searchParams]);

  return <LoadingSkeleton rows={5} />;
}

export default function LegacyInventoryRedirectPage() {
  return (
    <Suspense fallback={<LoadingSkeleton rows={5} />}>
      <InventoryRedirectContent />
    </Suspense>
  );
}
