'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, X, Printer, Download, Clock, RefreshCw, ChevronRight } from 'lucide-react';
import { apiFetch, formatInrCompact, formatPublicPrice } from '@/lib/api';
import { pickLocalized } from '@/lib/i18n';
import { InitialMedicinesPayload } from '@/lib/ssr';
import { PublicMedicineItem, PublicStorePayload } from '@/types/api';
import { PublicShell } from './PublicShell';

export function PriceListPageClient({
  initialStore,
  initialMedicines = null,
}: {
  initialStore: PublicStorePayload;
  initialMedicines?: InitialMedicinesPayload | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [debouncedQuery, setDebouncedQuery] = useState(searchParams.get('q') || '');
  const [categoryFilter, setCategoryFilter] = useState(searchParams.get('category') || '');
  const [stock, setStock] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>(
    (searchParams.get('stock') as 'all' | 'in_stock' | 'low_stock' | 'out_of_stock') || 'all'
  );
  const [sort, setSort] = useState(searchParams.get('sort') || 'name_asc');
  const [page, setPage] = useState(Math.max(1, Number(searchParams.get('page') || '1') || 1));

  const [items, setItems] = useState<PublicMedicineItem[]>(() => initialMedicines?.items ?? []);
  const [total, setTotal] = useState(() => initialMedicines?.total ?? 0);
  const [totalPages, setTotalPages] = useState(() => initialMedicines?.totalPages ?? 1);
  const [loading, setLoading] = useState(() => !initialMedicines);
  const [error, setError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const skipInitialFetchRef = useRef(Boolean(initialMedicines));
  const limit = 25;

  useEffect(() => {
    if (query === debouncedQuery) return;
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [query, debouncedQuery]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
    if (categoryFilter) params.set('category', categoryFilter);
    if (stock !== 'all') params.set('stock', stock);
    if (sort !== 'name_asc') params.set('sort', sort);
    if (page > 1) params.set('page', String(page));
    const qs = params.toString();
    router.replace(qs ? `/price-list?${qs}` : '/price-list', { scroll: false });
  }, [debouncedQuery, categoryFilter, stock, sort, page, router]);

  useEffect(() => {
    if (!initialStore.store || (!initialStore.isPublished && !initialStore.isAuthenticatedPreview)) {
      return;
    }

    if (skipInitialFetchRef.current && reloadTick === 0) {
      skipInitialFetchRef.current = false;
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(false);

    const params = new URLSearchParams({
      q: debouncedQuery,
      category: categoryFilter,
      stock,
      sort,
      page: String(page),
      limit: String(limit),
    });

    apiFetch<{ items: PublicMedicineItem[] }>(`/public/medicines?${params.toString()}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok || !res.data) {
          setError(true);
          return;
        }
        setItems(res.data.items);
        setTotal(res.meta?.total ?? res.data.items.length);
        setTotalPages(res.meta?.totalPages ?? 1);
      })
      .catch((err: Error) => {
        if (err.name !== 'AbortError') setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [initialStore, debouncedQuery, categoryFilter, stock, sort, page, reloadTick]);

  const hasActiveFilters = Boolean(debouncedQuery.trim() || categoryFilter || stock !== 'all');

  const clearAll = () => {
    setQuery('');
    setDebouncedQuery('');
    setCategoryFilter('');
    setStock('all');
    setSort('name_asc');
    setPage(1);
  };

  return (
    <PublicShell initialStore={initialStore}>
      {({ lang, t }) => {
        const categories = initialStore.categories || [];
        const review = initialStore.review;

        const filterQueryString = (() => {
          const p = new URLSearchParams();
          p.set('scope', hasActiveFilters ? 'filtered' : 'all');
          if (debouncedQuery.trim()) p.set('q', debouncedQuery.trim());
          if (categoryFilter) p.set('category', categoryFilter);
          if (stock !== 'all') p.set('stock', stock);
          if (sort !== 'name_asc') p.set('sort', sort);
          p.set('lang', lang);
          return p.toString();
        })();

        const pdfHref = `/api/v1/public/medicines/pdf?${filterQueryString}`;
        const printHref = `/print?${filterQueryString}`;

        const startIdx = total === 0 ? 0 : (page - 1) * limit + 1;
        const endIdx = Math.min(total, page * limit);

        return (
          <main className="max-w-[1280px] w-full mx-auto px-4 md:px-6 py-7 md:py-9 space-y-5 bg-white">
            {/* Breadcrumb & Header */}
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#E2EAE6] pb-5">
              <div>
                <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#657572] mb-2">
                  <Link href="/" className="hover:text-[#007D69] hover:underline">
                    {t.navHome}
                  </Link>
                  <ChevronRight className="w-3.5 h-3.5" />
                  <span className="text-[#142F2D] font-semibold">{t.navPriceList}</span>
                </nav>
                <h1 className="text-[26px] md:text-[32px] font-extrabold text-[#142F2D] tracking-[-0.6px]">
                  {t.priceListPageTitle}
                </h1>
                <p className="text-[14.5px] md:text-[15px] text-[#657572] mt-1">
                  {t.priceListPageSub}
                </p>
                <p className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-[#657572]">
                  <Clock className="w-3.5 h-3.5 text-[#007D69]" />
                  <span>
                    {t.lastUpdatedLabel}{' '}
                    <b className="text-[#142F2D] font-medium">
                      {review?.lastInventoryUpdatedAtIst ||
                        review?.lastReviewedAtIst ||
                        t.notUpdatedYet}
                    </b>
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <a
                  href={pdfHref}
                  download
                  className="inline-flex items-center gap-2 h-[42px] px-4 rounded-[10px] bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold transition-colors"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>{t.downloadPdfBtn}</span>
                </a>
                <Link
                  href={printHref}
                  className="inline-flex items-center gap-2 h-[42px] px-4 rounded-[10px] border border-[#E2EAE6] bg-white hover:bg-[#F5FAF8] text-[#142F2D] text-sm font-semibold transition-colors"
                >
                  <Printer className="w-4 h-4 text-[#007D69] shrink-0" />
                  <span>{t.printList}</span>
                </Link>
              </div>
            </div>

            {/* Single Compact Filter Toolbar */}
            <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#657572] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.searchPlaceholderCatalogue}
                  className="w-full h-[42px] pl-10 pr-8 rounded-[10px] border border-[#E2EAE6] text-sm bg-white focus:border-[#007D69] focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setDebouncedQuery('');
                    }}
                    aria-label={t.clearSearch}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#657572]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  aria-label={t.allCategoriesOpt}
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-[42px] px-3 rounded-[10px] border border-[#E2EAE6] text-sm bg-white text-[#142F2D]"
                >
                  <option value="">{t.allCategoriesOpt}</option>
                  {categories.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {pickLocalized(lang, c.name, c.nameHindi, c.nameMarathi)}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={t.allAvailabilityOpt}
                  value={stock}
                  onChange={(e) => {
                    setStock(e.target.value as 'all' | 'in_stock' | 'low_stock' | 'out_of_stock');
                    setPage(1);
                  }}
                  className="h-[42px] px-3 rounded-[10px] border border-[#E2EAE6] text-sm bg-white text-[#142F2D]"
                >
                  <option value="all">{t.allAvailabilityOpt}</option>
                  <option value="in_stock">{t.filterInStock}</option>
                  <option value="low_stock">{t.filterLowStock}</option>
                  <option value="out_of_stock">{t.filterOutOfStock}</option>
                </select>

                <select
                  aria-label={t.sortLabel}
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value);
                    setPage(1);
                  }}
                  className="h-[42px] px-3 rounded-[10px] border border-[#E2EAE6] text-sm bg-white text-[#142F2D]"
                >
                  <option value="name_asc">{t.sortNameAsc}</option>
                  <option value="name_desc">{t.sortNameDesc}</option>
                  <option value="price_asc">{t.sortPriceAsc}</option>
                  <option value="price_desc">{t.sortPriceDesc}</option>
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAll}
                    className="text-sm font-semibold text-[#007D69] hover:underline px-2"
                  >
                    {t.clearFiltersLink}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 min-h-[22px]">
              <p className="text-[13.5px] text-[#657572]">
                {t.showingRangePrefix}{' '}
                <b className="text-[#142F2D] font-semibold">
                  {startIdx}–{endIdx}
                </b>{' '}
                {t.ofWord} <b className="text-[#142F2D] font-semibold">{total}</b> {t.medicinesWord}
              </p>
              {loading && items.length > 0 && (
                <span className="text-xs font-medium text-[#007D69]" aria-live="polite">
                  {t.loading}
                </span>
              )}
            </div>

            {/* States & Table */}
            {loading && items.length === 0 ? (
              <div className="bg-white border border-[#E2EAE6] rounded-[14px] overflow-hidden animate-pulse" aria-busy="true">
                <div className="h-[48px] bg-[#E7F5EE] border-b border-[#E2EAE6]" />
                {Array.from({ length: 10 }).map((_, idx) => (
                  <div key={idx} className="h-[56px] border-b border-[#E8EEEB] px-4 flex items-center gap-4">
                    <div className="h-3.5 w-8 bg-[#EEF4F1] rounded" />
                    <div className="h-3.5 w-48 bg-[#EBF2EF] rounded" />
                    <div className="h-3.5 w-24 bg-[#F2F7F5] rounded ml-auto" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="border border-[#B33D3D]/30 bg-[#B33D3D]/5 rounded-[14px] p-8 text-center space-y-3">
                <p className="text-sm text-[#B33D3D] font-medium">{t.serverError}</p>
                <button
                  type="button"
                  onClick={() => setReloadTick((v) => v + 1)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B33D3D] text-white text-sm font-semibold"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{t.retry}</span>
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="border border-[#E2EAE6] rounded-[14px] p-10 text-center space-y-2">
                <p className="font-semibold text-[#142F2D]">{t.notFoundTitle}</p>
                <p className="text-sm text-[#657572]">{t.notFoundSub}</p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAll}
                    className="mt-2 px-4 py-2 rounded-lg bg-[#007D69] text-white text-sm font-semibold"
                  >
                    {t.clearFiltersLink}
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Desktop 7-Column Compact Price Table */}
                <div className={`hidden md:block bg-white border border-[#E2EAE6] rounded-[14px] overflow-hidden transition-opacity duration-150 ${loading ? 'opacity-65' : ''}`}>
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#E7F5EE] border-b border-[#E2EAE6] text-[13.5px] font-semibold text-[#103B35]">
                      <tr className="h-[48px]">
                        <th className="px-4 w-[68px]">{t.colSNo}</th>
                        <th className="px-4">{t.colMedicineName}</th>
                        <th className="px-4 w-[140px]">{t.colPackSize}</th>
                        <th className="px-4 w-[110px] text-right">{t.colMrp}</th>
                        <th className="px-4 w-[125px] text-right">{t.colStorePrice}</th>
                        <th className="px-4 w-[110px] text-right">{t.colYouSave}</th>
                        <th className="px-4 w-[145px] text-right">{t.colAvailability}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EEEB] text-[14.5px]">
                      {items.map((item, idx) => {
                        const serial = String((page - 1) * limit + idx + 1).padStart(2, '0');
                        const savePaise = Math.max(0, item.mrpPaise - item.sellingPricePaise);
                        const dotColor =
                          item.stockStatus === 'out_of_stock'
                            ? 'bg-[#B33D3D]'
                            : item.stockStatus === 'low_stock'
                              ? 'bg-[#A05A00]'
                              : 'bg-[#08765A]';
                        const statusText =
                          item.stockStatus === 'out_of_stock'
                            ? t.outOfStockText
                            : item.stockStatus === 'low_stock'
                              ? t.lowStockText
                              : t.inStockText;

                        return (
                          <tr
                            key={item.id}
                            className="h-[56px] hover:bg-[#F7FBF9] transition-colors"
                          >
                            <td className="px-4 tabular-nums text-[#657572] font-medium">
                              {serial}
                            </td>
                            <td className="px-4 font-semibold text-[#142F2D]">
                              {item.medicineName}
                            </td>
                            <td className="px-4 text-[#526A63]">{item.packSize}</td>
                            <td className="px-4 text-right tabular-nums text-[#657572]">
                              {formatPublicPrice(item.mrpPaise, lang)}
                            </td>
                            <td className="px-4 text-right tabular-nums font-bold text-[#007D69]">
                              {formatPublicPrice(item.sellingPricePaise, lang)}
                            </td>
                            <td className="px-4 text-right tabular-nums font-semibold text-[#08765A]">
                              {item.mrpPaise > 0 && item.sellingPricePaise > 0 && savePaise > 0
                                ? formatInrCompact(savePaise)
                                : '—'}
                            </td>
                            <td className="px-4 text-right">
                              <span className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#142F2D]">
                                <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                                <span>{statusText}</span>
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Structured Price Rows */}
                <div className="md:hidden bg-white border border-[#E2EAE6] rounded-[14px] divide-y divide-[#E8EEEB]">
                  {items.map((item) => {
                    const savePaise = Math.max(0, item.mrpPaise - item.sellingPricePaise);
                    const dotColor =
                      item.stockStatus === 'out_of_stock'
                        ? 'bg-[#B33D3D]'
                        : item.stockStatus === 'low_stock'
                          ? 'bg-[#A05A00]'
                          : 'bg-[#08765A]';
                    const statusText =
                      item.stockStatus === 'out_of_stock'
                        ? t.outOfStockText
                        : item.stockStatus === 'low_stock'
                          ? t.lowStockText
                          : t.inStockText;

                    return (
                      <div key={item.id} className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[15px] font-semibold text-[#142F2D] leading-snug">
                              {item.medicineName}
                            </p>
                            <p className="text-[13px] text-[#657572]">{item.packSize}</p>
                          </div>
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#142F2D] shrink-0 pt-0.5">
                            <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                            <span>{statusText}</span>
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                          <div>
                            <span className="block text-[#657572]">{t.colMrp}</span>
                            <span className="font-medium tabular-nums text-[#526A63]">
                              {formatPublicPrice(item.mrpPaise, lang)}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[#657572]">{t.colStorePrice}</span>
                            <span className="font-bold tabular-nums text-[#007D69] text-[13.5px]">
                              {formatPublicPrice(item.sellingPricePaise, lang)}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[#657572]">{t.colYouSave}</span>
                            <span className="font-semibold tabular-nums text-[#08765A]">
                              {item.mrpPaise > 0 && item.sellingPricePaise > 0 && savePaise > 0
                                ? formatInrCompact(savePaise)
                                : '—'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <span className="text-sm text-[#657572]">
                  {t.pageLabel} <b>{page}</b> {t.ofWord} <b>{totalPages}</b>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="h-[40px] px-4 rounded-[10px] border border-[#E2EAE6] text-sm font-medium disabled:opacity-40"
                  >
                    {t.prevPage}
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="h-[40px] px-4 rounded-[10px] border border-[#E2EAE6] text-sm font-medium disabled:opacity-40"
                  >
                    {t.nextPage}
                  </button>
                </div>
              </div>
            )}
          </main>
        );
      }}
    </PublicShell>
  );
}
