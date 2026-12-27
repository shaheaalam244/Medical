import { cookies } from 'next/headers';
import { PublicMedicineItem, PublicStorePayload } from '@/types/api';

const TRANSIENT_SSR_STATUSES = new Set([502, 503, 504]);

async function fetchWithTimeoutAndRetry(
  url: string,
  init: RequestInit,
  retries = 1,
  timeoutMs = 5000
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      if (TRANSIENT_SSR_STATUSES.has(res.status) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

export interface InitialMedicinesPayload {
  items: PublicMedicineItem[];
  total: number;
  totalPages: number;
}

export async function fetchInitialPublicMedicines(params: {
  q?: string;
  category?: string;
  stock?: string;
  sort?: string;
  page?: number;
  limit?: number;
}): Promise<InitialMedicinesPayload | null> {
  const internalUrl = process.env.INTERNAL_API_URL || 'http://127.0.0.1:5200';

  try {
    const qs = new URLSearchParams({
      q: params.q || '',
      category: params.category || '',
      stock: params.stock || 'all',
      sort: params.sort || 'name_asc',
      page: String(params.page || 1),
      limit: String(params.limit || 12),
    });

    const cookieStore = await cookies();
    const sid = cookieStore.get('sp_sid')?.value;
    const headers: Record<string, string> = sid ? { Cookie: `sp_sid=${sid}` } : {};

    const res = await fetchWithTimeoutAndRetry(
      `${internalUrl}/api/v1/public/medicines?${qs.toString()}`,
      { cache: 'no-store', headers },
      1,
      5000
    );
    if (!res.ok) return null;

    const json = await res.json();
    if (!json?.ok || !json?.data?.items) return null;

    return {
      items: json.data.items as PublicMedicineItem[],
      total: Number(json.meta?.total ?? json.data.items.length),
      totalPages: Number(json.meta?.totalPages ?? 1),
    };
  } catch {
    return null;
  }
}

export async function fetchInitialPublicStore(): Promise<PublicStorePayload> {
  const internalUrl = process.env.INTERNAL_API_URL || 'http://127.0.0.1:5200';

  try {
    const res = await fetchWithTimeoutAndRetry(
      `${internalUrl}/api/v1/public/store`,
      { cache: 'no-store' },
      1,
      5000
    );

    if (!res.ok) {
      let msg = `Backend returned HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        if (errJson?.error?.message) msg = errJson.error.message;
      } catch {
        // ignore JSON parse failure
      }
      console.error(`[SSR] /api/v1/public/store failed: ${msg}`);
      return { state: 'api_error', isPublished: false, errorMessage: msg };
    }

    const json = await res.json();
    if (!json?.ok || !json?.data) {
      return {
        state: 'api_error',
        isPublished: false,
        errorMessage: json?.error?.message || 'Invalid response from store API',
      };
    }

    const payload = json.data as PublicStorePayload;

    // If store is in draft/missing_setup, check if an authenticated admin has a valid session cookie for private preview
    if (!payload.isPublished) {
      try {
        const cookieStore = await cookies();
        const sid = cookieStore.get('sp_sid')?.value;
        if (sid) {
          const previewRes = await fetchWithTimeoutAndRetry(
            `${internalUrl}/api/v1/admin/preview/store`,
            { cache: 'no-store', headers: { Cookie: `sp_sid=${sid}` } },
            0,
            4000
          );
          if (previewRes.ok) {
            const pJson = await previewRes.json();
            if (pJson?.ok && pJson?.data) {
              return pJson.data as PublicStorePayload;
            }
          }
        }
      } catch {
        // Ignore preview fallback error
      }
    }

    return payload;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach backend API';
    console.error(`[SSR] /api/v1/public/store error: ${msg}`);
    return {
      state: 'api_error',
      isPublished: false,
      errorMessage: 'Unable to connect to store server. Please retry.',
    };
  }
}
