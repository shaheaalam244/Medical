import React from 'react';
import { FaqPageClient } from '@/components/PublicSubpages';
import { fetchInitialPublicStore } from '@/lib/ssr';

export const dynamic = 'force-dynamic';

export default async function FaqPage() {
  const initialStore = await fetchInitialPublicStore();
  return <FaqPageClient initialStore={initialStore} />;
}
