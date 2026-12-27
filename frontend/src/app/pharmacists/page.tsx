import React from 'react';
import { PharmacistsPageClient } from '@/components/PublicSubpages';
import { fetchInitialPublicStore } from '@/lib/ssr';

export const dynamic = 'force-dynamic';

export default async function PharmacistsPage() {
  const initialStore = await fetchInitialPublicStore();
  return <PharmacistsPageClient initialStore={initialStore} />;
}
