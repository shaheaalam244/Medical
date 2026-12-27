'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FileDown,
  Image as ImageIcon,
  Printer,
  QrCode,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import {
  PosterLang,
  PosterSize,
  QrPosterTemplate,
} from '@/components/QrPosterTemplate';
import { apiFetch } from '@/lib/api';

interface QrMeta {
  url: string;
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
  isLocalOrTest: boolean;
  domainChangeNotice: string;
}

export default function AdminQrPage() {
  const [qrMeta, setQrMeta] = useState<QrMeta | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [posterSize, setPosterSize] = useState<PosterSize>('a4');
  const [posterLang, setPosterLang] = useState<PosterLang>('bilingual');

  useEffect(() => {
    apiFetch<QrMeta>('/admin/qr?format=meta').then((res) => {
      if (res.ok && res.data) setQrMeta(res.data);
      else setQrError(res.error?.message || 'QR metadata unavailable');
    });
  }, []);

  const handlePrintPoster = async () => {
    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
    } catch {
      // ignore font readiness fallback
    }
    window.print();
  };

  const pdfHref = `/api/v1/admin/qr?format=pdf&size=${posterSize}&lang=${posterLang}`;
  const pngHref = `/api/v1/admin/qr?format=png&size=${posterSize}&lang=${posterLang}`;
  const qrOnlyHref = `/api/v1/admin/qr?format=qr_only`;

  return (
    <AdminShell title="Counter QR Poster">
      <style jsx global>{`
        @media print {
          @page {
            size: ${posterSize === 'a5' ? 'A5 portrait' : 'A4 portrait'};
            margin: 0;
          }
          body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .no-print {
            display: none !important;
          }
          #qr-poster-print-root {
            position: fixed !important;
            inset: 0 !important;
            width: 100% !important;
            height: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
        }
      `}</style>

      <div className="max-w-[1160px] w-full mx-auto space-y-5">
        {/* Controls & Download Actions */}
        <div className="no-print bg-white border border-[#E2E8E5] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-[#0B3B36]">
                Store Counter QR Poster
              </h2>
              <p className="text-xs text-[#5B6B68] mt-0.5">
                Print-ready A4/A5 pharmacy poster for your entrance or billing counter.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handlePrintPoster()}
                disabled={!qrMeta}
                className="h-[42px] px-4 rounded-xl bg-[#0B3B36] text-white text-xs font-semibold inline-flex items-center gap-2 hover:bg-[#124D46] disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                <span>Print Poster</span>
              </button>

              <a
                href={pdfHref}
                download={`store-qr-poster-${posterSize}.pdf`}
                className="h-[42px] px-4 rounded-xl bg-[#007D69] text-white text-xs font-semibold inline-flex items-center gap-2 hover:bg-[#006958]"
              >
                <FileDown className="w-4 h-4" />
                <span>Download PDF</span>
              </a>

              <a
                href={pngHref}
                download={`store-qr-poster-${posterSize}.png`}
                className="h-[42px] px-4 rounded-xl border border-[#CBE7DD] bg-[#F3FAF7] text-[#0B3B36] text-xs font-semibold inline-flex items-center gap-2 hover:bg-[#E5F6F1]"
              >
                <ImageIcon className="w-4 h-4 text-[#007D69]" />
                <span>Download PNG</span>
              </a>

              <a
                href={qrOnlyHref}
                download="store-qr-only-2000px.png"
                className="h-[42px] px-4 rounded-xl border border-[#E2E8E5] bg-white text-[#142F2D] text-xs font-semibold inline-flex items-center gap-2 hover:bg-[#F6F8F9]"
              >
                <QrCode className="w-4 h-4 text-[#007D69]" />
                <span>Download QR Only</span>
              </a>
            </div>
          </div>

          {/* Size & Language Selectors */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#E8EEEB]">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-[#5B6B68] mr-1">Size:</span>
                {(['a4', 'a5'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setPosterSize(sz)}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors ${
                      posterSize === sz
                        ? 'bg-[#0B3B36] text-white'
                        : 'bg-[#F3F8F6] text-[#263E3A] hover:bg-[#E5F6F1]'
                    }`}
                  >
                    {sz === 'a4' ? 'A4 Poster' : 'A5 Counter Poster'}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-[#5B6B68] mr-1">Language:</span>
                {(
                  [
                    { id: 'bilingual', label: 'English + Hindi' },
                    { id: 'en', label: 'English' },
                    { id: 'hi', label: 'Hindi' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPosterLang(opt.id)}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors ${
                      posterLang === opt.id
                        ? 'bg-[#007D69] text-white'
                        : 'bg-[#F3F8F6] text-[#263E3A] hover:bg-[#E5F6F1]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {qrMeta && (
              <div className="flex items-center gap-2 text-xs text-[#5B6B68]">
                <span>Destination:</span>
                <a
                  href={qrMeta.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[#007D69] hover:underline inline-flex items-center gap-1"
                >
                  <span>{qrMeta.url}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>

          {qrMeta?.isLocalOrTest && (
            <div className="flex items-start gap-2.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Local or test website URL detected</p>
                <p className="text-amber-800 mt-0.5">
                  Configure <code>PUBLIC_SITE_URL</code> to your live store domain before printing customer posters. Production mode blocks QR codes pointing to localhost or test domains.
                </p>
              </div>
            </div>
          )}

          {qrMeta && (
            <p className="text-[11px] text-[#5B6B68] flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5 text-[#007D69]" />
              <span>
                For cleanest borderless printing without browser URL/date headers, use <strong>Download PDF</strong> or <strong>Download PNG</strong> (300 DPI).
              </span>
            </p>
          )}
        </div>

        {/* Live Poster Preview & Print Root */}
        {qrError ? (
          <div className="bg-white border border-rose-200 rounded-2xl p-6 text-sm text-rose-700">
            {qrError}
          </div>
        ) : qrMeta ? (
          <div
            id="qr-poster-print-root"
            className="bg-[#EEF4F2] border border-[#DCE6E1] rounded-2xl p-4 sm:p-8 flex justify-center"
          >
            <QrPosterTemplate
              size={posterSize}
              lang={posterLang}
              data={{
                storeName: qrMeta.storeName,
                storeNameHi: qrMeta.storeNameHi,
                logoUrl: qrMeta.logoUrl,
                address: qrMeta.address,
                addressHi: qrMeta.addressHi,
                phone: qrMeta.phone,
                whatsappNumber: qrMeta.whatsappNumber,
                openingHours: qrMeta.openingHours,
                openingHoursHi: qrMeta.openingHoursHi,
                websiteDisplay: qrMeta.websiteDisplay,
                qrImageSrc: '/api/v1/admin/qr?format=svg',
              }}
            />
          </div>
        ) : (
          <div className="bg-white border border-[#E2E8E5] rounded-2xl p-10 text-center text-sm text-[#5B6B68]">
            Loading poster preview...
          </div>
        )}
      </div>
    </AdminShell>
  );
}
