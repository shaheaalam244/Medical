import React, { Suspense } from 'react';
import { MedicinesDirectory } from '@/components/MedicinesDirectory';
import { fetchInitialPublicStore } from '@/lib/ssr';

export const dynamic = 'force-dynamic';

export default async function SavedMedicinesPage() {
  const initialStore = await fetchInitialPublicStore();
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm">Loading...</div>}>
      <MedicinesDirectory initialStore={initialStore} basePath="/saved" defaultSavedOnly />
    </Suspense>
  );
}
