'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, Lock, ShieldCheck, User } from 'lucide-react';
import { apiFetch, setCsrfToken } from '@/lib/api';
import { adminKeys } from '@/lib/adminQuery';
import { AdminUserInfo } from '@/types/api';

type Lang = 'en' | 'hi';

const COPY: Record<
  Lang,
  {
    managementPanel: string;
    heading: string;
    usernameLabel: string;
    usernamePlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    signIn: string;
    signingIn: string;
    backToStore: string;
    showPassword: string;
    hidePassword: string;
    requiredError: string;
    loginFailed: string;
    serverError: string;
    langSwitch: string;
  }
> = {
  en: {
    managementPanel: 'Management Panel',
    heading: 'Admin sign in',
    usernameLabel: 'Username',
    usernamePlaceholder: 'Enter your username',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter your password',
    signIn: 'Sign in',
    signingIn: 'Signing in...',
    backToStore: 'Back to store',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    requiredError: 'Please enter both username and password.',
    loginFailed: 'Invalid username or password.',
    serverError: 'Unable to reach server. Please check backend connection and retry.',
    langSwitch: 'हिन्दी',
  },
  hi: {
    managementPanel: 'प्रबंधन पैनल',
    heading: 'एडमिन साइन इन',
    usernameLabel: 'यूज़रनेम',
    usernamePlaceholder: 'अपना यूज़रनेम दर्ज करें',
    passwordLabel: 'पासवर्ड',
    passwordPlaceholder: 'अपना पासवर्ड दर्ज करें',
    signIn: 'साइन इन करें',
    signingIn: 'साइन इन हो रहा है...',
    backToStore: 'स्टोर पर वापस जाएं',
    showPassword: 'पासवर्ड दिखाएं',
    hidePassword: 'पासवर्ड छिपाएं',
    requiredError: 'कृपया यूज़रनेम और पासवर्ड दोनों दर्ज करें।',
    loginFailed: 'अमान्य यूज़रनेम या पासवर्ड।',
    serverError: 'सर्वर से संपर्क नहीं हो पा रहा है। कृपया पुनः प्रयास करें।',
    langSwitch: 'English',
  },
};

export default function AdminLoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [lang, setLang] = useState<Lang>('en');
  const [brand, setBrand] = useState<{ storeName: string; logoUrl: string | null } | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('sp_admin_lang') || window.localStorage.getItem('sp_lang');
      if (saved === 'hi' || saved === 'en') {
        queueMicrotask(() => setLang(saved));
      }
    } catch {
      // Ignore storage access errors
    }

    let cancelled = false;
    apiFetch<{ storeName: string; logoUrl: string | null }>('/public/brand')
      .then((res) => {
        if (!cancelled && res.ok && res.data) {
          setBrand({
            storeName: res.data.storeName || '',
            logoUrl: res.data.logoUrl || null,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setBrand({ storeName: '', logoUrl: null });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleLang = () => {
    const next: Lang = lang === 'en' ? 'hi' : 'en';
    setLang(next);
    try {
      window.localStorage.setItem('sp_admin_lang', next);
    } catch {
      // Ignore storage access errors
    }
  };

  const t = COPY[lang];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanUsername = username.trim();
    if (!cleanUsername || !password) {
      setError(t.requiredError);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user?: AdminUserInfo; csrfToken: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: cleanUsername, password }),
      });
      if (!res.ok || !res.data) {
        setError(res.error?.message || t.loginFailed);
        return;
      }
      setCsrfToken(res.data.csrfToken);
      if (res.data.user) {
        queryClient.setQueryData(adminKeys.auth(), res.data.user);
      } else {
        await queryClient.invalidateQueries({ queryKey: adminKeys.auth() });
      }
      router.push('/admin');
    } catch {
      setError(t.serverError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden flex flex-col items-center justify-center bg-gradient-to-br from-[#E6F5F1] via-[#F5FAF8] to-white px-4 py-8">
      {/* Subtle curved decorative lines in opposite corners */}
      <svg
        aria-hidden="true"
        viewBox="0 0 360 360"
        fill="none"
        className="pointer-events-none absolute -top-16 -left-16 w-72 h-72 sm:w-96 sm:h-96 text-[#007D69]/10"
      >
        <circle cx="90" cy="90" r="140" stroke="currentColor" strokeWidth="1.25" />
        <circle cx="90" cy="90" r="195" stroke="currentColor" strokeWidth="1" />
        <circle cx="90" cy="90" r="250" stroke="currentColor" strokeWidth="0.75" />
      </svg>

      <svg
        aria-hidden="true"
        viewBox="0 0 360 360"
        fill="none"
        className="pointer-events-none absolute -bottom-16 -right-16 w-72 h-72 sm:w-96 sm:h-96 text-[#007D69]/10"
      >
        <circle cx="270" cy="270" r="140" stroke="currentColor" strokeWidth="1.25" />
        <circle cx="270" cy="270" r="195" stroke="currentColor" strokeWidth="1" />
        <circle cx="270" cy="270" r="250" stroke="currentColor" strokeWidth="0.75" />
      </svg>

      {/* Subtle bilingual switcher */}
      <button
        type="button"
        onClick={toggleLang}
        className="absolute top-4 right-4 z-10 px-3 py-1.5 rounded-full bg-white/85 backdrop-blur border border-[#DCE7E3] text-xs font-medium text-[#172E2B] hover:border-[#007D69] hover:text-[#007D69] transition-colors"
      >
        {t.langSwitch}
      </button>

      {/* Centered Login Card */}
      <div className="relative z-10 w-full max-w-[460px] bg-white border border-[#E2EAE7] rounded-[20px] p-6 sm:p-8 shadow-[0_20px_50px_-15px_rgba(11,59,54,0.12)]">
        {/* Store Branding */}
        <div className="flex items-center gap-3.5">
          {brand?.logoUrl ? (
            <Image
              src={brand.logoUrl}
              alt={brand.storeName || 'Store logo'}
              width={48}
              height={48}
              unoptimized
              className="w-12 h-12 rounded-xl object-cover border border-[#E2EAE7] shrink-0 bg-white"
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-[#0B3B36] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
          )}
          <div className="min-w-0">
            {brand === null ? (
              <div className="h-5 w-44 rounded bg-[#EDF3F1] animate-pulse mb-1.5" />
            ) : (
              <h1 className="text-[19px] font-bold text-[#142F2D] leading-tight truncate">
                {brand.storeName || t.heading}
              </h1>
            )}
            <p className="text-[13px] font-medium text-[#5A726E] mt-0.5">{t.managementPanel}</p>
          </div>
        </div>

        <div className="h-px bg-[#E8EFEC] my-6" />

        {/* Login Form */}
        <h2 className="text-[20px] font-bold text-[#142F2D] mb-5">{t.heading}</h2>

        {error && (
          <div
            role="alert"
            className="mb-5 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[13px] text-rose-800 font-medium"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="username" className="block text-[13px] font-semibold text-[#23413E] mb-1.5">
              {t.usernameLabel}
            </label>
            <div className="relative">
              <User
                aria-hidden="true"
                className="w-[18px] h-[18px] text-[#6B8580] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                required
                placeholder={t.usernamePlaceholder}
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (error) setError(null);
                }}
                className="w-full h-[50px] pl-10 pr-3.5 rounded-xl border border-[#D4E0DC] bg-white text-[15px] text-[#142F2D] placeholder:text-[#8BA19D] focus:border-[#007D69] focus:ring-4 focus:ring-[#007D69]/10 focus:outline-none transition-all"
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className="block text-[13px] font-semibold text-[#23413E] mb-1.5">
              {t.passwordLabel}
            </label>
            <div className="relative">
              <Lock
                aria-hidden="true"
                className="w-[18px] h-[18px] text-[#6B8580] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                placeholder={t.passwordPlaceholder}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                className="w-full h-[50px] pl-10 pr-11 rounded-xl border border-[#D4E0DC] bg-white text-[15px] text-[#142F2D] placeholder:text-[#8BA19D] focus:border-[#007D69] focus:ring-4 focus:ring-[#007D69]/10 focus:outline-none transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? t.hidePassword : t.showPassword}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#6B8580] hover:text-[#142F2D] hover:bg-[#F2F7F5] transition-colors"
              >
                {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-[50px] mt-2 rounded-xl bg-[#007D69] hover:bg-[#006857] active:scale-[0.99] text-white text-[15px] font-semibold flex items-center justify-center gap-2 shadow-sm disabled:opacity-65 disabled:pointer-events-none transition-all"
          >
            {submitting ? (
              <>
                <Loader2 className="w-[18px] h-[18px] animate-spin" />
                <span>{t.signingIn}</span>
              </>
            ) : (
              <>
                <span>{t.signIn}</span>
                <ArrowRight className="w-[18px] h-[18px]" />
              </>
            )}
          </button>
        </form>

        {/* Footer */}
        <div className="mt-6 pt-5 border-t border-[#E8EFEC] text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#007D69] hover:text-[#005D4E] hover:underline transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t.backToStore}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
