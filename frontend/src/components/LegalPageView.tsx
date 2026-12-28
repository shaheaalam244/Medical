'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { PublicStorePayload } from '@/types/api';
import { pickLocalized } from '@/lib/i18n';
import { PublicShell } from './PublicShell';

interface LegalPageViewProps {
  initialStore: PublicStorePayload;
  kind: 'privacy' | 'terms' | 'disclaimer';
}

export function LegalPageView({ initialStore, kind }: LegalPageViewProps) {
  return (
    <PublicShell initialStore={initialStore}>
      {({ lang, t }) => {
        const store = initialStore.store!;
        const displayStoreName = pickLocalized(lang, store.storeName, store.storeNameHi, store.storeNameMr);

        const content = {
          privacy: {
            title: lang === 'hi' ? 'गोपनीयता नीति' : 'Privacy Policy',
            sections:
              lang === 'hi'
                ? [
                    {
                      heading: 'कोई ग्राहक ट्रैकिंग नहीं',
                      body: `${displayStoreName} की वेबसाइट पर दवा खोजने, मूल्य देखने या पसंदीदा सूची बनाने के लिए किसी लॉगिन, OTP या व्यक्तिगत जानकारी की आवश्यकता नहीं है।`,
                    },
                    {
                      heading: 'ब्राउज़र में सहेजी गई दवाइयाँ',
                      body: 'आपकी पसंदीदा दवाइयों की सूची केवल आपके डिवाइस के स्थानीय ब्राउज़र स्टोरेज (localStorage) में सहेजी जाती है और हमारे सर्वर पर नहीं भेजी जाती।',
                    },
                    {
                      heading: 'स्टोर संपर्क',
                      body: 'फ़ोन या व्हाट्सएप के माध्यम से किया गया कोई भी संपर्क सीधे फार्मेसी के व्यवसाय नंबर पर जाता है।',
                    },
                  ]
                : [
                    {
                      heading: 'No Customer Tracking or Accounts',
                      body: `Browsing medicine availability, prices, and store disclosures on ${displayStoreName} requires no registration, login, OTP, or personal health data submission.`,
                    },
                    {
                      heading: 'Local Saved Medicines',
                      body: 'Medicines you bookmark with the heart icon are stored exclusively in your browser localStorage on your device and are never transmitted to analytics or external servers.',
                    },
                    {
                      heading: 'Direct Store Contact',
                      body: 'Phone calls, email links, and map directions connect you directly to the pharmacy using standard device handlers.',
                    },
                  ],
          },
          terms: {
            title: lang === 'hi' ? 'उपयोग की शर्तें' : 'Terms of Use',
            sections:
              lang === 'hi'
                ? [
                    {
                      heading: 'सूचनात्मक उद्देश्य',
                      body: `${displayStoreName} की वेबसाइट केवल दवाओं की उपलब्धता, MRP, स्टोर मूल्य और फार्मेसी लाइसेंस जानकारी प्रदर्शित करने के लिए है।`,
                    },
                    {
                      heading: 'प्रिस्क्रिप्शन और वितरण',
                      body: 'यह वेबसाइट ऑनलाइन ऑर्डर या डिलीवरी प्रदान नहीं करती है। प्रिस्क्रिप्शन दवाइयाँ केवल वैध प्रिस्क्रिप्शन के सत्यापन के बाद स्टोर काउंटर पर दी जाती हैं।',
                    },
                    {
                      heading: 'मूल्य और स्टॉक परिवर्तन',
                      body: 'वेबसाइट पर दिखाया गया स्टॉक प्रकाशित अद्यतन समय पर आधारित है। आने से पहले स्टोर पर उपलब्धता की पुष्टि करें।',
                    },
                  ]
                : [
                    {
                      heading: 'Informational Purpose Only',
                      body: `This website for ${displayStoreName} is an informational price and stock transparency directory. It does not support online ordering, payments, or home delivery.`,
                    },
                    {
                      heading: 'Prescription Requirements',
                      body: 'Schedule H / H1 and prescription medicines are dispensed strictly in person at the pharmacy counter upon verification of a valid medical prescription by a registered pharmacist.',
                    },
                    {
                      heading: 'Pricing & Availability',
                      body: 'Displayed stock counts and prices reflect the latest published store update. Current batch availability should be confirmed with the pharmacy before visiting.',
                    },
                  ],
          },
          disclaimer: {
            title: lang === 'hi' ? 'चिकित्सा अस्वीकरण' : 'Medical Disclaimer',
            sections:
              lang === 'hi'
                ? [
                    {
                      heading: 'कोई चिकित्सा सलाह नहीं',
                      body: 'इस वेबसाइट पर दी गई दवा जानकारी केवल पहचान और मूल्य पारदर्शिता के लिए है। यह किसी डॉक्टर की सलाह, निदान या खुराक निर्देश का विकल्प नहीं है।',
                    },
                    {
                      heading: 'पंजीकृत चिकित्सक से परामर्श',
                      body: 'कोई भी दवा लेने से पहले अपने डॉक्टर या पंजीकृत फार्मासिस्ट से सलाह लें। आपातकालीन स्थिति में तुरंत नज़दीकी अस्पताल से संपर्क करें।',
                    },
                  ]
                : [
                    {
                      heading: 'No Automated Medical Advice',
                      body: 'Medicine names, compositions, strengths, and pack sizes listed on this website are strictly for product identification and price transparency. Nothing on this site constitutes medical advice, diagnosis, or dosage recommendations.',
                    },
                    {
                      heading: 'Consult Qualified Professionals',
                      body: 'Always consult a qualified medical practitioner before starting, stopping, or changing any medication, and confirm prescription requirements directly with our registered pharmacist.',
                    },
                  ],
          },
        }[kind];

        return (
          <main className="max-w-[920px] w-full mx-auto px-4 md:px-6 py-8 md:py-10 bg-white space-y-6">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#657572]">
              <Link href="/" className="hover:text-[#007D69] hover:underline">
                {t.navHome}
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-[#142F2D] font-semibold">{content.title}</span>
            </nav>

            <h1 className="text-[28px] md:text-[34px] font-extrabold text-[#142F2D] tracking-[-0.6px]">
              {content.title}
            </h1>

            <div className="bg-white border border-[#E2EAE6] rounded-[16px] divide-y divide-[#E8EEEB]">
              {content.sections.map((sec) => (
                <section key={sec.heading} className="p-5 md:p-6 space-y-2">
                  <h2 className="text-lg font-bold text-[#142F2D]">{sec.heading}</h2>
                  <p className="text-[15px] text-[#526A63] leading-relaxed">{sec.body}</p>
                </section>
              ))}
            </div>
          </main>
        );
      }}
    </PublicShell>
  );
}
