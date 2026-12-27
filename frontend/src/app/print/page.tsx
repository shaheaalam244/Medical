'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { apiFetch, formatInrCompact, formatPublicPrice } from '@/lib/api';
import { COPY, Lang } from '@/lib/i18n';
import { PublicMedicineItem, PublicStorePayload, ReviewStatus } from '@/types/api';
import { Printer, ArrowLeft } from 'lucide-react';

function PrintPriceListContent() {
  const searchParams = useSearchParams();
  const [lang, setLang] = useState<Lang>('en');
  const [storeData, setStoreData] = useState<PublicStorePayload | null>(null);
  const [items, setItems] = useState<PublicMedicineItem[]>([]);
  const [review, setReview] = useState<ReviewStatus | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    queueMicrotask(() => {
      const saved = window.localStorage.getItem('sp_lang');
      const qLang = searchParams.get('lang');
      if (qLang === 'hi' || qLang === 'en') setLang(qLang);
      else if (saved === 'hi' || saved === 'en') setLang(saved);
    });

    const exportParams = new URLSearchParams({
      scope: searchParams.get('scope') === 'filtered' ? 'filtered' : 'all',
      format: 'json',
    });
    if (searchParams.get('q')) exportParams.set('q', searchParams.get('q')!);
    if (searchParams.get('category')) exportParams.set('category', searchParams.get('category')!);
    if (searchParams.get('stock')) exportParams.set('stock', searchParams.get('stock')!);
    if (searchParams.get('sort')) exportParams.set('sort', searchParams.get('sort')!);

    Promise.all([
      apiFetch<PublicStorePayload>('/public/store'),
      apiFetch<{ items: PublicMedicineItem[]; total: number; review: ReviewStatus }>(
        `/public/medicines/export?${exportParams.toString()}`
      ),
    ])
      .then(([sRes, mRes]) => {
        if (sRes.ok && sRes.data) setStoreData(sRes.data);
        if (mRes.ok && mRes.data) {
          setItems(mRes.data.items);
          setReview(mRes.data.review);
        }
      })
      .finally(() => setLoading(false));
  }, [searchParams]);

  const t = COPY[lang];

  if (loading) {
    return <div className="p-8 text-center text-gray-600">{t.loading}</div>;
  }

  const store = storeData?.store;
  const licences = storeData?.licences || [];
  const pharmacists = storeData?.pharmacists || [];

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-8 bg-white min-h-screen text-[#142F2D]">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-6 pb-4 border-b border-[#E2EAE6]">
        <Link
          href="/price-list"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#007D69] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          {t.printBack}
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
            className="px-3 py-1.5 rounded-lg border border-[#E2EAE6] text-sm font-medium"
          >
            {lang === 'en' ? 'हिन्दी' : 'English'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#007D69] text-white text-sm font-semibold"
          >
            <Printer className="w-4 h-4" />
            {t.printNow}
          </button>
        </div>
      </div>

      <header className="mb-5 border-b border-[#E2EAE6] pb-4 flex items-start gap-4">
        {store?.logoUrl && (
          <Image
            src={store.logoUrl}
            alt={store.storeName}
            width={48}
            height={48}
            unoptimized
            className="w-12 h-12 rounded-xl object-contain border border-[#E2EAE6] shrink-0"
          />
        )}
        <div className="flex-1 min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-[#103B35]">
            {lang === 'hi' && store?.storeNameHi
              ? store.storeNameHi
              : store?.storeName || 'Medical Store'}
          </h1>
          <p className="text-xs sm:text-sm text-[#526A63] mt-0.5">
            {lang === 'hi' && store?.licensedAddressHi
              ? store.licensedAddressHi
              : store?.licensedAddress}
            {store?.phone ? ` · ${t.labelContact}: ${store.phone}` : ''}
          </p>
          {licences.length > 0 && (
            <p className="text-xs text-[#526A63] mt-1">
              {t.labelLicences}:{' '}
              {licences.map((l) => `${l.licenceNumber} (${l.licenceType})`).join(' · ')}
            </p>
          )}
          {pharmacists.length > 0 && (
            <p className="text-xs text-[#526A63] mt-0.5">
              {t.storePharmacistTitle}:{' '}
              {pharmacists
                .map((p) => `${p.name} (${p.qualification}, ${p.registrationNumber})`)
                .join(' · ')}
            </p>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <span className="font-semibold text-[#007D69]">
              {t.priceListPageTitle} ({items.length})
            </span>
            <span className="text-[#657572]">
              {t.lastUpdatedLabel}{' '}
              {review?.lastInventoryUpdatedAtIst ||
                review?.lastReviewedAtIst ||
                t.notUpdatedYet}
            </span>
          </div>
        </div>
      </header>

      <table className="w-full border-collapse text-xs sm:text-sm">
        <thead className="table-header-group bg-[#E7F5EE] border-y border-[#E2EAE6] text-left">
          <tr>
            <th className="p-2.5 font-semibold w-14">{t.colSNo}</th>
            <th className="p-2.5 font-semibold">{t.colMedicineName}</th>
            <th className="p-2.5 font-semibold">{t.colPackSize}</th>
            <th className="p-2.5 font-semibold text-right">{t.colMrp}</th>
            <th className="p-2.5 font-semibold text-right">{t.colStorePrice}</th>
            <th className="p-2.5 font-semibold text-right">{t.colYouSave}</th>
            <th className="p-2.5 font-semibold text-right">{t.colAvailability}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => {
            const savePaise = Math.max(0, item.mrpPaise - item.sellingPricePaise);
            const avail =
              item.stockStatus === 'out_of_stock'
                ? t.outOfStockText
                : item.stockStatus === 'low_stock'
                  ? t.lowStockText
                  : t.inStockText;
            return (
              <tr key={item.id} className="border-b border-[#E8EEEB]">
                <td className="p-2.5 tabular-nums text-[#657572]">
                  {String(idx + 1).padStart(2, '0')}
                </td>
                <td className="p-2.5 font-medium text-[#142F2D]">{item.medicineName}</td>
                <td className="p-2.5 text-[#526A63]">{item.packSize}</td>
                <td className="p-2.5 text-right tabular-nums text-[#657572]">
                  {formatPublicPrice(item.mrpPaise, lang)}
                </td>
                <td className="p-2.5 text-right tabular-nums font-bold text-[#007D69]">
                  {formatPublicPrice(item.sellingPricePaise, lang)}
                </td>
                <td className="p-2.5 text-right tabular-nums font-semibold text-[#08765A]">
                  {item.mrpPaise > 0 && item.sellingPricePaise > 0 && savePaise > 0
                    ? formatInrCompact(savePaise)
                    : '—'}
                </td>
                <td className="p-2.5 text-right">{avail}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function PrintPriceListPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm">Loading...</div>}>
      <PrintPriceListContent />
    </Suspense>
  );
}
