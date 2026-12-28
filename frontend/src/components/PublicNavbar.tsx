'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  Phone,
  Menu,
  X,
  Home,
  Pill,
  FileText,
  ShieldCheck,
  Heart,
  MapPin,
  ChevronRight,
  Navigation,
} from 'lucide-react';
import { COPY, Lang, pickLocalized } from '@/lib/i18n';
import { PublicStoreInfo } from '@/types/api';

export function DefaultMedicalLogo({ size = 48 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0 drop-shadow-sm"
    >
      <rect width="48" height="48" rx="14" fill="#103B35" />
      <rect x="21" y="12" width="6" height="24" rx="2" fill="#FFFFFF" />
      <rect x="12" y="21" width="24" height="6" rx="2" fill="#FFFFFF" />
    </svg>
  );
}

export function formatTelHref(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+')) return `tel:${digits}`;
  if (digits.length === 10) return `tel:+91${digits}`;
  return `tel:${digits}`;
}

export function hasValidPhone(phone?: string | null): boolean {
  if (!phone) return false;
  return phone.replace(/\D/g, '').length >= 7;
}

export function resolveGoogleMapsUrl(store: PublicStoreInfo): string | null {
  if (store.latitude && store.longitude) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${store.latitude},${store.longitude}`)}`;
  }
  if (store.mapUrl) return store.mapUrl;
  if (store.licensedAddress) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(store.licensedAddress)}`;
  }
  return null;
}

interface PublicNavbarProps {
  store: PublicStoreInfo;
  lang: Lang;
  onToggleLang: (next: Lang) => void;
}

export function PublicNavbar({ store, lang, onToggleLang }: PublicNavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const t = COPY[lang];
  const displayStoreName = pickLocalized(lang, store.storeName, store.storeNameHi, store.storeNameMr);
  const displayLocality =
    pickLocalized(lang, store.locality, store.localityHi, store.localityMr) ||
    pickLocalized(lang, store.licensedAddress, store.licensedAddressHi, store.licensedAddressMr);

  const showLang = store.showLanguageSwitch !== false;
  const phoneOk = store.showCallButton !== false && hasValidPhone(store.phone);
  const telHref = phoneOk ? formatTelHref(store.phone) : '';
  const mapsUrl = resolveGoogleMapsUrl(store);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [mobileOpen]);

  const handleLogoClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setMobileOpen(false);
    if (pathname === '/') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      router.push('/');
    }
  };

  const isHomeActive = pathname === '/';
  const isMedicinesActive = pathname.startsWith('/medicines');
  const isPriceListActive = pathname.startsWith('/price-list');
  const isStoreInfoActive = pathname.startsWith('/store-info');
  const isSavedActive = pathname.startsWith('/saved');

  return (
    <>
      <header
        className={`no-print sticky top-0 z-40 bg-white border-b border-[#E5EBE9] transition-shadow ${
          scrolled ? 'shadow-sm' : ''
        }`}
      >
        <div className="max-w-[1280px] mx-auto px-4 md:px-6 h-[68px] lg:h-[82px] flex items-center justify-between gap-3">
          {/* LEFT: Logo + Store Name + Locality */}
          <div className="flex items-center gap-3 min-w-0 flex-1 lg:flex-initial max-w-[65%] lg:max-w-[340px]">
            <Link
              href="/"
              onClick={handleLogoClick}
              aria-label={displayStoreName}
              className="shrink-0 focus-visible:outline-none"
            >
              {store.logoUrl ? (
                <Image
                  src={store.logoUrl}
                  alt={store.storeName}
                  width={48}
                  height={48}
                  unoptimized
                  className="w-[42px] h-[42px] lg:w-[48px] lg:h-[48px] object-contain rounded-[14px] shadow-sm bg-[#103B35]"
                />
              ) : (
                <DefaultMedicalLogo size={46} />
              )}
            </Link>
            <div className="min-w-0">
              <Link
                href="/"
                onClick={handleLogoClick}
                className={`block min-h-[24px] py-0.5 text-[16px] sm:text-[18px] lg:text-[20px] font-extrabold text-[#103B35] leading-tight truncate ${
                  lang === 'en' ? 'uppercase tracking-tight' : ''
                }`}
              >
                {displayStoreName}
              </Link>
              {displayLocality && (
                mapsUrl ? (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 min-h-[24px] py-0.5 inline-flex items-center gap-1 text-[12px] lg:text-[13px] font-medium text-[#596967] hover:text-[#007D69] max-w-full transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[#007D69] shrink-0" />
                    <span className="truncate">{displayLocality}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#596967] shrink-0" />
                  </a>
                ) : (
                  <span className="mt-0.5 inline-flex items-center gap-1 text-[12px] lg:text-[13px] font-medium text-[#596967] max-w-full">
                    <MapPin className="w-3.5 h-3.5 text-[#007D69] shrink-0" />
                    <span className="truncate">{displayLocality}</span>
                  </span>
                )
              )}
            </div>
          </div>

          {/* CENTRE: Desktop 5 Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-[26px] xl:gap-[32px] h-full"
          >
            <Link
              href="/"
              onClick={handleLogoClick}
              className={`relative h-full inline-flex items-center text-[15px] font-semibold transition-colors whitespace-nowrap ${
                isHomeActive ? 'text-[#007D69]' : 'text-[#52615F] hover:text-[#007D69]'
              }`}
            >
              {t.navHome}
              {isHomeActive && (
                <span aria-hidden="true" className="absolute bottom-0 inset-x-0 h-[3px] bg-[#007D69] rounded-t-full" />
              )}
            </Link>

            <Link
              href="/medicines"
              className={`relative h-full inline-flex items-center text-[15px] font-semibold transition-colors whitespace-nowrap ${
                isMedicinesActive ? 'text-[#007D69]' : 'text-[#52615F] hover:text-[#007D69]'
              }`}
            >
              {t.navMedicines}
              {isMedicinesActive && (
                <span aria-hidden="true" className="absolute bottom-0 inset-x-0 h-[3px] bg-[#007D69] rounded-t-full" />
              )}
            </Link>

            <Link
              href="/price-list"
              className={`relative h-full inline-flex items-center text-[15px] font-semibold transition-colors whitespace-nowrap ${
                isPriceListActive ? 'text-[#007D69]' : 'text-[#52615F] hover:text-[#007D69]'
              }`}
            >
              {t.navPriceList}
              {isPriceListActive && (
                <span aria-hidden="true" className="absolute bottom-0 inset-x-0 h-[3px] bg-[#007D69] rounded-t-full" />
              )}
            </Link>

            <Link
              href="/store-info"
              className={`relative h-full inline-flex items-center text-[15px] font-semibold transition-colors whitespace-nowrap ${
                isStoreInfoActive ? 'text-[#007D69]' : 'text-[#52615F] hover:text-[#007D69]'
              }`}
            >
              {t.navStoreInfo}
              {isStoreInfoActive && (
                <span aria-hidden="true" className="absolute bottom-0 inset-x-0 h-[3px] bg-[#007D69] rounded-t-full" />
              )}
            </Link>

            <Link
              href="/saved"
              className={`relative h-full inline-flex items-center gap-1.5 text-[15px] font-semibold transition-colors whitespace-nowrap ${
                isSavedActive ? 'text-[#007D69]' : 'text-[#52615F] hover:text-[#007D69]'
              }`}
            >
              <Heart className={`w-4 h-4 shrink-0 ${isSavedActive ? 'fill-[#007D69] text-[#007D69]' : ''}`} />
              <span>{t.navSaved}</span>
              {isSavedActive && (
                <span aria-hidden="true" className="absolute bottom-0 inset-x-0 h-[3px] bg-[#007D69] rounded-t-full" />
              )}
            </Link>
          </nav>

          {/* RIGHT: Compact Language Switcher + Call Store */}
          <div className="hidden lg:flex items-center gap-2.5 shrink-0">
            {showLang && (
              <PublicLanguageSelect store={store} lang={lang} onToggleLang={onToggleLang} />
            )}

            {phoneOk && (
              <a
                href={telHref}
                className="inline-flex items-center gap-2 h-[44px] px-4 rounded-[11px] bg-[#007D69] hover:bg-[#006653] text-white text-[14px] font-semibold transition-colors whitespace-nowrap"
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span>{t.callStore}</span>
              </a>
            )}
          </div>

          {/* MOBILE RIGHT: Language Switcher + Hamburger */}
          <div className="flex lg:hidden items-center gap-2 shrink-0">
            {showLang && (
              <PublicLanguageSelect store={store} lang={lang} onToggleLang={onToggleLang} />
            )}
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileOpen}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-[10px] border border-[#DCE6E1] bg-white text-[#103B35]"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer Menu */}
      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden flex justify-end bg-black/40"
          onClick={() => setMobileOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            className="w-72 max-w-[85vw] bg-white h-full p-5 flex flex-col justify-between shadow-xl border-l border-[#E5EBE9]"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[#E5EBE9]">
                <span className="font-bold text-[#103B35] truncate">{displayStoreName}</span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close menu"
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-[#103B35]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="mt-4 space-y-1">
                <Link
                  href="/"
                  onClick={handleLogoClick}
                  className={`flex items-center gap-3 min-h-[44px] px-3 rounded-[10px] text-[15px] font-medium ${
                    isHomeActive ? 'bg-[#E7F5EE] text-[#007D69] font-semibold' : 'text-[#103B35] hover:bg-[#F1F8F6]'
                  }`}
                >
                  <Home className="w-4 h-4 shrink-0" />
                  <span>{t.navHome}</span>
                </Link>

                <Link
                  href="/medicines"
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 min-h-[44px] px-3 rounded-[10px] text-[15px] font-medium ${
                    isMedicinesActive ? 'bg-[#E7F5EE] text-[#007D69] font-semibold' : 'text-[#103B35] hover:bg-[#F1F8F6]'
                  }`}
                >
                  <Pill className="w-4 h-4 shrink-0" />
                  <span>{t.navMedicines}</span>
                </Link>

                <Link
                  href="/price-list"
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 min-h-[44px] px-3 rounded-[10px] text-[15px] font-medium ${
                    isPriceListActive ? 'bg-[#E7F5EE] text-[#007D69] font-semibold' : 'text-[#103B35] hover:bg-[#F1F8F6]'
                  }`}
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>{t.navPriceList}</span>
                </Link>

                <Link
                  href="/store-info"
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 min-h-[44px] px-3 rounded-[10px] text-[15px] font-medium ${
                    isStoreInfoActive ? 'bg-[#E7F5EE] text-[#007D69] font-semibold' : 'text-[#103B35] hover:bg-[#F1F8F6]'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{t.navStoreInfo}</span>
                </Link>

                <Link
                  href="/saved"
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 min-h-[44px] px-3 rounded-[10px] text-[15px] font-medium ${
                    isSavedActive ? 'bg-[#E7F5EE] text-[#007D69] font-semibold' : 'text-[#103B35] hover:bg-[#F1F8F6]'
                  }`}
                >
                  <Heart className="w-4 h-4 shrink-0" />
                  <span>{t.navSaved}</span>
                </Link>
              </nav>
            </div>

            <div className="space-y-2.5 pt-4 border-t border-[#E5EBE9]">
              {phoneOk && (
                <a
                  href={telHref}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-[10px] bg-[#007D69] text-white text-sm font-semibold"
                >
                  <Phone className="w-4 h-4" />
                  <span>{t.callNow}</span>
                </a>
              )}
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-[10px] border border-[#007D69] text-[#007D69] text-sm font-semibold"
                >
                  <Navigation className="w-4 h-4" />
                  <span>{t.getDirections}</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function MobileBottomBar({
  store,
  lang,
}: {
  store: PublicStoreInfo;
  lang: Lang;
}) {
  const t = COPY[lang];
  const phoneOk = store.showCallButton !== false && hasValidPhone(store.phone);
  const hasMap = Boolean(store.mapUrl);

  if (!phoneOk && !hasMap) return null;

  return (
    <div className="no-print md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E5EEEA] px-4 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]">
      <div
        className={`grid gap-2.5 ${phoneOk && hasMap ? 'grid-cols-2' : 'grid-cols-1'}`}
      >
        {phoneOk && (
          <a
            href={formatTelHref(store.phone)}
            className="inline-flex items-center justify-center gap-2 h-[44px] rounded-[10px] bg-[#007555] text-white text-sm font-semibold"
          >
            <Phone className="w-4 h-4 text-white shrink-0" />
            <span>{t.callNow}</span>
          </a>
        )}
        {hasMap && (
          <a
            href={store.mapUrl!}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 h-[44px] rounded-[10px] border border-[#007555] bg-white text-[#007555] text-sm font-semibold"
          >
            <MapPin className="w-4 h-4 shrink-0" />
            <span>{t.getDirections}</span>
          </a>
        )}
      </div>
    </div>
  );
}

export function publicLanguages(store?: PublicStoreInfo | null): Lang[] {
  const list: Lang[] = ['en'];
  if (!store || store.showLanguageSwitch === false) return list;
  if (store.enableHindi !== false) list.push('hi');
  if (store.enableMarathi === true) list.push('mr');
  return list;
}

const labels: Record<Lang, string> = { en: 'English', hi: 'हिन्दी', mr: 'मराठी' };

export function languageButtons(store: PublicStoreInfo, lang: Lang) {
  const enabled = publicLanguages(store);
  const active = enabled.includes(lang) ? lang : 'en';
  return enabled.filter(code => code !== active);
}

export function PublicLanguageSelect({ store, lang, onToggleLang }: PublicNavbarProps) {
  const options = languageButtons(store, lang);
  if (options.length === 0) return null;

  return (
    <div role="group" aria-label="Language / भाषा" className="inline-flex items-center gap-1 sm:gap-2">
      {options.map(code => (
        <button
          key={code}
          type="button"
          lang={code}
          onClick={() => onToggleLang(code)}
          className="min-h-10 min-w-10 whitespace-nowrap rounded-[10px] border border-[#CDE3DC] bg-white px-2 text-xs font-semibold text-[#076955] transition-colors hover:border-[#007D69] hover:bg-[#ECFAF5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007D69] sm:px-3 sm:text-sm"
        >
          {labels[code]}
        </button>
      ))}
    </div>
  );
}
