import type { Metadata } from 'next';
import './globals.css';
import { PublicStorePayload } from '@/types/api';

async function fetchStoreMetadata(): Promise<PublicStorePayload | null> {
  const internalUrl = process.env.INTERNAL_API_URL || 'http://127.0.0.1:5200';
  try {
    const res = await fetch(`${internalUrl}/api/v1/public/store`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.data || null;
  } catch {
    return null;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const data = await fetchStoreMetadata();
  if (!data || !data.isPublished || !data.store) {
    return {
      title: 'Medical Store Directory',
      description: 'Retail medicine availability and price directory.',
    };
  }

  const store = data.store;
  const title = `${store.storeName} — Medicine Availability & Price List`;
  const description = store.tagline || `Check medicine availability, MRP and prices at ${store.storeName}.`;

  return {
    title,
    description,
    ...(store.logoUrl ? { icons: { icon: store.logoUrl } } : {}),
    openGraph: {
      title,
      description,
      type: 'website',
    },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
