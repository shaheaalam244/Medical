'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ShieldCheck,
  UserCheck,
  MapPin,
  Clock,
  Phone,
  Mail,
  Copy,
  Check,
  ChevronDown,
  Lock,
} from 'lucide-react';
import { PublicStorePayload } from '@/types/api';
import { pickLocalized } from '@/lib/i18n';
import { PublicShell } from './PublicShell';

export function LicencePageClient({ initialStore }: { initialStore: PublicStorePayload }) {
  return (
    <PublicShell initialStore={initialStore}>
      {({ lang, t }) => {
        const store = initialStore.store!;
        const licences = initialStore.licences || [];
        const displayAddress =
          pickLocalized(lang, store.licensedAddress, store.licensedAddressHi, store.licensedAddressMr);

        return (
          <main className="max-w-[1180px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
            <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm space-y-5">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-6 h-6 text-[#067766]" />
                <h1 className="text-xl sm:text-2xl font-bold text-[#063E40]">{t.licenceHeading}</h1>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-sm pb-5 border-b border-gray-100">
                <div>
                  <p className="text-xs text-gray-500 uppercase">{t.licenceHolder}</p>
                  <p className="font-semibold text-gray-900 mt-0.5">{store.licenceHolderName}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase">{t.licensedAddress}</p>
                  <p className="font-semibold text-gray-900 mt-0.5">{displayAddress}</p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                {licences.map((lic) => (
                  <div
                    key={lic.id}
                    className="p-4 rounded-xl border border-gray-200 bg-[#F6F9F8] text-sm space-y-1"
                  >
                    <p className="font-bold text-gray-900">{lic.licenceType}</p>
                    <p className="text-[#063E40] font-semibold">
                      {t.licenceNumber}: {lic.licenceNumber}
                    </p>
                    {lic.issuingAuthority && (
                      <p className="text-xs text-gray-600">
                        {t.issuingAuthority}: {lic.issuingAuthority}
                      </p>
                    )}
                    {lic.validFrom && (
                      <p className="text-xs text-gray-600">
                        {t.validFrom}: {new Date(lic.validFrom).toLocaleDateString('en-IN')}
                      </p>
                    )}
                    {lic.validUntil && (
                      <p className="text-xs text-gray-600">
                        {t.validUntil}: {new Date(lic.validUntil).toLocaleDateString('en-IN')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </main>
        );
      }}
    </PublicShell>
  );
}

export function PharmacistsPageClient({ initialStore }: { initialStore: PublicStorePayload }) {
  return (
    <PublicShell initialStore={initialStore}>
      {({ t }) => {
        const pharmacists = initialStore.pharmacists || [];
        return (
          <main className="max-w-[1180px] w-full mx-auto px-4 sm:px-6 py-6">
            <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm space-y-5">
              <div className="flex items-center gap-2.5">
                <UserCheck className="w-6 h-6 text-[#067766]" />
                <h1 className="text-xl sm:text-2xl font-bold text-[#063E40]">{t.pharmacistsHeading}</h1>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {pharmacists.map((ph) => (
                  <div
                    key={ph.id}
                    className="flex items-start gap-4 p-4 rounded-xl border border-gray-200 bg-[#F6F9F8]"
                  >
                    {ph.photoUrl ? (
                      <Image
                        src={ph.photoUrl}
                        alt={ph.name}
                        width={64}
                        height={64}
                        unoptimized
                        className="w-16 h-16 rounded-full object-cover border border-gray-300 shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-full bg-[#063E40] text-white flex items-center justify-center font-bold text-lg shrink-0">
                        {ph.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 space-y-1">
                      <p className="font-bold text-gray-900">{ph.name}</p>
                      <p className="text-xs text-gray-600">{ph.qualification}</p>
                      <p className="text-xs font-semibold text-[#063E40]">
                        {t.regNumber}: {ph.registrationNumber}
                      </p>
                      {ph.dutyHours && (
                        <p className="text-xs text-gray-600">
                          {t.dutyHours}: {ph.dutyHours}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </main>
        );
      }}
    </PublicShell>
  );
}

export function AboutPageClient({ initialStore }: { initialStore: PublicStorePayload }) {
  return (
    <PublicShell initialStore={initialStore}>
      {({ lang, t }) => {
        const store = initialStore.store!;
        const displayName = pickLocalized(lang, store.storeName, store.storeNameHi, store.storeNameMr);
        const displayAddress =
          pickLocalized(lang, store.licensedAddress, store.licensedAddressHi, store.licensedAddressMr);
        const displayHours =
          pickLocalized(lang, store.openingHours, store.openingHoursHi, store.openingHoursMr);

        return (
          <main className="max-w-[1180px] w-full mx-auto px-4 sm:px-6 py-6">
            <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm space-y-5">
              <h1 className="text-xl sm:text-2xl font-bold text-[#063E40]">{t.aboutHeading}</h1>
              {store.storePhotoUrl && (
                <Image
                  src={store.storePhotoUrl}
                  alt={displayName}
                  width={800}
                  height={288}
                  unoptimized
                  className="w-full max-h-72 object-cover rounded-xl border border-gray-200"
                />
              )}
              <div className="space-y-2 text-sm text-gray-700">
                <p className="text-base font-bold text-gray-900">{displayName}</p>
                <p>{displayAddress}</p>
                <p>{t.openingHours}: {displayHours}</p>
                <p>{t.licenceHolder}: {store.licenceHolderName}</p>
              </div>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  href="/licence"
                  className="inline-flex items-center min-h-[44px] px-4 rounded-xl bg-[#067766] text-white text-sm font-semibold"
                >
                  {t.navLicence}
                </Link>
                <Link
                  href="/pharmacists"
                  className="inline-flex items-center min-h-[44px] px-4 rounded-xl border border-gray-300 text-sm font-semibold text-gray-800"
                >
                  {t.navPharmacists}
                </Link>
              </div>
            </div>
          </main>
        );
      }}
    </PublicShell>
  );
}

export function ContactPageClient({ initialStore }: { initialStore: PublicStorePayload }) {
  const [copied, setCopied] = useState(false);

  return (
    <PublicShell initialStore={initialStore}>
      {({ lang, t }) => {
        const store = initialStore.store!;
        const displayAddress =
          pickLocalized(lang, store.licensedAddress, store.licensedAddressHi, store.licensedAddressMr);
        const displayHours =
          pickLocalized(lang, store.openingHours, store.openingHoursHi, store.openingHoursMr);

        const copyAddr = async () => {
          await navigator.clipboard?.writeText(displayAddress);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        };

        return (
          <main className="max-w-[1180px] w-full mx-auto px-4 sm:px-6 py-6">
            <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm space-y-6">
              <h1 className="text-xl sm:text-2xl font-bold text-[#063E40]">{t.contactHeading}</h1>
              <div className="grid sm:grid-cols-2 gap-6 text-sm">
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <Clock className="w-5 h-5 text-[#067766] mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs text-gray-500">{t.openingHours}</p>
                      <p className="font-semibold text-gray-900">{displayHours}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Phone className="w-5 h-5 text-[#067766] mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs text-gray-500">{t.phone}</p>
                      <a
                        href={`tel:${store.phone.replace(/\s+/g, '')}`}
                        className="font-semibold text-[#067766] hover:underline"
                      >
                        {store.phone}
                      </a>
                    </div>
                  </div>
                  {store.email && (
                    <div className="flex items-start gap-3">
                      <Mail className="w-5 h-5 text-[#067766] mt-0.5 shrink-0" />
                      <div>
                        <p className="text-xs text-gray-500">{t.email}</p>
                        <a href={`mailto:${store.email}`} className="font-semibold text-[#067766] hover:underline">
                          {store.email}
                        </a>
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <MapPin className="w-5 h-5 text-[#067766] mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs text-gray-500">{t.licensedAddress}</p>
                      <p className="font-semibold text-gray-900">{displayAddress}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={copyAddr}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-gray-300 text-sm font-semibold text-gray-800"
                    >
                      {copied ? <Check className="w-4 h-4 text-[#067766]" /> : <Copy className="w-4 h-4" />}
                      {copied ? t.addressCopied : t.copyAddress}
                    </button>
                    {store.mapUrl && (
                      <a
                        href={store.mapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#067766] text-white text-sm font-semibold"
                      >
                        <MapPin className="w-4 h-4" />
                        {t.directions}
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </main>
        );
      }}
    </PublicShell>
  );
}

const FAQS = {
  en: [
    {
      q: 'What does "Last full inventory review" mean?',
      a: 'It shows the exact date and time (IST) when store staff manually verified the complete medicine shelf snapshot. Individual counter sales during the day may slightly change live quantities.',
    },
    {
      q: 'Are expired or recalled batches shown as available?',
      a: 'No. Expired, recalled, and quarantined batches are automatically excluded from saleable stock counts.',
    },
    {
      q: 'Can I order medicines or upload prescriptions on this website?',
      a: 'No. This website is a public transparency directory for counter availability, MRP, retail prices, and store licence details only.',
    },
    {
      q: 'Do I need an account or mobile app to check prices?',
      a: 'No login, OTP, or app installation is required for public browsing.',
    },
  ],
  hi: [
    {
      q: '"अंतिम पूर्ण स्टॉक समीक्षा" का क्या अर्थ है?',
      a: 'यह वह सटीक दिनांक और समय (IST) है जब स्टोर स्टाफ ने पूरी दवा सूची की जाँच की थी। दिन भर की काउंटर बिक्री से लाइव मात्रा में थोड़ा अंतर हो सकता है।',
    },
    {
      q: 'क्या एक्सपायर या रोके गए बैच उपलब्ध दिखाए जाते हैं?',
      a: 'नहीं। एक्सपायर, रिकॉल और क्वारंटीन किए गए बैच बिक्री योग्य स्टॉक से स्वतः बाहर रखे जाते हैं।',
    },
    {
      q: 'क्या इस वेबसाइट से ऑनलाइन ऑर्डर या पर्ची अपलोड की जा सकती है?',
      a: 'नहीं। यह वेबसाइट केवल काउंटर उपलब्धता, MRP, विक्रय मूल्य और लाइसेंस जानकारी देखने के लिए है।',
    },
    {
      q: 'क्या कीमत देखने के लिए लॉगिन या ऐप ज़रूरी है?',
      a: 'नहीं। बिना लॉगिन, OTP या ऐप के सभी जानकारी देखी जा सकती है।',
    },
  ],
  mr: [
    {
      q: '"शेवटचा पूर्ण स्टॉक आढावा" म्हणजे काय?',
      a: 'स्टोअर स्टाफने संपूर्ण औषध साठ्याची प्रत्यक्ष तपासणी केव्हा केली याची नेमकी तारीख आणि वेळ (IST) येथे दिसते. दिवसभरातील काउंटर विक्रीमुळे प्रत्यक्ष संख्येत थोडा बदल होऊ शकतो.',
    },
    {
      q: 'मुदत संपलेले किंवा परत मागवलेले बॅच उपलब्ध दाखवले जातात का?',
      a: 'नाही. मुदत संपलेले, परत मागवलेले आणि वेगळे ठेवलेले बॅच विक्रीयोग्य साठ्यातून आपोआप वगळले जातात.',
    },
    {
      q: 'या वेबसाइटवरून औषधे ऑर्डर करता येतात किंवा प्रिस्क्रिप्शन अपलोड करता येते का?',
      a: 'नाही. ही वेबसाइट केवळ काउंटर उपलब्धता, MRP, विक्री किंमत आणि परवाना तपशील पाहण्यासाठी आहे.',
    },
    {
      q: 'किंमती तपासण्यासाठी खाते किंवा मोबाईल अ‍ॅप आवश्यक आहे का?',
      a: 'नाही. लॉगिन, OTP किंवा अ‍ॅपशिवाय सर्व सार्वजनिक माहिती पाहता येते.',
    },
  ],
};

export function FaqPageClient({ initialStore }: { initialStore: PublicStorePayload }) {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <PublicShell initialStore={initialStore}>
      {({ lang, t }) => {
        const list = FAQS[lang];
        return (
          <main className="max-w-[1180px] w-full mx-auto px-4 sm:px-6 py-6">
            <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm space-y-4">
              <h1 className="text-xl sm:text-2xl font-bold text-[#063E40]">{t.faqHeading}</h1>
              <div className="divide-y divide-gray-200">
                {list.map((item, idx) => {
                  const isOpen = openIdx === idx;
                  return (
                    <div key={idx} className="py-3">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenIdx(isOpen ? null : idx)}
                        className="w-full min-h-[44px] flex items-center justify-between gap-3 text-left font-semibold text-sm sm:text-base text-gray-900"
                      >
                        <span>{item.q}</span>
                        <ChevronDown
                          className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        />
                      </button>
                      {isOpen && <p className="mt-2 text-sm text-gray-700 pb-1">{item.a}</p>}
                    </div>
                  );
                })}
              </div>
            </div>
          </main>
        );
      }}
    </PublicShell>
  );
}

export function PrivacyPageClient({ initialStore }: { initialStore: PublicStorePayload }) {
  return (
    <PublicShell initialStore={initialStore}>
      {({ lang, t }) => (
        <main className="max-w-[1180px] w-full mx-auto px-4 sm:px-6 py-6">
          <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm space-y-4 text-sm text-gray-700">
            <div className="flex items-center gap-2.5">
              <Lock className="w-5 h-5 text-[#067766]" />
              <h1 className="text-xl sm:text-2xl font-bold text-[#063E40]">{t.privacyHeading}</h1>
            </div>
            {lang === 'hi' ? (
              <ul className="list-disc pl-5 space-y-2">
                <li>सार्वजनिक ग्राहक विज़िट के लिए कोई लॉगिन, OTP, लोकेशन या ट्रैकिंग कुकी नहीं ली जाती।</li>
                <li>हम मरीजों के रिकॉर्ड, पर्ची (प्रिस्क्रिप्शन) या ऑनलाइन ऑर्डर डेटा एकत्र नहीं करते।</li>
                <li>केवल आपकी भाषा पसंद (English / हिन्दी) आपके ब्राउज़र के localStorage में सहेजी जाती है।</li>
                <li>प्राइवेट एडमिन सत्र सुरक्षित HttpOnly कुकी द्वारा केवल स्टोर प्रबंधन के लिए उपयोग किए जाते हैं।</li>
              </ul>
            ) : (
              <ul className="list-disc pl-5 space-y-2">
                <li>No login, OTP, location access, or advertising/analytics trackers are used for public visitors.</li>
                <li>No patient records, prescription uploads, or online order details are collected or stored.</li>
                <li>Only your language preference (English / Hindi) is stored locally in your browser.</li>
                <li>Private administrator sessions use host-only HttpOnly cookies solely for store management.</li>
              </ul>
            )}
          </div>
        </main>
      )}
    </PublicShell>
  );
}
