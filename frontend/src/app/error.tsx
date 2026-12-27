'use client';

import React from 'react';
import Link from 'next/link';

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="min-h-screen flex items-center justify-center bg-[#F5FAF8] px-4">
      <div className="max-w-md w-full bg-white border border-[#E2EAE6] rounded-2xl p-8 text-center space-y-4">
        <h1 className="text-2xl font-extrabold text-[#142F2D]">Something went wrong</h1>
        <p className="text-sm text-[#657572]">
          Unable to display this page right now. Please try again or return to the homepage.
        </p>
        <div className="pt-2 flex justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center justify-center h-[42px] px-5 rounded-[10px] bg-[#007D69] text-white text-sm font-semibold"
          >
            Try Again
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center h-[42px] px-5 rounded-[10px] border border-[#E2EAE6] text-[#142F2D] text-sm font-semibold"
          >
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}
