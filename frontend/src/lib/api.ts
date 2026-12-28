import { ApiResponse } from '@/types/api';

let csrfTokenMemory = '';

export function setCsrfToken(token: string) {
  csrfTokenMemory = token;
}

export function formatInr(paise: number): string {
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatInrCompact(paise: number): string {
  const rupees = paise / 100;
  const hasDecimals = paise % 100 !== 0;
  return `₹${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPublicPrice(paise: number, lang: 'en' | 'hi' | 'mr' = 'en'): string {
  if (!Number.isFinite(paise) || paise <= 0) {
    if (lang === 'mr') return 'किंमत उपलब्ध नाही';
    return lang === 'hi' ? 'मूल्य उपलब्ध नहीं' : 'Price unavailable';
  }
  return formatInrCompact(paise);
}

const TRANSIENT_STATUSES = new Set([502, 503, 504]);

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const headers = new Headers(options.headers);
  const method = (options.method || 'GET').toUpperCase();
  const isSafeRead = method === 'GET' || method === 'HEAD';

  if (!(options.body instanceof FormData) && !headers.has('Content-Type') && method !== 'GET') {
    headers.set('Content-Type', 'application/json');
  }

  if (method !== 'GET' && method !== 'HEAD' && csrfTokenMemory) {
    headers.set('X-CSRF-Token', csrfTokenMemory);
  }

  const maxAttempts = isSafeRead ? 3 : 1;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), 8000);
    const onCallerAbort = () => timeoutController.abort();
    options.signal?.addEventListener('abort', onCallerAbort, { once: true });

    try {
      const res = await fetch(`/api/v1${path}`, {
        ...options,
        cache: options.cache ?? 'no-store',
        headers,
        credentials: 'include',
        signal: timeoutController.signal,
      });

      if (isSafeRead && TRANSIENT_STATUSES.has(res.status) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 250));
        continue;
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          ok: false,
          requestId: '',
          error: {
            code: res.ok ? 'INVALID_RESPONSE' : 'PROXY_UNAVAILABLE',
            message: 'Unable to reach store server. Please retry.',
          },
        };
      }

      return (await res.json()) as ApiResponse<T>;
    } catch (err) {
      if (options.signal?.aborted) {
        throw err;
      }
      lastError = err;
      if (isSafeRead && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, attempt * 250));
        continue;
      }
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onCallerAbort);
    }
  }

  return {
    ok: false,
    requestId: '',
    error: {
      code: 'NETWORK_ERROR',
      message:
        lastError instanceof Error && lastError.name === 'AbortError'
          ? 'Request timed out. Please retry.'
          : 'Unable to connect to store server. Please retry.',
    },
  };
}
