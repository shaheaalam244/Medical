import React from 'react';
import { PrivacyPageClient } from '@/components/PublicSubpages';
import { fetchInitialPublicStore } from '@/lib/ssr';

export const dynamic = 'force-dynamic';

export default async function PrivacyPage() {
  const initialStore = await fetchInitialPublicStore();
  return <PrivacyPageClient initialStore={initialStore} />;
}
