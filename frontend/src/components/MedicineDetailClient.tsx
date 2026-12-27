'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Phone, AlertCircle } from 'lucide-react';
import { apiFetch, formatInr, formatPublicPrice } from '@/lib/api';
import { PublicMedicineItem, PublicStorePayload, ReviewStatus } from '@/types/api';
import { PublicShell } from './PublicShell';
import { MedicineImage } from '@/components/MedicineImage';

export function MedicineDetailClient({
  initialStore,
  id,
}: {
  initialStore: PublicStorePayload;
  id: string;
}) {
  const [item, setItem] = useState<PublicMedicineItem | null>(null);
  const [review, setReview] = useState<ReviewStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!initialStore.store || (!initialStore.isPublished && !initialStore.isAuthenticatedPreview)) {
      return;
    }
    queueMicrotask(() => setLoading(true));
    apiFetch<{ item: PublicMedicineItem; review: ReviewStatus }>(`/public/medicines/${encodeURIComponent(id)}`)
      .then((res) => {
        if (!res.ok || !res.data) {
          setNotFound(true);
          return;
        }
        setItem(res.data.item);
        setReview(res.data.review);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [initialStore, id]);

  return (
    <PublicShell initialStore={initialStore}>
      {({ lang, t }) => {
        const store = initialStore.store!;
        return (
          <main className="max-w-[1180px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
            <nav aria-label="Breadcrumb" className="text-xs text-gray-600 flex items-center gap-2">
              <Link href="/" className="hover:underline">{t.navHome}</Link>
              <span>/</span>
              <Link href="/medicines" className="hover:underline">{t.navMedicines}</Link>
              {item && (
                <>
                  <span>/</span>
                  <span className="text-gray-900 font-medium truncate">{item.medicineName}</span>
                </>
              )}
            </nav>

            {loading ? (
              <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center text-sm text-gray-600">
                {t.loading}
              </div>
            ) : notFound || !item ? (
              <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center space-y-4">
                <AlertCircle className="w-8 h-8 text-rose-700 mx-auto" />
                <h1 className="text-xl font-bold text-gray-900">{t.medicineNotFound}</h1>
                <p className="text-sm text-gray-600">{t.medicineNotFoundBody}</p>
                <Link
                  href="/medicines"
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#067766] text-white text-sm font-semibold"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {t.backToMedicines}
                </Link>
              </div>
            ) : (
              <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-gray-100">
                  <div className="flex items-center gap-4">
                    <MedicineImage
                      variant="detail"
                      imageUrl={item.imageUrl}
                      medicineName={item.medicineName}
                      form={item.form}
                      packSize={item.packSize}
                      unit={item.unit}
                      showIllustrativeLabel
                      className="w-24 h-24 sm:w-28 sm:h-28 shrink-0"
                    />
                    <div>
                      <h1 className="text-2xl font-bold text-[#063E40]">{item.medicineName}</h1>
                      <p className="text-sm text-gray-700 mt-1">{item.salt}</p>
                    </div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      item.stockStatus === 'in_stock'
                        ? 'bg-[#ACEED2]/60 text-[#063E40]'
                        : 'bg-rose-100 text-rose-900'
                    }`}
                  >
                    {item.stockStatus === 'in_stock' ? t.inStockBadge : t.outOfStockBadge}
                  </span>
                </div>

                <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 text-sm">
                  <div>
                    <dt className="text-xs text-gray-500">{t.colStrength}</dt>
                    <dd className="font-semibold text-gray-900 mt-0.5">
                      {[item.strength, item.form].filter(Boolean).join(' · ') || '-'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gray-500">{t.colManufacturer}</dt>
                    <dd className="font-semibold text-gray-900 mt-0.5">{item.manufacturer}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gray-500">{t.colPack}</dt>
                    <dd className="font-semibold text-gray-900 mt-0.5">{item.packSize}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gray-500">{t.colQty}</dt>
                    <dd className="font-semibold text-gray-900 mt-0.5">
                      {item.availableQuantity} {item.unit}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gray-500">{t.colMrp}</dt>
                    <dd className="font-semibold text-gray-900 mt-0.5">
                      {item.mrpPaise > 0 ? formatInr(item.mrpPaise) : formatPublicPrice(0, lang)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gray-500">{t.colPrice}</dt>
                    <dd className="font-bold text-lg text-[#063E40] mt-0.5">
                      {item.sellingPricePaise > 0
                        ? formatInr(item.sellingPricePaise)
                        : formatPublicPrice(0, lang)}
                    </dd>
                  </div>
                </dl>

                <div className="p-4 rounded-xl bg-[#F6F9F8] border border-gray-200 text-xs text-gray-700 space-y-1">
                  <p>
                    <b>{t.lastReviewedLabel}</b>{' '}
                    {review?.lastInventoryUpdatedAtIst ||
                      review?.lastReviewedAtIst ||
                      t.notReviewedYet}
                  </p>
                  <p>{t.noDoseAdvice}</p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <Link
                    href="/medicines"
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-gray-300 text-sm font-semibold text-gray-800 hover:bg-gray-50"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    {t.backToMedicines}
                  </Link>
                  {store.phone && (
                    <a
                      href={`tel:${store.phone.replace(/\s+/g, '')}`}
                      className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#067766] text-white text-sm font-semibold"
                    >
                      <Phone className="w-4 h-4" />
                      {t.callStore}: {store.phone}
                    </a>
                  )}
                </div>
              </div>
            )}
          </main>
        );
      }}
    </PublicShell>
  );
}
