import React from 'react';
import Link from 'next/link';

export default function NotFoundPage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-[#F5FAF8] px-4">
      <div className="max-w-md w-full bg-white border border-[#E2EAE6] rounded-2xl p-8 text-center space-y-4">
        <p className="text-xs font-bold uppercase tracking-widest text-[#007D69]">404</p>
        <h1 className="text-2xl font-extrabold text-[#142F2D]">Page not found</h1>
        <p className="text-sm text-[#657572]">
          The page you are looking for does not exist or has been moved.
        </p>
        <div className="pt-2 flex justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center justify-center h-[42px] px-5 rounded-[10px] bg-[#007D69] text-white text-sm font-semibold"
          >
            Back to Home
          </Link>
          <Link
            href="/medicines"
            className="inline-flex items-center justify-center h-[42px] px-5 rounded-[10px] border border-[#E2EAE6] text-[#142F2D] text-sm font-semibold"
          >
            Browse Medicines
          </Link>
        </div>
      </div>
    </main>
  );
}
