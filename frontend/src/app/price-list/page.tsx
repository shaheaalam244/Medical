import React, { Suspense } from 'react';
import { PriceListPageClient } from '@/components/PriceListPageClient';
import { fetchInitialPublicMedicines, fetchInitialPublicStore } from '@/lib/ssr';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function strParam(v: string | string[] | undefined): string {
  return Array.isArray(v) ? v[0] || '' : v || '';
}

export default async function PriceListPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const q = strParam(sp.q);
  const category = strParam(sp.category);
  const stock = strParam(sp.stock) || 'all';
  const sort = strParam(sp.sort) || 'name_asc';
  const page = Math.max(1, Number(strParam(sp.page) || '1') || 1);

  const [initialStore, initialMedicines] = await Promise.all([
    fetchInitialPublicStore(),
    fetchInitialPublicMedicines({ q, category, stock, sort, page, limit: 25 }),
  ]);

  return (
    <Suspense fallback={<div className="min-h-[800px] max-w-[1280px] mx-auto px-4 py-8" />}>
      <PriceListPageClient initialStore={initialStore} initialMedicines={initialMedicines} />
    </Suspense>
  );
}
