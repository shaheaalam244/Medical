'use client';

import React, { Suspense } from 'react';
import { StockManagerClient } from '@/components/admin/StockManagerClient';
import { LoadingSkeleton } from '@/components/admin/AdminUI';

export default function AdminLowStockPage() {
  return (
    <Suspense fallback={<LoadingSkeleton rows={6} />}>
      <StockManagerClient defaultFilter="low_stock" />
    </Suspense>
  );
}
