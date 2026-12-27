'use client';

import React from 'react';
import { COPY } from '@/lib/i18n';
import { PublicMedicineItem } from '@/types/api';

export function StockStatusBadge({
  item,
  t,
}: {
  item: PublicMedicineItem;
  t: (typeof COPY)['en'] | (typeof COPY)['hi'];
}) {
  if (item.stockStatus === 'out_of_stock') {
    return (
      <span className="inline-block px-[11px] py-[7px] rounded-[9px] bg-[#FDECEC] text-[#B63C3C] text-[12px] md:text-[13px] font-semibold whitespace-nowrap">
        {t.outOfStockText} · {item.availableQuantity}
      </span>
    );
  }
  if (item.stockStatus === 'low_stock') {
    return (
      <span className="inline-block px-[11px] py-[7px] rounded-[9px] bg-[#FFF5DC] text-[#966100] text-[12px] md:text-[13px] font-semibold whitespace-nowrap">
        {t.lowStockText} · {item.availableQuantity}
      </span>
    );
  }
  return (
    <span className="inline-block px-[11px] py-[7px] rounded-[9px] bg-[#E4F7EF] text-[#007456] text-[12px] md:text-[13px] font-semibold whitespace-nowrap">
      {t.inStockText} · {item.availableQuantity}
    </span>
  );
}
