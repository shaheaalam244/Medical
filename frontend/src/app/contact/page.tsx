import React from 'react';
import { ContactPageClient } from '@/components/PublicSubpages';
import { fetchInitialPublicStore } from '@/lib/ssr';

export const dynamic = 'force-dynamic';

export default async function ContactPage() {
  const initialStore = await fetchInitialPublicStore();
  return <ContactPageClient initialStore={initialStore} />;
}
