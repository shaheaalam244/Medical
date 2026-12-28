'use client';

import React, { useEffect, useState } from 'react';
import { pickLocalized } from '@/lib/i18n';
import Link from 'next/link';
import Image from 'next/image';
import {
  ChevronRight,
  MapPin,
  Clock3,
  Clock,
  CalendarDays,
  Phone,
  Navigation,
  Store,
  UserRoundCheck,
  Mail,
  MessageCircle,
  Landmark,
  QrCode,
  Download,
  Printer,
  ClipboardCheck,
  CheckCircle2,
  ArrowUpRight,
  X,
} from 'lucide-react';
import { computeIstOpenStatus, getCurrentIstWeekday } from '@/lib/hours';
import { PublicStorePayload } from '@/types/api';
import { formatTelHref, hasValidPhone, resolveGoogleMapsUrl } from './PublicNavbar';
import { PublicShell } from './PublicShell';

const WEEKDAYS = [
  { key: 'monday', en: 'Monday', hi: 'सोमवार' },
  { key: 'tuesday', en: 'Tuesday', hi: 'मंगलवार' },
  { key: 'wednesday', en: 'Wednesday', hi: 'बुधवार' },
  { key: 'thursday', en: 'Thursday', hi: 'गुरुवार' },
  { key: 'friday', en: 'Friday', hi: 'शुक्रवार' },
  { key: 'saturday', en: 'Saturday', hi: 'शनिवार' },
  { key: 'sunday', en: 'Sunday', hi: 'रविवार' },
] as const;

function splitDutySchedule(
  raw: string | undefined,
  lang: 'en' | 'hi' | 'mr'
): { days: string; time: string } {
  if (!raw || !raw.trim()) return { days: '', time: '' };
  const normalized = raw.trim();
  const timeMatch = normalized.match(
    /(\d{1,2}(?::\d{2})?\s*(?:AM|PM)\s*[–-]\s*\d{1,2}(?::\d{2})?\s*(?:AM|PM))/i
  );
  const time = timeMatch ? timeMatch[1].replace(/\s*-\s*/g, ' – ').trim() : '';
  let days = timeMatch
    ? normalized
        .replace(timeMatch[0], '')
        .replace(/^[\s,·|–-]+|[\s,·|–-]+$/g, '')
        .trim()
    : '';
  if (!days && !time) {
    return { days: '', time: normalized };
  }
  if (lang === 'hi' && days) {
    days = days
      .replace(/\bDaily\b/gi, 'प्रतिदिन')
      .replace(/\bMonday\b/gi, 'सोमवार')
      .replace(/\bTuesday\b/gi, 'मंगलवार')
      .replace(/\bWednesday\b/gi, 'बुधवार')
      .replace(/\bThursday\b/gi, 'गुरुवार')
      .replace(/\bFriday\b/gi, 'शुक्रवार')
      .replace(/\bSaturday\b/gi, 'शनिवार')
      .replace(/\bSunday\b/gi, 'रविवार')
      .replace(/\bMon\b/gi, 'सोम')
      .replace(/\bTue\b/gi, 'मंगल')
      .replace(/\bWed\b/gi, 'बुध')
      .replace(/\bThu\b/gi, 'गुरु')
      .replace(/\bFri\b/gi, 'शुक्र')
      .replace(/\bSat\b/gi, 'शनि')
      .replace(/\bSun\b/gi, 'रवि');
  }
  return { days, time };
}

export function StoreInfoPageClient({ initialStore }: { initialStore: PublicStorePayload }) {
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; name: string } | null>(null);

  useEffect(() => {
    if (!previewPhoto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewPhoto(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewPhoto]);
  return (
    <PublicShell initialStore={initialStore}>
      {({ lang, t }) => {
        const store = initialStore.store!;
        const licences = initialStore.licences || [];
        const pharmacists = initialStore.pharmacists || [];

        const displayStoreName = pickLocalized(lang, store.storeName, store.storeNameHi, store.storeNameMr);
        const displayAddress = pickLocalized(
          lang,
          store.licensedAddress,
          store.licensedAddressHi,
          store.licensedAddressMr
        );
        const displayHours = pickLocalized(lang, store.openingHours, store.openingHoursHi, store.openingHoursMr);
        const displayLandmark = pickLocalized(lang, store.landmark, store.landmarkHi, store.landmarkMr);

        const mapsHref = resolveGoogleMapsUrl(store);
        const phoneOk = hasValidPhone(store.phone);
        const telHref = phoneOk ? formatTelHref(store.phone) : '';
        const whatsappDigits = (store.whatsappNumber || '').replace(/[^\d]/g, '');
        const whatsappHref = whatsappDigits.length >= 10 ? `https://wa.me/${whatsappDigits}` : '';

        const openStatus = computeIstOpenStatus(
          store.openTime24,
          store.closeTime24,
          store.weeklyHolidays,
          store.specialClosures
        );
        const todayKey = getCurrentIstWeekday();
        const holidays = (store.weeklyHolidays || '')
          .split(',')
          .map((d) => d.trim().toLowerCase())
          .filter(Boolean);

        const bannerImgSrc =
          store.storePhotoUrl || store.visitPhotoUrl || '/images/pharmacy/visit-pharmacy.webp';

        const mapEmbedQuery =
          store.latitude && store.longitude
            ? `${store.latitude},${store.longitude}`
            : store.licensedAddress;
        const mapEmbedSrc = mapEmbedQuery
          ? `https://maps.google.com/maps?q=${encodeURIComponent(mapEmbedQuery)}&t=&z=15&ie=UTF8&iwloc=&output=embed`
          : '';

        const scheduleMap = store.weeklySchedule as Record<string, string> | undefined;

        return (
          <main className="max-w-[1280px] w-full mx-auto px-4 md:px-6 py-7 md:py-9 space-y-7 md:space-y-8 bg-white">
            {/* 1. Breadcrumb */}
            <nav
              aria-label="Breadcrumb"
              className="no-print flex items-center gap-1.5 text-xs text-[#657572]"
            >
              <Link href="/" className="hover:text-[#007D69] hover:underline">
                {t.navHome}
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-[#142F2D] font-semibold">{t.storeInfoBreadcrumb}</span>
            </nav>

            {/* 2. Store Overview Banner */}
            <section className="no-print rounded-[22px] overflow-hidden bg-[#E5F6F1] grid grid-cols-1 md:grid-cols-[55fr_45fr] md:min-h-[320px]">
              <div className="p-6 sm:p-8 lg:px-10 lg:py-9 flex flex-col justify-center">
                <p
                  className={`text-[12px] md:text-[13px] font-bold text-[#007D69] mb-2.5 ${
                    lang === 'en' ? 'uppercase tracking-[2px]' : ''
                  }`}
                >
                  {t.yourLocalPharmacy}
                </p>
                <h1 className="text-[26px] sm:text-[32px] lg:text-[36px] font-extrabold text-[#142F2D] leading-[1.18] tracking-[-0.5px]">
                  {displayStoreName}
                </h1>

                <div className="mt-3.5 space-y-2 text-[14.5px] md:text-[15px] text-[#263E3A]">
                  <p className="flex items-start gap-2">
                    <MapPin className="w-[18px] h-[18px] text-[#007D69] shrink-0 mt-0.5" />
                    <span>{displayAddress}</span>
                  </p>
                  {displayHours && (
                    <p className="flex flex-wrap items-center gap-2 text-[#526A63]">
                      <span className="inline-flex items-center gap-2">
                        <Clock3 className="w-[18px] h-[18px] text-[#007D69] shrink-0" />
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
                    </p>
                  )}
                  {phoneOk && (
                    <p className="flex items-center gap-2">
                      <Phone className="w-[17px] h-[17px] text-[#007D69] shrink-0" />
                      <a href={telHref} className="font-semibold text-[#142F2D] hover:underline">
                        {store.phone}
                      </a>
                    </p>
                  )}
                </div>

                {(phoneOk || mapsHref) && (
                  <div className="mt-6 flex flex-wrap gap-3">
                    {phoneOk && store.showCallButton !== false && (
                      <a
                        href={telHref}
                        className="inline-flex items-center justify-center gap-2 h-[44px] px-5 rounded-[10px] bg-[#007D69] hover:bg-[#006653] text-white text-sm font-semibold transition-colors"
                      >
                        <Phone className="w-4 h-4 shrink-0" />
                        <span>{t.callStore}</span>
                      </a>
                    )}
                    {mapsHref && (
                      <a
                        href={mapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 h-[44px] px-5 rounded-[10px] bg-white border border-[#DCE6E1] hover:bg-[#F5FAF8] text-[#007D69] text-sm font-semibold transition-colors"
                      >
                        <Navigation className="w-4 h-4 shrink-0" />
                        <span>{t.getDirections}</span>
                      </a>
                    )}
                  </div>
                )}
              </div>

              <div className="h-[220px] sm:h-[260px] md:h-full w-full">
                <Image
                  src={bannerImgSrc}
                  alt={displayStoreName}
                  width={640}
                  height={360}
                  unoptimized
                  className="w-full h-full object-cover object-center"
                />
              </div>
            </section>

            {/* 3. Pharmacy Registration Details & Registered Pharmacists */}
            <section className="no-print grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
              {/* Left: Pharmacy Details */}
              <div className="bg-white border border-[#E2EAE6] rounded-[16px] p-5 md:p-6">
                <h2 className="inline-flex items-center gap-2.5 text-[22px] font-bold text-[#142F2D] mb-4">
                  <Store className="w-[22px] h-[22px] text-[#007D69] shrink-0" />
                  <span>{t.pharmacyDetailsTitle}</span>
                </h2>

                <dl className="divide-y divide-[#E8EEEB] text-[14.5px] md:text-[15px]">
                  <div className="py-3 grid grid-cols-1 sm:grid-cols-[32%_1fr] gap-1 sm:gap-3">
                    <dt className="text-[14px] text-[#657572]">{t.labelPharmacy}</dt>
                    <dd className="font-semibold text-[#142F2D]">{displayStoreName}</dd>
                  </div>

                  {licences.length > 0 && (
                    <div className="py-3 grid grid-cols-1 sm:grid-cols-[32%_1fr] gap-1 sm:gap-3">
                      <dt className="text-[14px] text-[#657572]">{t.labelLicences}</dt>
                      <dd className="space-y-3">
                        {licences.map((l) => {
                          const fromStr = l.validFrom
                            ? new Date(l.validFrom).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })
                            : null;
                          const untilStr = l.validUntil
                            ? new Date(l.validUntil).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })
                            : null;
                          return (
                            <div key={l.id} className="space-y-0.5">
                              <span className="block font-medium text-[#142F2D]">
                                {l.licenceNumber}
                              </span>
                              <span className="block text-[13px] text-[#657572]">
                                {l.licenceType}
                              </span>
                              {l.issuingAuthority && (
                                <span className="block text-[12px] text-[#657572]">
                                  {l.issuingAuthority}
                                </span>
                              )}
                              {(fromStr || untilStr || l.issuedTo) && (
                                <span className="block text-[12px] text-[#657572]">
                                  {[
                                    l.issuedTo ? `Holder: ${l.issuedTo}` : null,
                                    fromStr ? `Issued: ${fromStr}` : null,
                                    untilStr ? `Valid until: ${untilStr}` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </dd>
                    </div>
                  )}

                  <div className="py-3 grid grid-cols-1 sm:grid-cols-[32%_1fr] gap-1 sm:gap-3">
                    <dt className="text-[14px] text-[#657572]">{t.labelHolder}</dt>
                    <dd className="text-[#142F2D]">{store.licenceHolderName}</dd>
                  </div>

                  <div className="py-3 grid grid-cols-1 sm:grid-cols-[32%_1fr] gap-1 sm:gap-3">
                    <dt className="text-[14px] text-[#657572]">{t.labelPremises}</dt>
                    <dd className="text-[#142F2D] break-words leading-relaxed">{displayAddress}</dd>
                  </div>

                  {store.cityDistrict && (
                    <div className="py-3 grid grid-cols-1 sm:grid-cols-[32%_1fr] gap-1 sm:gap-3">
                      <dt className="text-[14px] text-[#657572]">{t.cityDistrictLabel}</dt>
                      <dd className="text-[#142F2D]">{store.cityDistrict}</dd>
                    </div>
                  )}

                  {store.statePin && (
                    <div className="py-3 grid grid-cols-1 sm:grid-cols-[32%_1fr] gap-1 sm:gap-3">
                      <dt className="text-[14px] text-[#657572]">{t.statePinLabel}</dt>
                      <dd className="text-[#142F2D]">{store.statePin}</dd>
                    </div>
                  )}

                  {phoneOk && (
                    <div className="py-3 grid grid-cols-1 sm:grid-cols-[32%_1fr] gap-1 sm:gap-3">
                      <dt className="text-[14px] text-[#657572]">{t.labelContact}</dt>
                      <dd>
                        <a href={telHref} className="font-medium text-[#007D69] hover:underline">
                          {store.phone}
                        </a>
                      </dd>
                    </div>
                  )}

                  {store.email && (
                    <div className="py-3 grid grid-cols-1 sm:grid-cols-[32%_1fr] gap-1 sm:gap-3">
                      <dt className="text-[14px] text-[#657572]">{t.labelEmail}</dt>
                      <dd className="text-[#142F2D] break-all">{store.email}</dd>
                    </div>
                  )}
                </dl>
              </div>

              {/* Right: Registered Pharmacists */}
              <div
                id="pharmacists"
                className="scroll-mt-[90px] bg-white border border-[#E0EAE6] rounded-[18px] p-5 md:p-6 pb-6"
              >
                <h2 className="inline-flex items-center gap-2.5 text-[22px] font-bold text-[#123B33] mb-5">
                  <UserRoundCheck className="w-[22px] h-[22px] text-[#007D69] shrink-0" />
                  <span>{t.storePharmacistTitle}</span>
                </h2>

                <div
                  className={
                    pharmacists.length === 1
                      ? 'grid grid-cols-1 max-w-[340px] mx-auto'
                      : 'grid grid-cols-1 sm:grid-cols-2 gap-5 items-stretch'
                  }
                >
                  {pharmacists.map((ph) => {
                    const displayName = pickLocalized(lang, ph.name, ph.nameHi, ph.nameMr);
                    const { days, time } = splitDutySchedule(ph.dutyHours, lang);
                    const initials = ph.name
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((part) => part[0]?.toUpperCase() || '')
                      .join('');

                    return (
                      <article
                        key={ph.id}
                        className="h-full rounded-[18px] border border-[#E0EAE6] bg-[#F5FAF8] hover:border-[#007D69]/40 transition-colors p-5 sm:p-6 flex flex-col items-center text-center"
                      >
                        {ph.photoUrl ? (
                          <button
                            type="button"
                            onClick={() => setPreviewPhoto({ url: ph.photoUrl!, name: displayName })}
                            aria-label={`View photo of ${displayName}`}
                            className="w-[144px] h-[180px] rounded-[14px] overflow-hidden border border-[#E0EAE6] bg-white shrink-0 cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-[#007D69]/30"
                          >
                            <Image
                              src={ph.photoUrl}
                              alt={displayName}
                              width={144}
                              height={180}
                              unoptimized
                              className="w-full h-full object-cover object-top"
                            />
                          </button>
                        ) : (
                          <div className="w-[144px] h-[180px] rounded-[14px] bg-[#E5F6F1] text-[#123B33] border border-[#E0EAE6] flex items-center justify-center text-[30px] font-semibold shrink-0">
                            {initials}
                          </div>
                        )}

                        <div className="w-full mt-4 flex-1 flex flex-col items-center">
                          <h3 className="text-[18px] sm:text-[19px] font-semibold text-[#123B33] leading-snug break-words">
                            {displayName}
                          </h3>
                          <p className="text-[15px] text-[#657572] mt-0.5">{ph.qualification}</p>

                          <p className="text-[13px] text-[#657572] mt-3">
                            {lang === 'hi' ? 'पंजीकरण संख्या' : 'Registration No.'}
                          </p>
                          <p className="text-[15px] font-medium text-[#007D69] break-words mt-0.5">
                            {ph.registrationNumber}
                          </p>

                          {(days || time) && (
                            <div className="w-full border-t border-[#E0EAE6] mt-4 pt-3.5 space-y-2 text-[14px] text-[#123B33]">
                              {days && (
                                <p className="inline-flex items-center justify-center gap-2 w-full">
                                  <CalendarDays className="w-4 h-4 text-[#007D69] shrink-0" />
                                  <span>{days}</span>
                                </p>
                              )}
                              {time && (
                                <p className="inline-flex items-center justify-center gap-2 w-full">
                                  <Clock className="w-4 h-4 text-[#007D69] shrink-0" />
                                  <span>{time}</span>
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            </section>

            {previewPhoto && (
              <div
                className="fixed inset-0 z-[1000] bg-black/80 flex items-center justify-center p-4"
                onClick={() => setPreviewPhoto(null)}
              >
                <div
                  className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between px-4 py-3 border-b border-[#E0EAE6]">
                    <h4 className="text-sm font-semibold text-[#123B33]">{previewPhoto.name}</h4>
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto(null)}
                      aria-label="Close photo preview"
                      className="h-8 w-8 rounded-lg border border-[#E0EAE6] flex items-center justify-center text-[#123B33] hover:bg-[#F5FAF8]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="bg-[#F5FAF8] p-4 flex items-center justify-center">
                    <Image
                      src={previewPhoto.url}
                      alt={previewPhoto.name}
                      width={600}
                      height={750}
                      unoptimized
                      className="max-h-[75vh] w-auto rounded-xl object-contain"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 4. Opening Hours & Contact Information */}
            <section className="no-print grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
              {/* Left: Weekly Opening Hours */}
              <div className="bg-white border border-[#E2EAE6] rounded-[16px] p-5 md:p-6">
                <h2 className="inline-flex items-center gap-2.5 text-[22px] font-bold text-[#142F2D] mb-4">
                  <Clock3 className="w-[22px] h-[22px] text-[#007D69] shrink-0" />
                  <span>{t.weeklyHoursTitle}</span>
                </h2>

                <div className="divide-y divide-[#E8EEEB] text-[14.5px]">
                  {WEEKDAYS.map((day) => {
                    const isToday = day.key === todayKey;
                    const isHoliday = holidays.includes(day.key);
                    const customHours = scheduleMap?.[day.key]?.trim();
                    const rowHours = isHoliday
                      ? t.closedNow
                      : customHours || displayHours || '9:00 AM – 9:00 PM';
                    return (
                      <div
                        key={day.key}
                        className={`py-2.5 px-3 rounded-lg flex items-center justify-between gap-3 ${
                          isToday ? 'bg-[#E5F6F1] font-semibold text-[#103B35]' : 'text-[#526A63]'
                        }`}
                      >
                        <span>{lang === 'hi' ? day.hi : day.en}</span>
                        <span className={isHoliday ? 'text-[#B63C3C] font-semibold' : ''}>
                          {rowHours}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Contact Information */}
              <div className="bg-white border border-[#E2EAE6] rounded-[16px] p-5 md:p-6 flex flex-col justify-between">
                <div>
                  <h2 className="inline-flex items-center gap-2.5 text-[22px] font-bold text-[#142F2D] mb-4">
                    <Phone className="w-[22px] h-[22px] text-[#007D69] shrink-0" />
                    <span>{t.contactInfoTitle}</span>
                  </h2>

                  <ul className="space-y-3.5 text-[14.5px] md:text-[15px] text-[#142F2D]">
                    {phoneOk && (
                      <li className="flex items-start gap-3">
                        <Phone className="w-[18px] h-[18px] text-[#007D69] shrink-0 mt-0.5" />
                        <div>
                          <span className="block text-xs text-[#657572]">{t.labelContact}</span>
                          <a href={telHref} className="font-semibold text-[#007D69] hover:underline">
                            {store.phone}
                          </a>
                        </div>
                      </li>
                    )}

                    {whatsappHref && (
                      <li className="flex items-start gap-3">
                        <MessageCircle className="w-[18px] h-[18px] text-[#007D69] shrink-0 mt-0.5" />
                        <div>
                          <span className="block text-xs text-[#657572]">{t.whatsappLabel}</span>
                          <a
                            href={whatsappHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-[#007D69] hover:underline"
                          >
                            {store.whatsappNumber}
                          </a>
                        </div>
                      </li>
                    )}

                    {store.email && (
                      <li className="flex items-start gap-3">
                        <Mail className="w-[18px] h-[18px] text-[#007D69] shrink-0 mt-0.5" />
                        <div>
                          <span className="block text-xs text-[#657572]">{t.labelEmail}</span>
                          <a
                            href={`mailto:${store.email}`}
                            className="font-medium text-[#142F2D] hover:underline break-all"
                          >
                            {store.email}
                          </a>
                        </div>
                      </li>
                    )}

                    <li className="flex items-start gap-3">
                      <MapPin className="w-[18px] h-[18px] text-[#007D69] shrink-0 mt-0.5" />
                      <div>
                        <span className="block text-xs text-[#657572]">{t.labelPremises}</span>
                        <span>{displayAddress}</span>
                      </div>
                    </li>

                    {displayLandmark && (
                      <li className="flex items-start gap-3">
                        <Landmark className="w-[18px] h-[18px] text-[#007D69] shrink-0 mt-0.5" />
                        <div>
                          <span className="block text-xs text-[#657572]">{t.landmarkLabel}</span>
                          <span>{displayLandmark}</span>
                        </div>
                      </li>
                    )}
                  </ul>
                </div>

                {mapsHref && (
                  <div className="pt-5">
                    <a
                      href={mapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 h-[44px] px-5 rounded-[10px] border border-[#E2EAE6] bg-white hover:bg-[#F5FAF8] text-[#007D69] text-sm font-semibold transition-colors"
                    >
                      <Navigation className="w-4 h-4 shrink-0" />
                      <span>{t.getDirections}</span>
                    </a>
                  </div>
                )}
              </div>
            </section>

            {/* 5. Google Maps (65%) & Store QR Code (35%) */}
            <section className="no-print grid grid-cols-1 lg:grid-cols-[65fr_35fr] gap-6 items-stretch">
              <div className="bg-white border border-[#E2EAE6] rounded-[16px] p-5 md:p-6 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <h2 className="text-[20px] md:text-[22px] font-bold text-[#142F2D]">
                    {t.findOurStoreTitle}
                  </h2>
                  {mapsHref && (
                    <a
                      href={mapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007D69] hover:underline"
                    >
                      <span>{t.openInMapsBtn}</span>
                      <ArrowUpRight className="w-4 h-4" />
                    </a>
                  )}
                </div>

                {mapEmbedSrc ? (
                  <iframe
                    title={`${displayStoreName} Google Map`}
                    src={mapEmbedSrc}
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                    className="w-full h-[300px] rounded-[14px] border border-[#E2EAE6]"
                  />
                ) : (
                  <div className="w-full h-[300px] rounded-[14px] bg-[#F5FAF8] border border-[#E2EAE6] flex items-center justify-center text-sm text-[#657572]">
                    {displayAddress}
                  </div>
                )}
              </div>

              <div className="bg-white border border-[#E2EAE6] rounded-[16px] p-5 md:p-6 flex flex-col items-center justify-between text-center">
                <div className="space-y-1.5">
                  <h2 className="inline-flex items-center gap-2 text-[20px] md:text-[22px] font-bold text-[#142F2D]">
                    <QrCode className="w-5 h-5 text-[#007D69]" />
                    <span>{t.storeQrTitle}</span>
                  </h2>
                  <p className="text-xs font-semibold text-[#007D69]">{displayStoreName}</p>
                  <p className="text-xs text-[#657572]">{t.qrSubtitle}</p>
                </div>

                <div className="my-4 p-3 rounded-xl bg-[#F5FAF8] border border-[#E2EAE6]">
                  <Image
                    src="/api/v1/public/qr?format=png"
                    alt={`${displayStoreName} QR code`}
                    width={164}
                    height={164}
                    unoptimized
                    className="w-[164px] h-[164px]"
                  />
                </div>

                <div className="w-full grid grid-cols-2 gap-2.5">
                  <a
                    href="/api/v1/public/qr?format=png"
                    download="store-qr.png"
                    className="inline-flex items-center justify-center gap-1.5 h-[42px] px-3 rounded-[10px] bg-[#007D69] hover:bg-[#006653] text-white text-xs sm:text-sm font-semibold transition-colors"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>{t.downloadQrBtn}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center justify-center gap-1.5 h-[42px] px-3 rounded-[10px] border border-[#E2EAE6] bg-white hover:bg-[#F5FAF8] text-[#142F2D] text-xs sm:text-sm font-semibold transition-colors"
                  >
                    <Printer className="w-4 h-4 text-[#007D69] shrink-0" />
                    <span>{t.printQrBtn}</span>
                  </button>
                </div>
              </div>
            </section>

            {/* 6. Important Information Strip */}
            <section className="no-print bg-[#E5F6F1] border border-[#D4EAE2] rounded-[16px] p-5 md:p-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-3">
                  <h2 className="inline-flex items-center gap-2 text-[17px] font-bold text-[#142F2D]">
                    <ClipboardCheck className="w-5 h-5 text-[#007D69] shrink-0" />
                    <span>{t.beforeVisitTitle}</span>
                  </h2>
                  <ul className="grid sm:grid-cols-3 gap-2.5 text-[13.5px] text-[#263E3A]">
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#007D69] shrink-0 mt-0.5" />
                      <span>{t.beforeVisitPoint1}</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#007D69] shrink-0 mt-0.5" />
                      <span>{t.beforeVisitPoint2}</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#007D69] shrink-0 mt-0.5" />
                      <span>{t.beforeVisitPoint3}</span>
                    </li>
                  </ul>
                </div>

                {store.officialNoticeUrl && (
                  <a
                    href={store.officialNoticeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007D69] hover:underline shrink-0"
                  >
                    <span>{t.upNoticeLink}</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </a>
                )}
              </div>
            </section>

            {/* Print-only QR Poster Sheet */}
            <div className="hidden print:flex flex-col items-center justify-center p-10 text-center space-y-4">
              <h1 className="text-2xl font-bold text-[#142F2D]">{displayStoreName}</h1>
              <p className="text-sm text-[#526A63]">{displayAddress}</p>
              <Image
                src="/api/v1/public/qr?format=png"
                alt="Store QR code"
                width={256}
                height={256}
                unoptimized
                className="w-64 h-64 border p-3 rounded-2xl"
              />
              <p className="text-base font-semibold text-[#007D69]">{t.qrTitle}</p>
              <p className="text-xs text-[#657572]">{t.qrSubtitle}</p>
            </div>
          </main>
        );
      }}
    </PublicShell>
  );
}
