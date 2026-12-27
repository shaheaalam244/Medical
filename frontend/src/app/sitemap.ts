import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3200';
  const routes = [
    { path: '', priority: 1 },
    { path: '/medicines', priority: 0.9 },
    { path: '/price-list', priority: 0.9 },
    { path: '/store-info', priority: 0.8 },
    { path: '/saved', priority: 0.6 },
    { path: '/print', priority: 0.6 },
    { path: '/privacy-policy', priority: 0.4 },
    { path: '/terms', priority: 0.4 },
    { path: '/disclaimer', priority: 0.4 },
  ];
  return routes.map((r) => ({
    url: `${siteUrl}${r.path}`,
    lastModified: new Date(),
    changeFrequency: 'weekly',
    priority: r.priority,
  }));
}
