'use client';

import { visibleFaqs } from '@/lib/visibleFaqs';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck, AlertTriangle, RefreshCw } from 'lucide-react';
import { publicLanguages } from './PublicNavbar';
import { COPY, Lang } from '@/lib/i18n';
import { PublicStorePayload } from '@/types/api';
import { MobileBottomBar, PublicNavbar } from './PublicNavbar';
import { PublicFooter } from './PublicFooter';

interface PublicShellProps {
  initialStore: PublicStorePayload;
  children: (ctx: { lang: Lang; t: (typeof COPY)[Lang] }) => React.ReactNode;
}

export function PublicShell({ initialStore, children }: PublicShellProps) {
  const router = useRouter();
  const defaultLang: Lang = 'en';
  const [lang, setLang] = useState<Lang>(defaultLang);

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

  const t = COPY[lang];

  if (initialStore.state === 'api_error') {
    return (
      <div className="min-h-screen flex flex-col justify-between bg-[#F3F8F5] text-[#123932]">
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-[#DCE6E1] rounded-2xl p-8 text-center">
            <AlertTriangle className="w-8 h-8 text-[#B33D3D] mx-auto mb-4" />
            <h1 className="text-xl font-bold mb-2">{t.serverError}</h1>
            {initialStore.errorMessage && (
              <p className="text-xs text-[#526A63] mb-5">{initialStore.errorMessage}</p>
            )}
            <button
              type="button"
              onClick={() => router.refresh()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#007555] text-white text-sm font-semibold"
            >
              <RefreshCw className="w-4 h-4" />
              {t.retry}
            </button>
          </div>
        </main>
      </div>
    );
  }

  if (!initialStore.store || (!initialStore.isPublished && !initialStore.isAuthenticatedPreview)) {
    const isMissing = initialStore.state === 'missing_setup';
    return (
      <div className="min-h-screen flex flex-col justify-between bg-[#F3F8F5] text-[#123932]">
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-[#DCE6E1] rounded-2xl p-8 text-center">
            <ShieldCheck className="w-8 h-8 text-[#007555] mx-auto mb-4" />
            <h1 className="text-xl font-bold mb-2">
              {isMissing ? t.missingSetupTitle : t.draftTitle}
            </h1>
            <p className="text-sm text-[#526A63] mb-6">
              {isMissing ? t.missingSetupBody : t.draftBody}
            </p>
            <Link
              href="/admin/login"
              className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-xl bg-[#007555] text-white text-sm font-semibold"
            >
              {t.adminLink}
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const store = initialStore.store;

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F8F5] text-[#123932] pb-[76px] md:pb-0">
      <PublicNavbar store={store} lang={lang} onToggleLang={toggleLang} />
      <div className="flex-1 flex flex-col">{children({ lang, t })}</div>
      <PublicFooter showFaq={visibleFaqs(initialStore.faqs, lang).length > 0} store={store} lang={lang} />
      <MobileBottomBar store={store} lang={lang} />
    </div>
  );
}
