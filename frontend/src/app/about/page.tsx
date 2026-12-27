import React from 'react';
import { AboutPageClient } from '@/components/PublicSubpages';
import { fetchInitialPublicStore } from '@/lib/ssr';

export const dynamic = 'force-dynamic';

export default async function AboutPage() {
  const initialStore = await fetchInitialPublicStore();
  return <AboutPageClient initialStore={initialStore} />;
}
