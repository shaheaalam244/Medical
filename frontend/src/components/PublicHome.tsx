'use client';

import { visibleFaqs } from '@/lib/visibleFaqs';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  MapPin,
  Search,
  X,
  Clock,
  Clock3,
  Printer,
  ChevronRight,
  ChevronDown,
  ArrowRight,
  UserRound,
  Heart,
  Phone,
  Navigation,
  Download,
  ArrowUp,
  AlertTriangle,
  RefreshCw,
  ShieldCheck,
  FileText,
  ClipboardList,
} from 'lucide-react';
import { apiFetch, formatInrCompact, formatPublicPrice } from '@/lib/api';
import { computeIstOpenStatus } from '@/lib/hours';
import { publicLanguages, PublicLanguageSelect } from './PublicNavbar';
import { COPY, Lang, pickLocalized } from '@/lib/i18n';
import { useFavourites } from '@/lib/favourites';
import { PublicCategory, PublicMedicineItem, PublicStorePayload } from '@/types/api';
import {
  StockStatusBadge,
} from './MedicineAvailabilityTable';
import { MedicineImage } from './MedicineImage';
import { QrPosterTemplate } from './QrPosterTemplate';
import {
  DefaultMedicalLogo,
  MobileBottomBar,
  PublicNavbar,
  formatTelHref,
  hasValidPhone,
} from './PublicNavbar';
import { PublicFooter } from './PublicFooter';

function formatDateOnlyIst(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function PublicHome({ initialStore }: { initialStore: PublicStorePayload }) {
  const defaultLang: Lang = 'en';
  const [lang, setLang] = useState<Lang>(defaultLang);
  const [publicUrlDisplay, setPublicUrlDisplay] = useState('https://store.example');
  useEffect(() => {
    queueMicrotask(() => setPublicUrlDisplay(window.location.origin));
  }, []);

  // Search & Autocomplete
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PublicMedicineItem[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Category & Stock table state
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [items, setItems] = useState<PublicMedicineItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  const { isFavourite, toggleFavourite, toast } = useFavourites();

  // Modals & Accordion
  const [selectedMedicine, setSelectedMedicine] = useState<PublicMedicineItem | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const tableAbortRef = useRef<AbortController | null>(null);
  const suggestAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const allowed = publicLanguages(initialStore.store);
    const sync = () => {
      try {
        const saved = window.localStorage.getItem('sp_lang');
        const next = allowed.find(value => value === saved) ?? 'en';
        if (saved && saved !== next) window.localStorage.removeItem('sp_lang');
        setLang(next);
      } catch { setLang('en'); }
    };
    queueMicrotask(sync);
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [initialStore.store]);

  useEffect(() => {
    const prev = document.documentElement.lang;
    document.documentElement.lang = lang;
    return () => { document.documentElement.lang = prev; };
  }, [lang]);

  const toggleLang = (next: Lang) => {
    if (!publicLanguages(initialStore.store).includes(next)) return;
    setLang(next);
    try { window.localStorage.setItem('sp_lang', next); } catch { /* ephemeral preference */ }
  };

  // Debounced autocomplete (up to 6 suggestions)
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (!trimmed || !initialStore.store) {
      queueMicrotask(() => setSuggestions([]));
      return;
    }
    const timer = setTimeout(() => {
      if (suggestAbortRef.current) suggestAbortRef.current.abort();
      const ctrl = new AbortController();
      suggestAbortRef.current = ctrl;
      apiFetch<{ items: PublicMedicineItem[] }>(
        `/public/medicines?q=${encodeURIComponent(trimmed)}&limit=6&page=1`,
        { signal: ctrl.signal }
      )
        .then((res) => {
          if (res.ok && res.data) setSuggestions(res.data.items);
        })
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput, initialStore.store]);

  // Fetch stock table (5 rows initially, or server-side paginated when expanded)
  useEffect(() => {
    if (!initialStore.store || (!initialStore.isPublished && !initialStore.isAuthenticatedPreview)) {
      return;
    }
    if (tableAbortRef.current) tableAbortRef.current.abort();
    const ctrl = new AbortController();
    tableAbortRef.current = ctrl;

    queueMicrotask(() => {
      setLoading(true);
      setError(false);
    });

    const params = new URLSearchParams({
      q: activeQuery,
      category: selectedCategory,
      sort: 'available_first',
      page: '1',
      limit: '8',
    });

    apiFetch<{ items: PublicMedicineItem[] }>(`/public/medicines?${params.toString()}`, {
      signal: ctrl.signal,
    })
      .then((res) => {
        if (!res.ok || !res.data) {
          setError(true);
          return;
        }
        setItems(res.data.items);
        setTotal(res.meta?.total ?? res.data.items.length);
      })
      .catch((err: Error) => {
        if (err.name !== 'AbortError') setError(true);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [initialStore, activeQuery, selectedCategory, reloadTick]);

  // Escape & scroll lock for modals
  useEffect(() => {
    if (!selectedMedicine && !qrModalOpen && !helpModalOpen) return;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedMedicine(null);
        setQrModalOpen(false);
        setHelpModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [selectedMedicine, qrModalOpen, helpModalOpen]);

  const t = COPY[lang];

  // 1. API Error State
  if (initialStore.state === 'api_error') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F3F8F5] p-6 text-center">
        <div className="max-w-md w-full bg-white border border-[#DCE6E1] rounded-2xl p-8 space-y-4">
          <AlertTriangle className="w-8 h-8 text-[#B33D3D] mx-auto" />
          <h1 className="text-xl font-bold text-[#123932]">{t.serverError}</h1>
          {initialStore.errorMessage && (
            <p className="text-xs text-[#526A63]">{initialStore.errorMessage}</p>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#007555] text-white text-sm font-semibold"
          >
            <RefreshCw className="w-4 h-4" />
            {t.retry}
          </button>
        </div>
      </div>
    );
  }

  // 2. Missing Setup or Explicit Draft
  if (!initialStore.store || (!initialStore.isPublished && !initialStore.isAuthenticatedPreview)) {
    const isMissing = initialStore.state === 'missing_setup';
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F3F8F5] p-6 text-center">
        <div className="max-w-md w-full bg-white border border-[#DCE6E1] rounded-2xl p-8 space-y-4">
          <ShieldCheck className="w-8 h-8 text-[#007555] mx-auto" />
          <h1 className="text-xl font-bold text-[#123932]">
            {isMissing ? t.missingSetupTitle : t.draftTitle}
          </h1>
          <p className="text-sm text-[#526A63]">{isMissing ? t.missingSetupBody : t.draftBody}</p>
          <div className="pt-2">
            <Link
              href="/admin/login"
              className="inline-flex items-center px-5 py-2.5 rounded-xl bg-[#007555] text-white text-sm font-semibold"
            >
              {t.adminLink}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const store = initialStore.store;
  const faqs = visibleFaqs(initialStore.faqs, lang);
  const categories: PublicCategory[] = initialStore.categories || [];
  const featuredCategories = categories.filter((c) => c.isFeatured);
  const visibleCategories = showAllCategories
    ? categories
    : (featuredCategories.length > 0 ? featuredCategories : categories).slice(0, 4);
  const selectedCategoryObj = categories.find((c) => c.slug === selectedCategory) || null;
  const review = initialStore.review;

  const displayStoreName = pickLocalized(lang, store.storeName, store.storeNameHi, store.storeNameMr);
  const displayAddress = pickLocalized(
    lang,
    store.licensedAddress,
    store.licensedAddressHi,
    store.licensedAddressMr
  );
  const displayHours = pickLocalized(lang, store.openingHours, store.openingHoursHi, store.openingHoursMr);

  const heroImgSrc = store.heroPhotoUrl || '/images/home/medicine-hero.webp';
  const visitImgSrc = store.visitPhotoUrl || '/images/pharmacy/visit-pharmacy.webp';
  const heroLine1 =
    pickLocalized(lang, store.heroLine1En, store.heroLine1Hi, store.heroLine1Mr) || t.heroLine1;
  const heroLine2 =
    pickLocalized(lang, store.heroLine2En, store.heroLine2Hi, store.heroLine2Mr) || t.heroLine2;
  const searchPlaceholder =
    pickLocalized(
      lang,
      store.searchPlaceholderEn,
      store.searchPlaceholderHi,
      store.searchPlaceholderMr
    ) || t.searchPlaceholder;
  const popularSearchTerms =
    store.popularSearches && store.popularSearches.length > 0
      ? store.popularSearches
      : ['Dolo 650', 'Vitamin C', 'ORS'];
  const lastStockDate = review?.lastInventoryUpdatedAt || review?.lastReviewedAt;
  const noticeText = (() => {
    const custom =
      lang === 'mr'
        ? store.noticeTextMr
        : lang === 'hi'
          ? store.noticeTextHi
          : store.noticeTextEn;
    if (custom && custom.trim()) return custom.trim();
    if (!lastStockDate) return '';
    const updatedDate = formatDateOnlyIst(lastStockDate);
    if (lang === 'mr') return `साठा अद्ययावत: ${updatedDate} · ${t.prodNoticeSuffix}`;
    return lang === 'hi'
      ? `स्टॉक अपडेट: ${updatedDate} · कृपया स्टोर पर उपलब्धता की पुष्टि करें।`
      : `Stock updated ${updatedDate} · ${t.prodNoticeSuffix}`;
  })();
  const showNotice = store.noticeEnabled !== false && Boolean(noticeText);
  const mapsHref =
    store.latitude && store.longitude
      ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
          `${store.latitude},${store.longitude}`
        )}`
      : store.mapUrl ||
        (store.licensedAddress
          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              store.licensedAddress
            )}`
          : '');
  const qaCards = store.quickAccessCards || {
    priceList: true,
    saved: true,
    storeInfo: true,
    help: true,
  };
  const showQuickAccess = store.showQuickAccess !== false;
  const showVisitBanner = store.showVisitBanner !== false;
  const openStatus = computeIstOpenStatus(
    store.openTime24,
    store.closeTime24,
    store.weeklyHolidays,
    store.specialClosures
  );

  const triggerSearch = (term: string) => {
    setSearchInput(term);
    setActiveQuery(term.trim());
    setShowSuggestions(false);
    document.getElementById('stock')?.scrollIntoView({ behavior: 'smooth' });
  };

  const clearAllFilters = () => {
    setSearchInput('');
    setActiveQuery('');
    setSelectedCategory('');
  };

  const handleSelectCategory = (slug: string) => {
    setSelectedCategory(slug);
    document.getElementById('stock')?.scrollIntoView({ behavior: 'smooth' });
  };

  const allMedicinesHref = (() => {
    const p = new URLSearchParams();
    if (activeQuery) p.set('q', activeQuery);
    if (selectedCategory) p.set('category', selectedCategory);
    const qs = p.toString();
    return qs ? `/medicines?${qs}` : '/medicines';
  })();

  const handlePrintQrPoster = () => {
    document.body.classList.add('printing-qr-poster');
    window.print();
    setTimeout(() => document.body.classList.remove('printing-qr-poster'), 500);
  };

  return (
    <div id="top" className="min-h-screen flex flex-col bg-white text-[#123932] pb-[76px] md:pb-0">
      {/* 1. Sticky Healthcare Navbar */}
      <PublicNavbar store={store} lang={lang} onToggleLang={toggleLang} />

      <main className="flex-1">
      {/* 1.5 Information Notice Strip */}
      {showNotice && (
        <div className="no-print max-w-[1280px] w-full mx-auto px-4 md:px-6 mt-[18px] mb-[16px]">
          <div className="bg-[#F1F8F6] rounded-[10px] min-h-[40px] px-4 py-2 flex items-center text-[13.5px] md:text-[14px] font-medium text-[#365F57]">
            <p>{noticeText}</p>
          </div>
        </div>
      )}

      {/* 2. Contained Mint-Green Hero Banner (matched seamlessly to studio image #C1E0DA) */}
      <section id="hero" className={`no-print scroll-mt-[90px] ${showNotice ? '' : 'mt-5'}`}>
        <div className="max-w-[1280px] mx-auto px-4 md:px-6">
          <div className="relative rounded-[24px] md:rounded-[28px] bg-[#C1E0DA] grid grid-cols-1 lg:grid-cols-[minmax(0,52fr)_minmax(0,48fr)] items-center min-h-[380px] lg:min-h-[430px]">
            {/* Left Content Column */}
            <div className="min-w-0 relative z-20 px-5 pt-7 pb-5 sm:px-8 lg:pl-[54px] lg:pr-4 lg:py-10">
              <h1 className="text-[clamp(36px,4.5vw,64px)] leading-[1.05] font-extrabold tracking-[-0.03em]">
                <span className="block text-[#103B35]">{heroLine1}</span>
                <span className="block text-[#007D69]">{heroLine2}</span>
              </h1>

              {/* White Search Bar */}
              <div className="relative w-full max-w-[560px] mt-6 lg:mt-8">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    triggerSearch(searchInput);
                  }}
                  className="flex items-center bg-white rounded-[15px] h-[62px] md:h-[68px] p-2 shadow-[0_6px_24px_rgba(16,59,53,0.06)] focus-within:ring-2 focus-within:ring-[#007D69]/30"
                >
                  <Search className="w-[22px] h-[22px] text-[#657572] shrink-0 ml-3 mr-2.5" />
                  <input
                    id="hero-medicine-search"
                    type="text"
                    value={searchInput}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                    onChange={(e) => {
                      setSearchInput(e.target.value);
                      setShowSuggestions(true);
                    }}
                    placeholder={searchPlaceholder}
                    aria-label={searchPlaceholder}
                    className="flex-1 min-w-0 bg-transparent text-[15px] md:text-[16px] font-medium text-[#103B35] placeholder:text-[#657572] border-0 focus:outline-none"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput('');
                        setActiveQuery('');
                        setSuggestions([]);
                      }}
                      aria-label={t.clearSearch}
                      className="p-2 text-[#596967] hover:text-[#103B35] shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="submit"
                    className="h-[46px] md:h-[52px] px-5 md:px-7 rounded-[12px] bg-[#007D69] hover:bg-[#006653] text-white text-[15px] md:text-[16px] font-bold shrink-0 ml-1 transition-colors"
                  >
                    {t.searchButton}
                  </button>
                </form>

                {/* Autocomplete Suggestions (unclipped above surrounding sections) */}
                {showSuggestions && suggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-[72px] z-50 bg-white border border-[#E5EBE9] rounded-[14px] shadow-xl overflow-hidden">
                    {suggestions.map((sug) => (
                      <button
                        key={sug.id}
                        type="button"
                        onMouseDown={() => {
                          setSelectedMedicine(sug);
                          setShowSuggestions(false);
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-[#F1F8F6] flex items-center justify-between gap-3 border-b border-[#E5EBE9]/70 last:border-b-0 text-sm"
                      >
                        <span className="font-semibold text-[#142F2D] truncate">
                          {sug.medicineName}
                        </span>
                        <span className="text-xs font-bold text-[#007D69] shrink-0">
                          {formatPublicPrice(sug.sellingPricePaise, lang)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Popular Searches (underlined links, no pill chips) */}
              <div className="mt-4 md:mt-5 flex flex-wrap items-center gap-x-[16px] gap-y-2 text-[13.5px]">
                <span className="text-[#4B635E] font-normal">{t.popularSearchesLabel}</span>
                {popularSearchTerms.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => triggerSearch(term)}
                    className="font-semibold text-[#103B35] hover:text-[#007D69] underline underline-offset-4 transition-colors"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>

            {/* Right Product Image Column */}
            <div className="min-w-0 relative flex items-center justify-center lg:justify-end overflow-hidden rounded-b-[24px] lg:rounded-b-none lg:rounded-r-[28px] h-[230px] sm:h-[290px] lg:h-[430px]">
              <Image
                src={heroImgSrc}
                alt="Medicines, capsules, blister packs and eucalyptus leaves"
                width={560}
                height={430}
                unoptimized
                className="w-full h-full object-contain object-center lg:object-right select-none"
                style={
                  !store.heroPhotoUrl
                    ? {
                        WebkitMaskImage:
                          'radial-gradient(ellipse 86% 86% at 54% 52%, black 58%, transparent 98%)',
                        maskImage:
                          'radial-gradient(ellipse 86% 86% at 54% 52%, black 58%, transparent 98%)',
                      }
                    : undefined
                }
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2.5 Browse by category */}
      {categories.length > 0 && (
        <section id="categories" className="no-print bg-white py-9 md:py-11">
          <div className="max-w-[1280px] mx-auto px-4 md:px-6">
            <div className="flex items-center justify-between gap-4 mb-6">
              <h2 className="text-[26px] md:text-[32px] font-extrabold text-[#142F2C] tracking-[-0.8px]">
                {t.browseByCategoryTitle}
              </h2>
              {categories.length > 4 && (
                <button
                  type="button"
                  onClick={() => setShowAllCategories((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-[16px] md:text-[17px] font-semibold text-[#007555] hover:underline bg-transparent border-0 p-0 shrink-0"
                >
                  <span>{showAllCategories ? t.showLessCategories : t.viewAllCategories}</span>
                  {showAllCategories ? (
                    <ArrowUp className="w-4 h-4" />
                  ) : (
                    <ArrowRight className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-[18px]">
              {visibleCategories.map((cat) => {
                const label = pickLocalized(lang, cat.name, cat.nameHindi, cat.nameMarathi);
                const isSelected = selectedCategory === cat.slug;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleSelectCategory(cat.slug)}
                    style={{ backgroundColor: cat.backgroundColor || '#F3F8F5' }}
                    className={`group text-left rounded-[14px] md:rounded-[18px] p-3.5 md:px-5 md:py-4 min-h-[120px] md:h-[128px] flex flex-col md:flex-row items-center justify-between gap-2 md:gap-3 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-[#007555] ${
                      isSelected ? 'ring-2 ring-[#007555]' : ''
                    }`}
                  >
                    {cat.image && (
                      <Image
                        src={cat.image}
                        alt={label}
                        width={88}
                        height={88}
                        unoptimized
                        className="w-[60px] h-[60px] md:w-[88px] md:h-[88px] object-contain shrink-0 transition-transform duration-200 group-hover:scale-[1.04]"
                      />
                    )}
                    <span className="flex-1 min-w-0 text-[14px] md:text-[18px] font-bold text-[#172F2D] leading-[1.3] text-center md:text-left">
                      {label}
                    </span>
                    <ChevronRight className="hidden md:block w-[18px] h-[18px] text-[#183D36] shrink-0 transition-transform duration-200 group-hover:translate-x-[3px]" />
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 3. Medicine Availability Section (#FFFFFF) */}
      <section id="stock" className="no-print scroll-mt-[80px] bg-white py-8 md:py-12">
        <div className="max-w-[1280px] mx-auto px-4 md:px-6 space-y-6">
          {/* Header: Row 1 & Row 2 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-[28px] md:text-[32px] font-extrabold text-[#142F2C] tracking-[-0.8px]">
                {t.medicineAvailabilityTitle}
              </h2>
              <Link
                href={allMedicinesHref}
                className="inline-flex items-center gap-1.5 text-[15px] md:text-[16px] font-semibold text-[#007555] hover:underline shrink-0"
              >
                <span>{t.allMedicinesLink}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-[14px] md:text-[15px] text-[#657572]">
              <p className="inline-flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#007555] shrink-0" />
                <span>
                  {t.lastUpdatedLabel}{' '}
                  {review?.lastInventoryUpdatedAtIst ||
                    review?.lastReviewedAtIst ||
                    (lastStockDate ? formatDateOnlyIst(lastStockDate) : t.notUpdatedYet)}
                </span>
              </p>

              <Link
                href="/store-info#pharmacists"
                className="inline-flex items-center gap-1.5 font-medium text-[#007555] hover:underline"
              >
                <UserRound className="w-4 h-4 shrink-0" />
                <span>{t.licencePharmacistLink}</span>
              </Link>
            </div>
          </div>

          {(activeQuery || selectedCategoryObj) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm bg-[#F3F8F5] px-4 py-2.5 rounded-xl border border-[#DCE6E1]">
              <div className="flex flex-wrap items-center gap-3">
                {selectedCategoryObj && (
                  <span>
                    {t.categoryLabel}:{' '}
                    <b>
                      {pickLocalized(
                        lang,
                        selectedCategoryObj.name,
                        selectedCategoryObj.nameHindi,
                        selectedCategoryObj.nameMarathi
                      )}
                    </b>
                  </span>
                )}
                {activeQuery && (
                  <span>
                    {t.searchButton}: <b>{activeQuery}</b>
                  </span>
                )}
                <span className="text-[#526A63]">
                  ({total} {t.medicinesWord})
                </span>
              </div>
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs font-semibold text-[#007555] hover:underline"
              >
                {t.clearFilter}
              </button>
            </div>
          )}

          {loading ? (
            <div className="border border-[#DFE7E4] rounded-[18px] p-10 text-center text-sm text-[#657572]">
              {t.loading}
            </div>
          ) : error ? (
            <div className="border border-[#B33D3D]/30 bg-[#B33D3D]/5 rounded-[18px] p-6 text-center space-y-3">
              <p className="text-sm text-[#B33D3D] font-medium">{t.serverError}</p>
              <button
                type="button"
                onClick={() => setReloadTick((v) => v + 1)}
                className="px-4 py-2 rounded-lg bg-[#B33D3D] text-white text-sm font-semibold"
              >
                {t.retry}
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="border border-[#DFE7E4] rounded-[18px] p-8 text-center space-y-3">
              <p className="text-base font-semibold text-[#142F2C]">
                {selectedCategory && !activeQuery
                  ? t.noCategoryMedicines
                  : activeQuery || selectedCategory
                    ? t.notFoundTitle
                    : t.emptyInventory}
              </p>
              {(activeQuery || selectedCategory) && (
                <>
                  {!selectedCategory && <p className="text-sm text-[#657572]">{t.notFoundSub}</p>}
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="px-4 py-2 rounded-lg bg-[#007555] text-white text-sm font-semibold"
                  >
                    {selectedCategory ? t.viewAllMedicines : t.clearSearch}
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 md:gap-5">
              {items.map((item) => {
                const fav = isFavourite(item.id);
                const mrpDiff = item.mrpPaise > item.sellingPricePaise && item.sellingPricePaise > 0;
                const badgeCls =
                  item.stockStatus === 'out_of_stock'
                    ? 'bg-[#FDECEC] text-[#B63C3C]'
                    : item.stockStatus === 'low_stock'
                      ? 'bg-[#FFF5DC] text-[#966100]'
                      : 'bg-[#E4F7EF] text-[#007456]';
                const badgeLabel =
                  item.stockStatus === 'out_of_stock'
                    ? `${t.outOfStockText}`
                    : item.stockStatus === 'low_stock'
                      ? `${t.lowStockText} (${item.availableQuantity})`
                      : `${t.inStockText} (${item.availableQuantity})`;

                return (
                  <article
                    key={item.id}
                    className="h-full flex flex-col bg-white border border-[#DFE7E4] rounded-[16px] p-3.5 sm:p-4 hover:border-[#007D69] transition-colors"
                  >
                    <div className="relative mb-3">
                      <MedicineImage
                        variant="card"
                        imageUrl={item.imageUrl}
                        medicineName={item.medicineName}
                        form={item.form}
                        packSize={item.packSize}
                        unit={item.unit}
                        showIllustrativeLabel
                        illustrativeText={t.illustrativeLabel}
                      />
                      <button
                        type="button"
                        aria-label={fav ? t.savedFavourite : t.saveFavourite}
                        onClick={() => toggleFavourite(item.id)}
                        className={`absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-lg border flex items-center justify-center transition-colors shadow-sm ${
                          fav
                            ? 'bg-[#FDECEC] border-[#F6C8C8] text-[#B63C3C]'
                            : 'bg-white/95 border-[#E2EAE6] text-[#657572] hover:text-[#007D69]'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${fav ? 'fill-current' : ''}`} />
                      </button>
                    </div>

                    <div className="flex-1 flex flex-col">
                      <h3 className="text-[16px] font-bold text-[#142F2D] leading-snug line-clamp-2">
                        {item.medicineName}
                      </h3>
                      <p className="text-[13px] text-[#596967] mt-1 line-clamp-1">
                        {item.genericName || item.salt}
                      </p>
                      <p className="text-[12px] text-[#657572] mt-0.5 line-clamp-1">
                        {item.manufacturer} · {item.packSize}
                      </p>

                      <div className="mt-3 pt-3 border-t border-[#E8EEEB] flex items-baseline gap-2 flex-wrap">
                        <span className="text-[18px] font-extrabold text-[#007D69] tabular-nums">
                          {formatPublicPrice(item.sellingPricePaise, lang)}
                        </span>
                        {mrpDiff && item.mrpPaise > 0 && (
                          <span className="text-[13px] text-[#5B6B68] line-through tabular-nums">
                            {formatInrCompact(item.mrpPaise)}
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-lg text-[12px] font-semibold whitespace-nowrap ${badgeCls}`}
                        >
                          {badgeLabel}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedMedicine(item)}
                        className="mt-3 w-full h-[38px] rounded-xl border border-[#007D69]/30 bg-[#F1F8F6] hover:bg-[#007D69] text-[#007D69] hover:text-white text-xs font-bold transition-colors"
                      >
                        {t.viewDetailsAction}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 5 & 6. Quick Access Cards & Visit the Pharmacy Banner */}
      {(showQuickAccess || showVisitBanner) && (
        <section id="quick-access" className="no-print bg-white pb-10 md:pb-12">
          <div className="max-w-[1280px] mx-auto px-4 md:px-6">
            {showQuickAccess && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-[18px]">
                {qaCards.priceList && (
                  <Link
                    href="/medicines"
                    className="group bg-white border border-[#DFE7E4] rounded-[16px] p-3.5 md:px-5 md:py-4 md:h-[96px] flex items-center justify-between gap-3 transition-all duration-[180ms] hover:border-[#007555]/40 hover:bg-[#F7FBF9]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-[38px] h-[38px] md:w-[48px] md:h-[48px] rounded-[12px] bg-[#E5F6F1] text-[#007D69] flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5 md:w-6 md:h-6" strokeWidth={1.85} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] md:text-[17px] font-bold text-[#172F2D] leading-[1.3] truncate">
                          {t.qaPriceListTitle}
                        </p>
                        <p className="text-[12px] md:text-[13.5px] text-[#687673] mt-0.5 truncate">
                          {t.qaPriceListSub}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="hidden sm:block w-[18px] h-[18px] text-[#81948E] shrink-0 transition-transform duration-[180ms] group-hover:translate-x-[3px]" />
                  </Link>
                )}

                {qaCards.saved && (
                  <Link
                    href="/medicines?saved=1"
                    className="group bg-white border border-[#DFE7E4] rounded-[16px] p-3.5 md:px-5 md:py-4 md:h-[96px] flex items-center justify-between gap-3 transition-all duration-[180ms] hover:border-[#007555]/40 hover:bg-[#F7FBF9]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-[38px] h-[38px] md:w-[48px] md:h-[48px] rounded-[12px] bg-[#E5F6F1] text-[#007D69] flex items-center justify-center shrink-0">
                        <Heart className="w-5 h-5 md:w-6 md:h-6" strokeWidth={1.85} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] md:text-[17px] font-bold text-[#172F2D] leading-[1.3] truncate">
                          {t.qaSavedTitle}
                        </p>
                        <p className="text-[12px] md:text-[13.5px] text-[#687673] mt-0.5 truncate">
                          {t.qaSavedSub}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="hidden sm:block w-[18px] h-[18px] text-[#81948E] shrink-0 transition-transform duration-[180ms] group-hover:translate-x-[3px]" />
                  </Link>
                )}

                {qaCards.storeInfo && (
                  <Link
                    href="/store-info"
                    className="group bg-white border border-[#DFE7E4] rounded-[16px] p-3.5 md:px-5 md:py-4 md:h-[96px] flex items-center justify-between gap-3 transition-all duration-[180ms] hover:border-[#007555]/40 hover:bg-[#F7FBF9]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-[38px] h-[38px] md:w-[48px] md:h-[48px] rounded-[12px] bg-[#E5F6F1] text-[#007D69] flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-5 h-5 md:w-6 md:h-6" strokeWidth={1.85} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] md:text-[17px] font-bold text-[#172F2D] group-hover:text-[#007555] leading-[1.3] truncate transition-colors">
                          {t.qaStoreInfoTitle}
                        </p>
                        <p className="text-[12px] md:text-[13.5px] text-[#687673] mt-0.5 truncate">
                          {t.qaStoreInfoSub}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="hidden sm:block w-[18px] h-[18px] text-[#81948E] shrink-0 transition-transform duration-[180ms] group-hover:translate-x-[3px]" />
                  </Link>
                )}

                {qaCards.help && (
                  <button
                    type="button"
                    onClick={() => setHelpModalOpen(true)}
                    className="group text-left bg-white border border-[#DFE7E4] rounded-[16px] p-3.5 md:px-5 md:py-4 md:h-[96px] flex items-center justify-between gap-3 transition-all duration-[180ms] hover:border-[#007555]/40 hover:bg-[#F7FBF9]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-[38px] h-[38px] md:w-[48px] md:h-[48px] rounded-[12px] bg-[#E5F6F1] text-[#007D69] flex items-center justify-center shrink-0">
                        <ClipboardList className="w-5 h-5 md:w-6 md:h-6" strokeWidth={1.85} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] md:text-[17px] font-bold text-[#172F2D] leading-[1.3] truncate">
                          {t.qaHelpTitle}
                        </p>
                        <p className="text-[12px] md:text-[13.5px] text-[#687673] mt-0.5 truncate">
                          {t.qaHelpSub}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="hidden sm:block w-[18px] h-[18px] text-[#81948E] shrink-0 transition-transform duration-[180ms] group-hover:translate-x-[3px]" />
                  </button>
                )}
              </div>
            )}

            {showVisitBanner && (
              <div
                id="visit-banner"
                className={`${
                  showQuickAccess ? 'mt-8 md:mt-9' : ''
                } rounded-[22px] overflow-hidden grid grid-cols-1 md:grid-cols-2 md:h-[370px]`}
              >
                {/* Left 50% Store Info */}
                <div className="bg-[#E5F6F1] p-6 sm:p-8 lg:px-11 lg:py-9 flex flex-col justify-center">
                  <p
                    className={`text-[12px] md:text-[13px] font-bold text-[#007555] mb-3 ${
                      lang === 'en' ? 'uppercase tracking-[2px]' : ''
                    }`}
                  >
                    {t.visitLabel}
                  </p>
                  <h2
                    className={`text-[24px] sm:text-[32px] lg:text-[36px] font-extrabold text-[#142F2C] leading-[1.2] ${
                      lang === 'en' ? 'uppercase tracking-[-1px]' : ''
                    }`}
                  >
                    {displayStoreName}
                  </h2>
                  <div className="mt-3.5 flex items-start gap-2 text-[14.5px] md:text-[15.5px] font-medium text-[#263E3A]">
                    <MapPin className="w-5 h-5 text-[#007555] shrink-0 mt-0.5" />
                    <span>{displayAddress}</span>
                  </div>
                  {displayHours && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[14px] md:text-[15px] font-medium text-[#526A63]">
                      <span className="inline-flex items-center gap-2">
                        <Clock3 className="w-[18px] h-[18px] text-[#007555] shrink-0" />
                        <span>{displayHours}</span>
                      </span>
                      {openStatus && (
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            openStatus === 'open'
                              ? 'bg-[#D6F3E7] text-[#007456]'
                              : 'bg-[#FDECEC] text-[#B63C3C]'
                          }`}
                        >
                          {openStatus === 'open' ? t.openNow : t.closedNow}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-6 flex flex-wrap gap-3">
                    <Link
                      href="/store-info"
                      className="inline-flex items-center justify-center gap-2 h-[46px] md:h-[48px] px-5 md:px-6 rounded-[11px] bg-[#007B67] hover:bg-[#005F46] text-white text-[15px] font-semibold transition-colors"
                    >
                      <span>{t.visitStoreDetailsBtn}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                    {mapsHref && (
                      <a
                        href={mapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 h-[46px] md:h-[48px] px-5 rounded-[11px] bg-white border border-[#DFE7E4] hover:bg-[#F3F8F5] text-[#007B67] text-[15px] font-semibold transition-colors"
                      >
                        <Navigation className="w-[18px] h-[18px] shrink-0" />
                        <span>{t.visitSearchMapsBtn}</span>
                      </a>
                    )}
                  </div>
                </div>

                {/* Right 50% Pharmacy Handover Photo */}
                <div className="h-[220px] sm:h-[250px] md:h-full w-full">
                  <Image
                    src={visitImgSrc}
                    alt={displayStoreName}
                    width={640}
                    height={360}
                    unoptimized
                    className="w-full h-full object-cover object-center"
                  />
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 5. Frequently Asked Questions */}
      {faqs.length > 0 && (
        <section aria-labelledby="faq-title" className="no-print bg-white pt-3 pb-8 md:pb-12">
          <div className="max-w-[1280px] mx-auto px-4 md:px-6">

            <div id="faq" className="scroll-mt-[84px] space-y-4">
              <h2 id="faq-title" className="text-[24px] md:text-[30px] font-bold text-[#123932]">{t.faqTitle}</h2>
              <div className="space-y-2.5">
                {faqs.map((faq, idx) => {
                  const isOpen = openFaqIdx === idx;
                  const qText = faq.question;
                  const aText = faq.answer;
                  return (
                    <div key={faq.id} lang={faq.language} className={isOpen ? "rounded-2xl border border-[#AAD9CB] bg-[#F2FAF7]" : "rounded-2xl border border-[#DCE6E1]"}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={`answer-${idx}`}
                        onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                        className="w-full flex min-h-14 rounded-2xl px-4 py-3 focus-visible:outline-[#007555] items-center justify-between gap-3 text-left font-semibold text-[15px] md:text-[16px] text-[#123932]"
                      >
                        <span className="min-w-0 break-words">{qText}</span>
                        <ChevronDown
                          className={`w-4 h-4 text-[#007555] shrink-0 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      <p id={`answer-${idx}`} hidden={!isOpen} className="px-4 pb-4 max-w-[82ch] whitespace-pre-line break-words text-[14px] md:text-[15px] text-[#526A63] leading-relaxed">
                          {aText}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}
      </main>

      {/* 6. Compact Dark Green Footer (#103E34) */}
      <PublicFooter showFaq={faqs.length > 0} store={store} lang={lang} />

      {/* Medicine Details Modal (520–600px desktop, bottom sheet mobile) */}
      {selectedMedicine && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="med-modal-title"
          className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setSelectedMedicine(null)}
        >
          <div
            className="bg-white w-full sm:max-w-[560px] rounded-t-2xl sm:rounded-2xl border border-[#DFE7E4] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E8EEEB] pb-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <MedicineImage
                  variant="thumb"
                  size={48}
                  imageUrl={selectedMedicine.imageUrl}
                  medicineName={selectedMedicine.medicineName}
                  form={selectedMedicine.form}
                  packSize={selectedMedicine.packSize}
                  unit={selectedMedicine.unit}
                />
                <div className="min-w-0">
                  <h2 id="med-modal-title" className="text-xl font-bold text-[#142F2C] truncate">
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
                className="p-2 rounded-lg hover:bg-[#F3F8F5] text-[#526A63] shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div>
                <dt className="text-xs text-[#657572]">{t.modalComposition}</dt>
                <dd className="font-medium text-[#183331]">{selectedMedicine.salt}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#657572]">{t.modalManufacturer}</dt>
                <dd className="font-medium text-[#183331]">{selectedMedicine.manufacturer}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#657572]">{t.modalStrength}</dt>
                <dd className="font-medium text-[#183331]">{selectedMedicine.strength || '-'}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#657572]">{t.modalPackSize}</dt>
                <dd className="font-medium text-[#183331]">{selectedMedicine.packSize}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#657572]">{t.modalSellingPrice}</dt>
                <dd className="flex items-baseline gap-2">
                  <span className="font-bold text-[#15332F] text-base">
                    {formatPublicPrice(selectedMedicine.sellingPricePaise, lang)}
                  </span>
                  {selectedMedicine.sellingPricePaise > 0 &&
                    selectedMedicine.mrpPaise > selectedMedicine.sellingPricePaise && (
                      <span className="text-xs text-[#71807D] line-through">
                        {formatInrCompact(selectedMedicine.mrpPaise)}
                      </span>
                    )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#657572]">{t.modalQuantity}</dt>
                <dd className="font-medium text-[#183331]">
                  {selectedMedicine.availableQuantity} {selectedMedicine.unit}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#657572]">{t.modalStatus}</dt>
                <dd className="mt-0.5"><StockStatusBadge item={selectedMedicine} t={t} /></dd>
              </div>
              <div>
                <dt className="text-xs text-[#657572]">{t.modalRx}</dt>
                <dd className="font-medium text-xs text-[#183331]">
                  {selectedMedicine.prescriptionRequired ? t.modalRxYes : t.modalRxNo}
                </dd>
              </div>
            </dl>

            <div className="p-3.5 rounded-xl bg-[#F5F8F7] border border-[#E8EEEB] text-xs text-[#586B66] space-y-1">
              <p>
                <b>{t.modalUpdated}:</b>{' '}
                {review?.lastInventoryUpdatedAtIst || review?.lastReviewedAtIst || t.notUpdatedYet}
              </p>
              <p>{t.modalConfirmNotice}</p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => toggleFavourite(selectedMedicine.id)}
                className="inline-flex items-center gap-2 h-[44px] px-4 rounded-[10px] border border-[#DFE7E4] text-sm font-semibold text-[#183331] hover:bg-[#F5F8F7]"
              >
                <Heart
                  className={`w-4 h-4 ${
                    isFavourite(selectedMedicine.id)
                      ? 'fill-[#007555] text-[#007555]'
                      : 'text-[#183B36]'
                  }`}
                />
                <span>
                  {isFavourite(selectedMedicine.id) ? t.savedFavourite : t.saveFavourite}
                </span>
              </button>

              <div className="flex items-center gap-2">
                {hasValidPhone(store.phone) && (
                  <a
                    href={formatTelHref(store.phone)}
                    className="inline-flex items-center gap-1.5 h-[44px] px-4 rounded-[10px] bg-[#007555] text-white text-sm font-semibold"
                  >
                    <Phone className="w-4 h-4" />
                    <span>{t.callStore}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedMedicine(null)}
                  className="h-[44px] px-4 rounded-[10px] border border-[#DFE7E4] text-sm font-semibold text-[#183331]"
                >
                  {t.closeButton}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Help Modal */}
      {helpModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-modal-title"
          className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setHelpModalOpen(false)}
        >
          <div
            className="bg-white w-full sm:max-w-[540px] rounded-t-2xl sm:rounded-2xl border border-[#DFE7E4] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E8EEEB] pb-3">
              <h2 id="help-modal-title" className="text-xl font-bold text-[#142F2C]">
                {t.helpModalTitle}
              </h2>
              <div className="flex items-center gap-2">
                <PublicLanguageSelect store={store} lang={lang} onToggleLang={toggleLang} />
                <button
                  type="button"
                  onClick={() => setHelpModalOpen(false)}
                  aria-label={t.closeButton}
                  className="p-2 rounded-lg hover:bg-[#F3F8F5]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="space-y-3 text-sm text-[#526A63]">
              <div className="p-3.5 rounded-xl bg-[#F5F8F7] border border-[#E8EEEB]">
                <p className="font-semibold text-[#142F2C] mb-1">{t.searchButton}</p>
                <p>{t.helpSearchTip}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F5F8F7] border border-[#E8EEEB]">
                <p className="font-semibold text-[#142F2C] mb-1">{t.colStock}</p>
                <p>{t.helpStockTip}</p>
              </div>
              {faqs.slice(0, 3).map((faq) => (
                <div key={faq.id} className="border-b border-[#E8EEEB] pb-2.5">
                  <p className="font-semibold text-[#142F2C]">
                    {faq.question}
                  </p>
                  <p className="text-xs mt-1">
                    {faq.answer}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap justify-between gap-2 pt-2">
              {hasValidPhone(store.phone) && (
                <a
                  href={formatTelHref(store.phone)}
                  className="inline-flex items-center gap-2 h-[44px] px-4 rounded-[10px] bg-[#007555] text-white text-sm font-semibold"
                >
                  <Phone className="w-4 h-4" />
                  <span>{t.callNow}</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setHelpModalOpen(false)}
                className="h-[44px] px-5 rounded-[10px] border border-[#DFE7E4] text-sm font-semibold text-[#142F2C]"
              >
                {t.closeButton}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Favourite Toast */}
      {toast && (
        <div
          role="status"
          className="no-print fixed bottom-20 md:bottom-6 right-4 z-50 px-4 py-2.5 rounded-xl bg-[#103E34] text-white text-xs font-semibold shadow-lg"
        >
          {toast}
        </div>
      )}

      {/* QR Preview Modal */}
      {qrModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-modal-title"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setQrModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl border border-[#DCE6E1] p-6 space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {store.logoUrl ? (
                  <Image
                    src={store.logoUrl}
                    alt={store.storeName}
                    width={32}
                    height={32}
                    unoptimized
                    className="w-8 h-8 rounded-lg object-cover"
                  />
                ) : (
                  <DefaultMedicalLogo />
                )}
                <h2 id="qr-modal-title" className="font-bold text-base text-[#123932]">
                  {displayStoreName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                aria-label={t.closeButton}
                className="p-2 rounded-lg hover:bg-[#F3F8F5]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <Image
              src="/api/v1/public/qr?format=png"
              alt="Store QR Code"
              width={224}
              height={224}
              unoptimized
              className="w-56 h-56 mx-auto border border-[#DCE6E1] rounded-xl p-2 bg-white"
            />

            <p className="text-xs text-[#526A63]">{t.qrModalInstruction}</p>
            <p className="text-xs font-mono text-[#103E34] bg-[#F3F8F5] py-1.5 px-3 rounded-lg break-all">
              {publicUrlDisplay}/#stock
            </p>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <a
                href="/api/v1/public/qr?format=png"
                download="store-qr-1500px.png"
                className="inline-flex items-center justify-center gap-1.5 h-[42px] rounded-[10px] border border-[#DCE6E1] text-xs font-semibold text-[#103E34] hover:bg-[#F3F8F5]"
              >
                <Download className="w-4 h-4" />
                {t.downloadPng}
              </a>
              <button
                type="button"
                onClick={handlePrintQrPoster}
                className="inline-flex items-center justify-center gap-1.5 h-[42px] rounded-[10px] bg-[#007555] text-white text-xs font-semibold"
              >
                <Printer className="w-4 h-4" />
                {t.printQrButton}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden A4 Printable Counter QR Poster (printed cleanly via body.printing-qr-poster) */}
      <div id="qr-a4-poster" className="hidden print:flex items-center justify-center w-full">
        <QrPosterTemplate
          size="a4"
          lang="bilingual"
          data={{
            storeName: store.storeName,
            storeNameHi: store.storeNameHi,
            logoUrl: store.logoUrl || undefined,
            address: store.licensedAddress,
            addressHi: store.licensedAddressHi,
            phone: store.phone,
            whatsappNumber: store.whatsappNumber,
            openingHours: store.openingHours,
            openingHoursHi: store.openingHoursHi,
            websiteDisplay: publicUrlDisplay.replace(/^https?:\/\//i, ''),
            qrImageSrc: '/api/v1/public/qr?format=svg',
          }}
        />
      </div>

      {/* Mobile Fixed Bottom Action Bar */}
      <MobileBottomBar store={store} lang={lang} />
    </div>
  );
}
