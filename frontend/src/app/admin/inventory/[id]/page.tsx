'use client';

import { use, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoadingSkeleton } from '@/components/admin/AdminUI';

export default function LegacyEditInventoryRedirectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  useEffect(() => {
    router.replace(`/admin/medicines/${id}/edit`);
  }, [id, router]);
  return <LoadingSkeleton rows={4} />;
}
