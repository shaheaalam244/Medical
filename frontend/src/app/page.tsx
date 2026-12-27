import React from 'react';
import { PublicHome } from '@/components/PublicHome';
import { fetchInitialPublicStore } from '@/lib/ssr';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const initialStore = await fetchInitialPublicStore();
  return <PublicHome initialStore={initialStore} />;
}
