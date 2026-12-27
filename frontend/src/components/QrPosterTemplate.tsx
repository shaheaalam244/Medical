'use client';

import React from 'react';
import Image from 'next/image';
import { Camera, ScanLine, Tag, Phone, MessageCircle, Clock3, Globe } from 'lucide-react';

export type PosterSize = 'a4' | 'a5';
export type PosterLang = 'bilingual' | 'en' | 'hi';

interface QrPosterData {
  storeName: string;
  storeNameHi?: string;
  logoUrl?: string;
  address?: string;
  addressHi?: string;
  phone?: string;
  whatsappNumber?: string;
  openingHours?: string;
  openingHoursHi?: string;
  websiteDisplay?: string;
  qrImageSrc: string;
}

interface QrPosterTemplateProps {
  data: QrPosterData;
  size?: PosterSize;
  lang?: PosterLang;
  className?: string;
}

export function QrPosterTemplate({
  data,
  size = 'a4',
  lang = 'bilingual',
  className = '',
}: QrPosterTemplateProps) {
  const showEn = lang === 'en' || lang === 'bilingual';
  const showHi = lang === 'hi' || lang === 'bilingual';
  const isA5 = size === 'a5';

  const displayAddress =
    lang === 'hi' && data.addressHi ? data.addressHi : data.address || '';
  const displayHours =
    lang === 'hi' && data.openingHoursHi ? data.openingHoursHi : data.openingHours || '';

  const contactItems = [
    data.phone?.trim()
      ? { key: 'phone', label: 'Call', value: data.phone.trim(), Icon: Phone }
      : null,
    data.whatsappNumber?.trim()
      ? { key: 'wa', label: 'WhatsApp', value: data.whatsappNumber.trim(), Icon: MessageCircle }
      : null,
    displayHours.trim()
      ? { key: 'hours', label: 'Hours', value: displayHours.trim(), Icon: Clock3 }
      : null,
    data.websiteDisplay?.trim()
      ? { key: 'web', label: 'Website', value: data.websiteDisplay.trim(), Icon: Globe }
      : null,
  ].filter(Boolean) as Array<{
    key: string;
    label: string;
    value: string;
    Icon: React.ComponentType<{ className?: string }>;
  }>;

  return (
    <div
      className={`bg-white text-[#0B3B36] mx-auto select-none shadow-sm print:shadow-none ${
        isA5 ? 'max-w-[540px]' : 'max-w-[794px]'
      } w-full aspect-[210/297] p-3 sm:p-4 print:p-[6mm] print:max-w-none print:w-full print:h-full ${className}`}
      style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}
    >
      {/* Outer Double Border */}
      <div className="relative h-full w-full rounded-[20px] border-[3px] border-[#0B3B36] p-1.5 flex flex-col">
        <div className="relative h-full w-full rounded-[14px] border-[1.5px] border-[#007D69] p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 overflow-hidden bg-white">
          {/* Subtle Pharmacy Cross Corner Accents */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 left-2.5 w-3.5 h-3.5 opacity-30 text-[#007D69] font-black text-base leading-none"
          >
            +
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 right-2.5 w-3.5 h-3.5 opacity-30 text-[#007D69] font-black text-base leading-none text-right"
          >
            +
          </span>

          {/* 1. Store Header */}
          <header className="rounded-[14px] bg-[#F3FAF7] border border-[#CBE7DD] px-4 py-3 text-center flex flex-col items-center gap-1 shrink-0">
            {data.logoUrl ? (
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white border border-[#CBE7DD] p-1.5 flex items-center justify-center overflow-hidden shadow-2xs">
                <Image
                  src={data.logoUrl}
                  alt={data.storeName}
                  width={64}
                  height={64}
                  unoptimized
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-[#0B3B36] text-white flex items-center justify-center font-black text-2xl">
                +
              </div>
            )}

            <h2
              className={`font-extrabold tracking-tight text-[#0B3B36] leading-tight ${
                isA5 ? 'text-lg sm:text-xl' : 'text-xl sm:text-[26px]'
              }`}
            >
              {data.storeName}
            </h2>

            {showHi && data.storeNameHi && (
              <p className="text-sm sm:text-base font-bold text-[#007D69] leading-snug">
                {data.storeNameHi}
              </p>
            )}

            {displayAddress && (
              <p className="text-[11px] sm:text-xs text-[#3B5550] max-w-[92%] leading-snug line-clamp-2">
                {displayAddress}
              </p>
            )}
          </header>

          {/* 2. Main Bilingual Heading + SCAN ME */}
          <div className="text-center space-y-1.5 shrink-0">
            {showEn && (
              <h1
                className={`font-extrabold text-[#0B3B36] tracking-tight leading-tight ${
                  isA5 ? 'text-base sm:text-lg' : 'text-lg sm:text-[22px]'
                }`}
              >
                Scan to Check Medicine Prices &amp; Availability
              </h1>
            )}
            {showHi && (
              <p
                className={`font-bold text-[#007D69] leading-snug ${
                  isA5 ? 'text-xs sm:text-sm' : 'text-sm sm:text-[17px]'
                }`}
              >
                दवाइयों की कीमत और उपलब्धता जानने के लिए स्कैन करें
              </p>
            )}
            <div className="pt-1">
              <span className="inline-flex items-center justify-center px-5 py-1 rounded-full bg-[#007D69] text-white text-[11px] sm:text-xs font-extrabold tracking-[0.16em] uppercase">
                {lang === 'hi' ? 'स्कैन करें • SCAN ME' : 'SCAN ME'}
              </span>
            </div>
          </div>

          {/* 3. Centered Large QR Code with Green Frame & 4-Module Quiet Zone */}
          <div className="flex-1 flex items-center justify-center min-h-0 py-1">
            <div
              className={`rounded-[20px] border-[4px] border-[#007D69] bg-white p-2.5 sm:p-3.5 shadow-xs ${
                isA5 ? 'w-[56%] max-w-[230px]' : 'w-[54%] max-w-[330px]'
              } aspect-square flex items-center justify-center`}
            >
              <Image
                src={data.qrImageSrc}
                alt={`QR Code for ${data.storeName}`}
                width={400}
                height={400}
                unoptimized
                priority
                className="w-full h-full object-contain"
              />
            </div>
          </div>

          {/* 4. Three Customer Steps */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3 shrink-0">
            {[
              {
                num: '01',
                en: 'Open Camera',
                hi: 'कैमरा खोलें',
                Icon: Camera,
              },
              {
                num: '02',
                en: 'Scan QR Code',
                hi: 'QR स्कैन करें',
                Icon: ScanLine,
              },
              {
                num: '03',
                en: 'Check Medicine Prices',
                hi: 'कीमत व स्टॉक देखें',
                Icon: Tag,
              },
            ].map((step) => (
              <div
                key={step.num}
                className="rounded-[12px] bg-[#F3FAF7] border border-[#CBE7DD] px-2 py-2 sm:py-2.5 text-center flex flex-col items-center gap-1"
              >
                <div className="inline-flex items-center gap-1">
                  <span className="w-5 h-5 rounded-full bg-[#0B3B36] text-white text-[10px] font-extrabold inline-flex items-center justify-center">
                    {step.num}
                  </span>
                  <step.Icon className="w-3.5 h-3.5 text-[#007D69]" />
                </div>
                {showEn && (
                  <p className="text-[10.5px] sm:text-xs font-bold text-[#0B3B36] leading-tight">
                    {step.en}
                  </p>
                )}
                {showHi && (
                  <p className="text-[9.5px] sm:text-[11px] font-semibold text-[#007D69] leading-tight">
                    {step.hi}
                  </p>
                )}
              </div>
            ))}
          </div>

          {/* 5. Store Contact Section */}
          {contactItems.length > 0 && (
            <div
              className="rounded-[12px] border border-[#CBE7DD] bg-white px-3 py-2 grid gap-2 text-center shrink-0"
              style={{
                gridTemplateColumns: `repeat(${Math.min(contactItems.length, 4)}, minmax(0, 1fr))`,
              }}
            >
              {contactItems.map((item) => (
                <div key={item.key} className="min-w-0 flex flex-col items-center">
                  <span className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-[#007D69]">
                    <item.Icon className="w-3 h-3 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  <span className="text-[10.5px] sm:text-xs font-semibold text-[#0B3B36] truncate max-w-full">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* 6. Dark Teal Footer */}
          <footer className="rounded-[12px] bg-[#0B3B36] text-white px-4 py-2.5 text-center shrink-0">
            {showEn && (
              <p className="text-xs sm:text-sm font-bold leading-snug">
                Thank you for choosing our pharmacy
              </p>
            )}
            {showHi && (
              <p className="text-[11px] sm:text-xs font-semibold text-[#A9E5D1] leading-snug mt-0.5">
                आपके विश्वास के लिए धन्यवाद
              </p>
            )}
          </footer>
        </div>
      </div>
    </div>
  );
}
