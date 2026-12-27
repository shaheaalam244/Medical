import React from 'react';
import { StoreInfoPageClient } from '@/components/StoreInfoPageClient';
import { fetchInitialPublicStore } from '@/lib/ssr';

export const dynamic = 'force-dynamic';

export default async function StoreInfoPage() {
  const initialStore = await fetchInitialPublicStore();
  return <StoreInfoPageClient initialStore={initialStore} />;
}
