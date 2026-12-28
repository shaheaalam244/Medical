'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  MapPin,
  Phone,
  Mail,
  Clock,
  Navigation,
  ArrowUpRight,
  ArrowUp,
} from 'lucide-react';
import { COPY, Lang } from '@/lib/i18n';
import { PublicStoreInfo } from '@/types/api';
import {
  DefaultMedicalLogo,
  formatTelHref,
  hasValidPhone,
  resolveGoogleMapsUrl,
} from './PublicNavbar';

interface PublicFooterProps {
  store: PublicStoreInfo;
  lang: Lang;
  showFaq?: boolean;
}

export function PublicFooter({ store, lang, showFaq }: PublicFooterProps) {
  const pathname = usePathname();
  const router = useRouter();
  const t = COPY[lang];

  const displayStoreName =
    lang === 'hi' && store.storeNameHi ? store.storeNameHi : store.storeName;
  const displayAddress =
    lang === 'hi' && store.licensedAddressHi ? store.licensedAddressHi : store.licensedAddress;
  const displayHours =
    lang === 'hi' && store.openingHoursHi ? store.openingHoursHi : store.openingHours;
  const mapsHref = resolveGoogleMapsUrl(store);
  const phoneOk = hasValidPhone(store.phone);
  const currentYear = new Date().getFullYear();

  const handleHashNav = (e: React.MouseEvent, targetId: string, openDetails = false) => {
    e.preventDefault();
    if (pathname === '/') {
      if (openDetails) {
        window.dispatchEvent(new CustomEvent('open-store-details'));
      }
      setTimeout(() => {
        const el =
          document.getElementById(openDetails ? 'store-details-panel' : targetId) ||
          document.getElementById(targetId);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 50);
      return;
    }
    router.push(`/#${targetId}`);
  };

  return (
    <footer className="no-print bg-[#103E34] text-white py-7 md:py-10 mt-auto">
      <div className="max-w-[1280px] mx-auto px-4 md:px-6">
        {/* Three Balanced Columns */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1.1fr] gap-7 md:gap-8 lg:gap-10">
          {/* Column 1: Store Branding */}
          <div className="space-y-3">
            <Link
              href="/"
              onClick={(e) => {
                if (pathname === '/') {
                  e.preventDefault();
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              className="inline-flex items-center gap-3"
            >
              {store.logoUrl ? (
                <Image
                  src={store.logoUrl}
                  alt={displayStoreName}
                  width={42}
                  height={42}
                  unoptimized
                  className="w-[42px] h-[42px] object-contain rounded-[12px] bg-white p-0.5 shrink-0"
                />
              ) : (
                <div className="rounded-[12px] ring-1 ring-white/20 shrink-0">
                  <DefaultMedicalLogo size={42} />
                </div>
              )}
              <span className="text-[20px] md:text-[22px] font-bold text-white leading-tight">
                {displayStoreName}
              </span>
            </Link>

            <p className="text-[14px] text-[#C0D5CF] leading-relaxed max-w-sm">
              {t.footerDesc}
            </p>

            {displayAddress && (
              <div className="flex items-start gap-2 text-[14px] text-[#C0D5CF]">
                <MapPin className="w-[17px] h-[17px] text-[#A9E5D1] shrink-0 mt-0.5" />
                <span className="leading-snug">{displayAddress}</span>
              </div>
            )}
          </div>

          {/* Column 2: Quick Links (2-column compact grid) */}
          <div>
            <h2 className="text-[16px] md:text-[18px] font-bold text-white mb-3.5">
              {t.footerQuickLinks}
            </h2>
            <nav aria-label={t.footerQuickLinks}>
              <ul className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-[14px] md:text-[15px] text-[#C0D5CF]">
                <li>
                  <Link href="/" className="hover:text-white hover:underline underline-offset-4">
                    {t.navHome}
                  </Link>
                </li>
                <li>
                  <Link
                    href="/medicines"
                    className="hover:text-white hover:underline underline-offset-4"
                  >
                    {t.navMedicines}
                  </Link>
                </li>
                <li>
                  <Link
                    href="/price-list"
                    className="hover:text-white hover:underline underline-offset-4"
                  >
                    {t.navPriceList}
                  </Link>
                </li>
                <li>
                  <Link
                    href="/store-info"
                    className="hover:text-white hover:underline underline-offset-4"
                  >
                    {t.navStoreInfo}
                  </Link>
                </li>
                <li>
                  <Link
                    href="/saved"
                    className="hover:text-white hover:underline underline-offset-4"
                  >
                    {t.footerSavedMedicines}
                  </Link>
                </li>
                {showFaq && (
                  <li>
                    <Link
                      href="/#faq"
                      onClick={(e) => handleHashNav(e, 'faq')}
                      className="hover:text-white hover:underline underline-offset-4"
                    >
                      {t.footerFaqs}
                    </Link>
                  </li>
                )}
              </ul>
            </nav>
          </div>

          {/* Column 3: Contact Us */}
          <div>
            <h2 className="text-[16px] md:text-[18px] font-bold text-white mb-3.5">
              {t.footerContactUs}
            </h2>
            <ul className="space-y-2.5 text-[14px] md:text-[15px] text-[#C0D5CF]">
              {phoneOk && (
                <li className="flex items-center gap-2.5">
                  <Phone className="w-[18px] h-[18px] text-[#A9E5D1] shrink-0" />
                  <a
                    href={formatTelHref(store.phone)}
                    className="hover:text-white hover:underline underline-offset-4"
                  >
                    {store.phone}
                  </a>
                </li>
              )}

              {store.email && (
                <li className="flex items-center gap-2.5">
                  <Mail className="w-[18px] h-[18px] text-[#A9E5D1] shrink-0" />
                  <a
                    href={`mailto:${store.email}`}
                    className="hover:text-white hover:underline underline-offset-4 break-all"
                  >
                    {store.email}
                  </a>
                </li>
              )}

              {displayHours && (
                <li className="flex items-center gap-2.5">
                  <Clock className="w-[18px] h-[18px] text-[#A9E5D1] shrink-0" />
                  <span>{displayHours}</span>
                </li>
              )}

              {mapsHref && (
                <li className="flex items-center gap-2.5">
                  <Navigation className="w-[18px] h-[18px] text-[#A9E5D1] shrink-0" />
                  <a
                    href={mapsHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white hover:underline underline-offset-4"
                  >
                    {t.getDirections}
                  </a>
                </li>
              )}
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-7 pt-5 border-t border-white/15 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-[13.5px] text-[#C0D5CF]">
          <p className="order-2 lg:order-1">
            © {currentYear} {displayStoreName}. {t.footerRightsReserved}
          </p>

          <p className="order-3 lg:order-2">
            {t.footerDevelopedBy}{' '}
            <a
              href="https://kinetrexa.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-white font-medium hover:underline underline-offset-4"
            >
              Kinetrexa Software Private Limited
            </a>
          </p>

          <div className="order-1 lg:order-3 flex flex-wrap items-center gap-x-5 gap-y-2">
            {store.officialNoticeUrl && (
              <a
                href={store.officialNoticeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-white hover:underline underline-offset-4"
              >
                <span>{t.upNoticeLink}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#A9E5D1]" />
              </a>
            )}
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex items-center gap-1 text-[#A9E5D1] hover:text-white font-medium"
            >
              <span>{t.backToTop}</span>
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
