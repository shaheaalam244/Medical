'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Search,
  X,
  Heart,
  RefreshCw,
  Phone,
  LayoutGrid,
  List,
  ChevronRight,
  SlidersHorizontal,
  ArrowRight,
} from 'lucide-react';
import { apiFetch, formatInrCompact, formatPublicPrice } from '@/lib/api';
import { pickLocalized } from '@/lib/i18n';
import { useFavourites } from '@/lib/favourites';
import { InitialMedicinesPayload } from '@/lib/ssr';
import { PublicMedicineItem, PublicStorePayload } from '@/types/api';
import { CustomSelect, CustomSelectOption } from './CustomSelect';
import { MedicineImage } from './MedicineImage';
import { formatTelHref, hasValidPhone } from './PublicNavbar';
import { PublicShell } from './PublicShell';

export function MedicinesDirectory({
  initialStore,
  initialMedicines = null,
  basePath = '/medicines',
  defaultSavedOnly = false,
}: {
  initialStore: PublicStorePayload;
  initialMedicines?: InitialMedicinesPayload | null;
  basePath?: '/medicines' | '/price-list' | '/saved';
  defaultSavedOnly?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [debouncedQuery, setDebouncedQuery] = useState(searchParams.get('q') || '');
  const [categoryFilter, setCategoryFilter] = useState(searchParams.get('category') || '');
  const [stock, setStock] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>(
    (searchParams.get('stock') as 'all' | 'in_stock' | 'low_stock' | 'out_of_stock') || 'all'
  );
  const [savedOnly, setSavedOnly] = useState(defaultSavedOnly || searchParams.get('saved') === '1');
  const [sort, setSort] = useState(searchParams.get('sort') || 'name_asc');
  const [limit] = useState(
    [12, 24, 48].includes(Number(searchParams.get('limit')))
      ? Number(searchParams.get('limit'))
      : 12
  );
  const [page, setPage] = useState(Math.max(1, Number(searchParams.get('page') || '1') || 1));
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const [items, setItems] = useState<PublicMedicineItem[]>(() => initialMedicines?.items ?? []);
  const [total, setTotal] = useState(() => initialMedicines?.total ?? 0);
  const [totalPages, setTotalPages] = useState(() => initialMedicines?.totalPages ?? 1);
  const [loading, setLoading] = useState(() => !initialMedicines);
  const [error, setError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [selectedMedicine, setSelectedMedicine] = useState<PublicMedicineItem | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const skipInitialFetchRef = useRef(Boolean(initialMedicines));

  const { ids: savedIds, isFavourite, toggleFavourite, clearFavourites, toast } = useFavourites();

  useEffect(() => {
    queueMicrotask(() => {
      const storedView = window.localStorage.getItem('sp_med_view');
      if (storedView === 'grid' || storedView === 'list') setViewMode(storedView);
    });
  }, []);

  const changeViewMode = (mode: 'grid' | 'list') => {
    setViewMode(mode);
    window.localStorage.setItem('sp_med_view', mode);
  };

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
    if (savedOnly && !defaultSavedOnly) params.set('saved', '1');
    if (sort !== 'name_asc') params.set('sort', sort);
    if (limit !== 12) params.set('limit', String(limit));
    if (page > 1) params.set('page', String(page));
    const qs = params.toString();
    router.replace(qs ? `${basePath}?${qs}` : basePath, { scroll: false });
  }, [
    debouncedQuery,
    categoryFilter,
    stock,
    savedOnly,
    defaultSavedOnly,
    sort,
    limit,
    page,
    router,
    basePath,
  ]);

  useEffect(() => {
    if (!initialStore.store || (!initialStore.isPublished && !initialStore.isAuthenticatedPreview)) {
      return;
    }

    if (skipInitialFetchRef.current && !savedOnly && reloadTick === 0) {
      skipInitialFetchRef.current = false;
      return;
    }

    if (savedOnly && savedIds.length === 0) {
      queueMicrotask(() => {
        setItems([]);
        setTotal(0);
        setTotalPages(1);
        setLoading(false);
      });
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    queueMicrotask(() => {
      setLoading(true);
      setError(false);
    });

    const params = new URLSearchParams({
      q: debouncedQuery,
      category: categoryFilter,
      stock,
      sort,
      page: String(page),
      limit: String(limit),
    });
    if (savedOnly && savedIds.length > 0) {
      params.set('ids', savedIds.join(','));
    }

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
  }, [
    initialStore,
    debouncedQuery,
    categoryFilter,
    stock,
    savedOnly,
    savedIds,
    sort,
    page,
    limit,
    reloadTick,
  ]);

  useEffect(() => {
    if (!selectedMedicine && !mobileFilterOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedMedicine(null);
        setMobileFilterOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedMedicine, mobileFilterOpen]);

  const hasActiveFilters = Boolean(
    debouncedQuery.trim() || categoryFilter || stock !== 'all' || (!defaultSavedOnly && savedOnly)
  );

  const resetAll = () => {
    setQuery('');
    setDebouncedQuery('');
    setCategoryFilter('');
    setStock('all');
    if (!defaultSavedOnly) setSavedOnly(false);
    setSort('name_asc');
    setPage(1);
  };

  return (
    <PublicShell initialStore={initialStore}>
      {({ lang, t }) => {
        const store = initialStore.store!;
        const categories = initialStore.categories || [];
        const uncategorizedCount = initialStore.uncategorizedCount || 0;
        const review = initialStore.review;

        const categoryOptions: CustomSelectOption[] = [
          { value: '', label: t.allCategoriesOpt },
          ...categories
            .filter((c) => (c.productCount ?? 0) > 0 || c.slug === categoryFilter)
            .map((c) => ({
              value: c.slug,
              label: pickLocalized(lang, c.name, c.nameHindi, c.nameMarathi),
              count: typeof c.productCount === 'number' ? c.productCount : undefined,
            })),
          ...(uncategorizedCount > 0 || categoryFilter === '__uncategorized__'
            ? [
                {
                  value: '__uncategorized__',
                  label: t.uncategorizedOpt,
                  count: uncategorizedCount,
                },
              ]
            : []),
        ];
        const hasMeaningfulCategories = categoryOptions.length > 1;

        const availabilityOptions: CustomSelectOption[] = [
          { value: 'all', label: t.allAvailabilityOpt },
          { value: 'in_stock', label: t.filterInStock },
          { value: 'low_stock', label: t.filterLowStock },
          { value: 'out_of_stock', label: t.filterOutOfStock },
        ];

        const sortOptions: CustomSelectOption[] = [
          { value: 'name_asc', label: t.sortNameAsc },
          { value: 'name_desc', label: t.sortNameDesc },
          { value: 'price_asc', label: t.sortPriceAsc },
          { value: 'price_desc', label: t.sortPriceDesc },
          { value: 'recently_updated', label: t.sortRecentlyUpdated },
          { value: 'available_first', label: t.sortAvailableFirst },
        ];

        const startIdx = total === 0 ? 0 : (page - 1) * limit + 1;
        const endIdx = Math.min(total, page * limit);

        const renderStockBadge = (med: PublicMedicineItem) => {
          if (med.stockStatus === 'out_of_stock') {
            return (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-[8px] text-[12px] font-semibold bg-[#FDECEC] text-[#B63C3C]">
                {t.outOfStockText}
              </span>
            );
          }
          if (med.stockStatus === 'low_stock') {
            return (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-[8px] text-[12px] font-semibold bg-[#FFF5DC] text-[#966100]">
                {t.lowStockText} · {med.availableQuantity}
              </span>
            );
          }
          return (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-[8px] text-[12px] font-semibold bg-[#E4F7EF] text-[#007456]">
              {t.inStockText} · {med.availableQuantity}
            </span>
          );
        };

        return (
          <main className="max-w-[1280px] w-full mx-auto px-4 md:px-6 py-7 md:py-9 space-y-5 bg-white">
            {/* Compact Page Header */}
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2EAE6] pb-5">
              <div>
                <nav
                  aria-label="Breadcrumb"
                  className="flex items-center gap-1.5 text-xs text-[#657572] mb-2"
                >
                  <Link href="/" className="hover:text-[#007D69] hover:underline">
                    {t.navHome}
                  </Link>
                  <ChevronRight className="w-3.5 h-3.5" />
                  <span className="text-[#142F2D] font-semibold">
                    {defaultSavedOnly ? t.navSaved : t.navMedicines}
                  </span>
                </nav>
                <h1 className="text-[26px] md:text-[32px] font-extrabold text-[#142F2D] tracking-[-0.6px]">
                  {defaultSavedOnly ? t.savedMedicines : t.medicinesPageTitle}
                </h1>
                <p className="text-[14.5px] md:text-[15px] text-[#657572] mt-1">
                  {t.medicinesPageSub}
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                {!defaultSavedOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setSavedOnly((v) => !v);
                      setPage(1);
                    }}
                    className={`inline-flex items-center gap-2 h-[42px] px-4 rounded-[11px] border text-sm font-semibold transition-colors ${
                      savedOnly
                        ? 'bg-[#007D69] border-[#007D69] text-white'
                        : 'bg-white border-[#E2EAE6] text-[#142F2D] hover:bg-[#F5FAF8]'
                    }`}
                  >
                    <Heart
                      className={`w-4 h-4 ${savedOnly ? 'fill-white text-white' : 'text-[#007D69]'}`}
                    />
                    <span>
                      {t.navSaved} ({savedIds.length})
                    </span>
                  </button>
                )}

                {savedOnly && savedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Clear all saved medicines?')) clearFavourites();
                    }}
                    className="h-[42px] px-3.5 rounded-[11px] border border-[#E2EAE6] bg-white text-xs font-semibold text-[#526A63] hover:bg-[#F5FAF8]"
                  >
                    {t.clearSaved}
                  </button>
                )}
              </div>
            </div>

            {/* Row 1: Search Bar + Search Button */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setDebouncedQuery(query);
                setPage(1);
              }}
              className="flex items-center gap-2.5"
            >
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[#657572] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.searchPlaceholderCatalogue}
                  aria-label={t.searchPlaceholderCatalogue}
                  className="w-full h-[46px] pl-10 pr-9 rounded-[11px] border border-[#E2EAE6] text-[15px] bg-white text-[#142F2D] focus:border-[#007D69] focus:outline-none"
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
              <button
                type="submit"
                className="h-[46px] px-5 md:px-6 rounded-[11px] bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold shrink-0 transition-colors"
              >
                {t.searchButton}
              </button>
            </form>

            {/* Row 2: Dropdown Filters (Desktop) / Filter Bottom Sheet Trigger (Mobile) + View Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="hidden md:flex flex-wrap items-center gap-2.5">
                {hasMeaningfulCategories && (
                  <CustomSelect
                    ariaLabel={t.allCategoriesOpt}
                    value={categoryFilter}
                    options={categoryOptions}
                    onChange={(val) => {
                      setCategoryFilter(val);
                      setPage(1);
                    }}
                  />
                )}

                <CustomSelect
                  ariaLabel={t.allAvailabilityOpt}
                  value={stock}
                  options={availabilityOptions}
                  onChange={(val) => {
                    setStock(val as 'all' | 'in_stock' | 'low_stock' | 'out_of_stock');
                    setPage(1);
                  }}
                />

                <CustomSelect
                  ariaLabel={t.sortLabel}
                  value={sort}
                  options={sortOptions}
                  onChange={(val) => {
                    setSort(val);
                    setPage(1);
                  }}
                />

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAll}
                    className="h-[42px] px-3 rounded-[10px] text-sm font-semibold text-[#007D69] hover:bg-[#F5FAF8] transition-colors"
                  >
                    {t.clearFiltersLink}
                  </button>
                )}
              </div>

              {/* Mobile Filter Bottom Sheet Button */}
              <div className="flex md:hidden items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(true)}
                  className="inline-flex items-center gap-2 h-[40px] px-3.5 rounded-[10px] border border-[#E2EAE6] bg-white text-sm font-semibold text-[#142F2D]"
                >
                  <SlidersHorizontal className="w-4 h-4 text-[#007D69]" />
                  <span>{t.filtersBtn}</span>
                </button>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAll}
                    className="text-xs font-semibold text-[#007D69] hover:underline px-1.5"
                  >
                    {t.clearFiltersLink}
                  </button>
                )}
              </div>

              {/* Grid / List View Toggle */}
              <div className="inline-flex items-center rounded-[10px] border border-[#E2EAE6] p-0.5 bg-[#F5FAF8]">
                <button
                  type="button"
                  onClick={() => changeViewMode('grid')}
                  aria-label="Grid view"
                  aria-pressed={viewMode === 'grid'}
                  className={`h-[34px] px-3 rounded-[8px] inline-flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                    viewMode === 'grid' ? 'bg-white text-[#007D69] shadow-xs' : 'text-[#657572]'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                  <span className="hidden sm:inline">{t.gridLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => changeViewMode('list')}
                  aria-label={t.listLabel}
                  aria-pressed={viewMode === 'list'}
                  className={`h-[34px] px-3 rounded-[8px] inline-flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                    viewMode === 'list' ? 'bg-white text-[#007D69] shadow-xs' : 'text-[#657572]'
                  }`}
                >
                  <List className="w-4 h-4" />
                  <span className="hidden sm:inline">{t.listLabel}</span>
                </button>
              </div>
            </div>

            {/* Result Count */}
            <div className="flex items-center justify-between gap-2 min-h-[22px]">
              <p className="text-[13.5px] text-[#657572]">
                {lang === 'hi' ? (
                  <>
                    कुल <b className="text-[#142F2D] font-semibold">{total}</b> में से{' '}
                    <b className="text-[#142F2D] font-semibold">
                      {startIdx}–{endIdx}
                    </b>{' '}
                    दवाइयाँ
                  </>
                ) : (
                  <>
                    {t.showingRangePrefix}{' '}
                    <b className="text-[#142F2D] font-semibold">
                      {startIdx}–{endIdx}
                    </b>{' '}
                    {t.ofWord} <b className="text-[#142F2D] font-semibold">{total}</b> {t.productsWord}
                  </>
                )}
              </p>
              {loading && items.length > 0 && (
                <span className="text-xs font-medium text-[#007D69]" aria-live="polite">
                  {t.loading}
                </span>
              )}
            </div>

            {/* States */}
            {loading && items.length === 0 ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-[18px]" aria-busy="true">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="bg-white border border-[#E2EAE6] rounded-[16px] p-3.5 sm:p-4 h-[310px] sm:h-[348px] animate-pulse"
                  >
                    <div className="h-[112px] sm:h-[145px] bg-[#F2F7F5] rounded-[12px] mb-3" />
                    <div className="h-4 bg-[#EBF2EF] rounded w-3/4 mb-2" />
                    <div className="h-3 bg-[#F2F7F5] rounded w-1/2 mb-2" />
                    <div className="h-3 bg-[#F2F7F5] rounded w-1/3" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="border border-[#B33D3D]/30 bg-[#B33D3D]/5 rounded-[16px] p-6 text-center space-y-3">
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
            ) : savedOnly && savedIds.length === 0 ? (
              <div className="border border-[#E2EAE6] rounded-[16px] p-10 text-center space-y-3">
                <p className="text-lg font-bold text-[#142F2D]">{t.noSavedTitle}</p>
                <p className="text-sm text-[#657572]">{t.noSavedSub}</p>
                <button
                  type="button"
                  onClick={() => {
                    if (defaultSavedOnly) router.push('/medicines');
                    else setSavedOnly(false);
                  }}
                  className="mt-2 px-5 py-2.5 rounded-[10px] bg-[#007D69] text-white text-sm font-semibold"
                >
                  {t.browseMedicinesBtn}
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="border border-[#E2EAE6] rounded-[16px] p-10 text-center space-y-2">
                <p className="font-semibold text-[#142F2D]">{t.notFoundTitle}</p>
                <p className="text-sm text-[#657572]">{t.notFoundSub}</p>
                <button
                  type="button"
                  onClick={resetAll}
                  className="mt-2 px-4 py-2 rounded-lg bg-[#007D69] text-white text-sm font-semibold"
                >
                  {t.clearFiltersLink}
                </button>
              </div>
            ) : viewMode === 'grid' ? (
              /* DEFAULT: 4-Col Desktop / 3-Col Tablet / 2-Col Mobile Product Grid */
              <div className={`grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-[18px] transition-opacity duration-150 ${loading ? 'opacity-65' : ''}`}>
                {items.map((med) => {
                  const fav = isFavourite(med.id);
                  const mrpDiff = med.mrpPaise > med.sellingPricePaise;
                  return (
                    <article
                      key={med.id}
                      className="bg-white border border-[#E2EAE6] rounded-[16px] p-3.5 sm:p-4 flex flex-col justify-between hover:shadow-md transition-shadow"
                    >
                      <div>
                        <div className="relative h-[112px] sm:h-[145px] bg-[#F8FBFA] rounded-[12px] flex items-center justify-center p-3 overflow-hidden mb-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavourite(med.id);
                            }}
                            aria-label={fav ? t.savedFavourite : t.saveFavourite}
                            aria-pressed={fav}
                            className="absolute top-2 right-2 z-10 w-8 h-8 rounded-full bg-white/90 border border-[#E2EAE6] flex items-center justify-center hover:bg-white transition-colors"
                          >
                            <Heart
                              className={`w-4 h-4 ${
                                fav ? 'fill-[#007D69] text-[#007D69]' : 'text-[#183B36]'
                              }`}
                            />
                          </button>

                          <MedicineImage
                            variant="card"
                            imageUrl={med.imageUrl}
                            medicineName={med.medicineName}
                            form={med.form}
                            packSize={med.packSize}
                            unit={med.unit}
                            showIllustrativeLabel
                            illustrativeText={t.illustrativeLabel}
                            className="!h-full !border-0"
                          />
                        </div>

                        <h2 className="text-[15px] sm:text-[16px] font-bold text-[#142F2D] leading-snug line-clamp-2">
                          {med.medicineName}
                        </h2>
                        <p className="text-[12.5px] sm:text-[13px] text-[#657572] mt-0.5 line-clamp-1">
                          {med.genericName || med.salt}
                        </p>
                        <p className="text-[12.5px] sm:text-[13px] font-medium text-[#263E3A] mt-1">
                          {med.packSize}
                        </p>
                      </div>

                      <div className="pt-3 mt-3 border-t border-[#E8EEEB] space-y-2.5">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-[18px] sm:text-[19px] font-extrabold text-[#007D69] tabular-nums">
                            {formatPublicPrice(med.sellingPricePaise, lang)}
                          </span>
                          {mrpDiff && med.mrpPaise > 0 && (
                            <span className="text-[13.5px] text-[#5B6B68] line-through tabular-nums">
                              {formatInrCompact(med.mrpPaise)}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          {renderStockBadge(med)}
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedMedicine(med)}
                          className="w-full h-[38px] rounded-[10px] border border-[#E2EAE6] hover:border-[#007D69] hover:bg-[#F5FAF8] text-[13.5px] font-semibold text-[#007D69] inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <span>{t.viewDetailsAction}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              /* SECONDARY: Two-Column Horizontal Card List View */
              <div
                className={`grid grid-cols-1 md:grid-cols-2 gap-4 transition-opacity duration-150 ${
                  loading ? 'opacity-65' : ''
                }`}
              >
                {items.map((med) => {
                  const fav = isFavourite(med.id);
                  const mrpDiff = med.mrpPaise > med.sellingPricePaise;
                  return (
                    <article
                      key={med.id}
                      onClick={() => setSelectedMedicine(med)}
                      className="h-full bg-white border border-[#E2EAE6] rounded-[14px] p-3.5 sm:p-4 flex items-stretch gap-3.5 hover:shadow-md hover:border-[#CBE7DD] transition-all cursor-pointer"
                    >
                      <div className="w-[78px] h-[78px] sm:w-[88px] sm:h-[88px] rounded-[12px] bg-[#F8FBFA] border border-[#E8EEEB] flex items-center justify-center p-1.5 shrink-0 self-center">
                        <MedicineImage
                          variant="thumb"
                          size={72}
                          imageUrl={med.imageUrl}
                          medicineName={med.medicineName}
                          form={med.form}
                          packSize={med.packSize}
                          unit={med.unit}
                          className="!border-0"
                        />
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h2 className="text-[15px] sm:text-[15.5px] font-bold text-[#142F2D] leading-snug line-clamp-2">
                              {med.medicineName}
                            </h2>
                            <p className="text-[12.5px] text-[#657572] mt-0.5 truncate">
                              {med.genericName || med.salt} · {med.packSize}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavourite(med.id);
                            }}
                            aria-label={fav ? t.savedFavourite : t.saveFavourite}
                            aria-pressed={fav}
                            className="w-8 h-8 rounded-full border border-[#E2EAE6] bg-white hover:bg-[#F5FAF8] flex items-center justify-center shrink-0 transition-colors"
                          >
                            <Heart
                              className={`w-4 h-4 ${
                                fav ? 'fill-[#007D69] text-[#007D69]' : 'text-[#183B36]'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <div className="flex items-baseline gap-1.5">
                              <span className="text-[16px] sm:text-[17px] font-extrabold text-[#007D69] tabular-nums">
                                {formatPublicPrice(med.sellingPricePaise, lang)}
                              </span>
                              {mrpDiff && med.mrpPaise > 0 && (
                                <span className="text-[12.5px] text-[#5B6B68] line-through tabular-nums">
                                  {formatInrCompact(med.mrpPaise)}
                                </span>
                              )}
                            </div>
                            {renderStockBadge(med)}
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedMedicine(med);
                            }}
                            className="text-[13px] font-semibold text-[#007D69] inline-flex items-center gap-1 hover:underline shrink-0"
                          >
                            <span>{t.viewDetailsAction}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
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

            {/* Mobile Filter Bottom Sheet */}
            {mobileFilterOpen && (
              <div
                role="dialog"
                aria-modal="true"
                aria-label={t.filtersBtn}
                className="fixed inset-0 z-50 md:hidden flex items-end bg-black/50"
                onClick={() => setMobileFilterOpen(false)}
              >
                <div
                  className="bg-white w-full rounded-t-2xl p-5 space-y-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between border-b border-[#E2EAE6] pb-3">
                    <h2 className="font-bold text-base text-[#142F2D]">{t.filtersBtn}</h2>
                    <button
                      type="button"
                      onClick={() => setMobileFilterOpen(false)}
                      aria-label={t.closeButton}
                      className="p-1.5 text-[#657572]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="space-y-3">
                    {hasMeaningfulCategories && (
                      <div>
                        <label className="block text-xs font-semibold text-[#657572] mb-1">
                          {t.allCategoriesOpt}
                        </label>
                        <CustomSelect
                          ariaLabel={t.allCategoriesOpt}
                          value={categoryFilter}
                          options={categoryOptions}
                          onChange={(val) => {
                            setCategoryFilter(val);
                            setPage(1);
                          }}
                          className="w-full"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-[#657572] mb-1">
                        {t.allAvailabilityOpt}
                      </label>
                      <CustomSelect
                        ariaLabel={t.allAvailabilityOpt}
                        value={stock}
                        options={availabilityOptions}
                        onChange={(val) => {
                          setStock(val as 'all' | 'in_stock' | 'low_stock' | 'out_of_stock');
                          setPage(1);
                        }}
                        className="w-full"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#657572] mb-1">
                        {t.sortLabel}
                      </label>
                      <CustomSelect
                        ariaLabel={t.sortLabel}
                        value={sort}
                        options={sortOptions}
                        onChange={(val) => {
                          setSort(val);
                          setPage(1);
                        }}
                        className="w-full"
                      />
                    </div>
                  </div>

                  <div className="flex gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        resetAll();
                        setMobileFilterOpen(false);
                      }}
                      className="flex-1 h-[44px] rounded-[10px] border border-[#E2EAE6] text-sm font-semibold text-[#142F2D]"
                    >
                      {t.clearFiltersLink}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobileFilterOpen(false)}
                      className="flex-1 h-[44px] rounded-[10px] bg-[#007D69] text-white text-sm font-semibold"
                    >
                      {t.applyFiltersBtn}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Medicine Details Modal */}
            {selectedMedicine && (
              <div
                role="dialog"
                aria-modal="true"
                className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
                onClick={() => setSelectedMedicine(null)}
              >
                <div
                  className="bg-white w-full sm:max-w-[560px] rounded-t-2xl sm:rounded-2xl border border-[#E2EAE6] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-3 border-b border-[#E8EEEB] pb-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <MedicineImage
                        variant="thumb"
                        size={64}
                        imageUrl={selectedMedicine.imageUrl}
                        medicineName={selectedMedicine.medicineName}
                        form={selectedMedicine.form}
                        packSize={selectedMedicine.packSize}
                        unit={selectedMedicine.unit}
                        className="rounded-[12px]"
                      />
                      <div className="min-w-0">
                        <h2 className="text-xl font-bold text-[#142F2D] truncate">
                          {selectedMedicine.medicineName}
                        </h2>
                        <p className="text-xs text-[#657572] mt-0.5 truncate">
                          {selectedMedicine.genericName || selectedMedicine.salt}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedMedicine(null)}
                      aria-label={t.closeButton}
                      className="p-2 rounded-lg hover:bg-[#F5FAF8] text-[#657572] shrink-0"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <dl className="divide-y divide-[#E8EEEB] text-sm">
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-[#657572]">{t.modalComposition}</dt>
                      <dd className="font-medium text-right text-[#142F2D]">
                        {selectedMedicine.salt}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-[#657572]">{t.modalManufacturer}</dt>
                      <dd className="font-medium text-right text-[#142F2D]">
                        {selectedMedicine.manufacturer}
                      </dd>
                    </div>
                    {selectedMedicine.categorySlug && (
                      <div className="py-2.5 flex justify-between gap-4">
                        <dt className="text-[#657572]">{t.categoryLabel}</dt>
                        <dd className="font-medium text-right text-[#142F2D]">
                          {selectedMedicine.categorySlug}
                        </dd>
                      </div>
                    )}
                    {selectedMedicine.strength && (
                      <div className="py-2.5 flex justify-between gap-4">
                        <dt className="text-[#657572]">{t.modalStrength}</dt>
                        <dd className="font-medium text-right text-[#142F2D]">
                          {selectedMedicine.strength}
                        </dd>
                      </div>
                    )}
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-[#657572]">{t.modalPackSize}</dt>
                      <dd className="font-medium text-right text-[#142F2D]">
                        {selectedMedicine.packSize}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-[#657572]">{t.modalMrp}</dt>
                      <dd className="text-[#657572] line-through tabular-nums">
                        {formatPublicPrice(selectedMedicine.mrpPaise, lang)}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-[#657572]">{t.modalSellingPrice}</dt>
                      <dd className="font-bold text-base text-[#007D69] tabular-nums">
                        {formatPublicPrice(selectedMedicine.sellingPricePaise, lang)}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between items-center gap-4">
                      <dt className="text-[#657572]">{t.modalStatus}</dt>
                      <dd>{renderStockBadge(selectedMedicine)}</dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-[#657572]">{t.modalUpdated}</dt>
                      <dd className="text-xs text-[#657572]">
                        {review?.lastInventoryUpdatedAtIst ||
                          review?.lastReviewedAtIst ||
                          t.notUpdatedYet}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-[#657572]">{t.modalRx}</dt>
                      <dd className="font-medium text-right text-[#142F2D]">
                        {selectedMedicine.prescriptionRequired ? t.modalRxYes : t.modalRxNo}
                      </dd>
                    </div>
                  </dl>

                  <p className="text-xs text-[#657572] bg-[#F5FAF8] border border-[#E2EAE6] rounded-xl p-3">
                    {t.modalConfirmNotice}
                  </p>

                  <div className="flex flex-wrap items-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => toggleFavourite(selectedMedicine.id)}
                      className={`inline-flex items-center justify-center gap-2 h-[44px] px-4 rounded-[10px] border text-sm font-semibold ${
                        isFavourite(selectedMedicine.id)
                          ? 'bg-[#E7F5EE] border-[#007D69] text-[#007D69]'
                          : 'border-[#E2EAE6] text-[#142F2D]'
                      }`}
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          isFavourite(selectedMedicine.id) ? 'fill-[#007D69] text-[#007D69]' : ''
                        }`}
                      />
                      <span>
                        {isFavourite(selectedMedicine.id) ? t.savedFavourite : t.saveFavourite}
                      </span>
                    </button>
                    {hasValidPhone(store.phone) && (
                      <a
                        href={formatTelHref(store.phone)}
                        className="flex-1 inline-flex items-center justify-center gap-2 h-[44px] px-4 rounded-[10px] bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold"
                      >
                        <Phone className="w-4 h-4" />
                        <span>{t.callStore}</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedMedicine(null)}
                      className="h-[44px] px-5 rounded-[10px] border border-[#E2EAE6] text-sm font-semibold text-[#142F2D]"
                    >
                      {t.closeButton}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {toast && (
              <div
                role="status"
                className="fixed bottom-20 md:bottom-6 right-4 z-50 bg-[#142F2D] text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg"
              >
                {toast}
              </div>
            )}
          </main>
        );
      }}
    </PublicShell>
  );
}
