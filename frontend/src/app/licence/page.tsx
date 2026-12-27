import React from 'react';
import { LicencePageClient } from '@/components/PublicSubpages';
import { fetchInitialPublicStore } from '@/lib/ssr';

export const dynamic = 'force-dynamic';

export default async function LicencePage() {
  const initialStore = await fetchInitialPublicStore();
  return <LicencePageClient initialStore={initialStore} />;
}
