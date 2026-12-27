import React from 'react';
import { LegalPageView } from '@/components/LegalPageView';
import { fetchInitialPublicStore } from '@/lib/ssr';

export const dynamic = 'force-dynamic';

export default async function DisclaimerPage() {
  const initialStore = await fetchInitialPublicStore();
  return <LegalPageView initialStore={initialStore} kind="disclaimer" />;
}
