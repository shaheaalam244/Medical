import React, { Suspense } from 'react';
import { MedicinesDirectory } from '@/components/MedicinesDirectory';
import { fetchInitialPublicMedicines, fetchInitialPublicStore } from '@/lib/ssr';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function strParam(v: string | string[] | undefined): string {
  return Array.isArray(v) ? v[0] || '' : v || '';
}

export default async function MedicinesPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const q = strParam(sp.q);
  const category = strParam(sp.category);
  const stock = strParam(sp.stock) || 'all';
  const sort = strParam(sp.sort) || 'name_asc';
  const page = Math.max(1, Number(strParam(sp.page) || '1') || 1);
  const rawLimit = Number(strParam(sp.limit));
  const limit = [12, 24, 48].includes(rawLimit) ? rawLimit : 12;
  const savedOnly = strParam(sp.saved) === '1';

  const [initialStore, initialMedicines] = await Promise.all([
    fetchInitialPublicStore(),
    savedOnly
      ? Promise.resolve(null)
      : fetchInitialPublicMedicines({ q, category, stock, sort, page, limit }),
  ]);

  return (
    <Suspense fallback={<div className="min-h-[800px] max-w-[1280px] mx-auto px-4 py-8" />}>
      <MedicinesDirectory initialStore={initialStore} initialMedicines={initialMedicines} />
    </Suspense>
  );
}
