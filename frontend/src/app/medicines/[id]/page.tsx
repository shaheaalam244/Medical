import React from 'react';
import { MedicineDetailClient } from '@/components/MedicineDetailClient';
import { fetchInitialPublicStore } from '@/lib/ssr';

export const dynamic = 'force-dynamic';

export default async function MedicineDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const initialStore = await fetchInitialPublicStore();
  return <MedicineDetailClient initialStore={initialStore} id={id} />;
}
