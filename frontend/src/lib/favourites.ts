'use client';

import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'sp_saved_medicines';

export function useFavourites() {
  const [ids, setIds] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setIds(parsed.filter((x): x is string => typeof x === 'string'));
          }
        }
      } catch {
        // ignore storage errors
      }
    });
  }, []);

  const persist = (next: string[]) => {
    setIds(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2200);
  };

  const isFavourite = useCallback((id: string) => ids.includes(id), [ids]);

  const toggleFavourite = useCallback(
    (id: string, addedMsg = 'Saved to favourites', removedMsg = 'Removed from favourites') => {
      const exists = ids.includes(id);
      const next = exists ? ids.filter((x) => x !== id) : [...ids, id];
      persist(next);
      showToast(exists ? removedMsg : addedMsg);
    },
    [ids]
  );

  const clearFavourites = useCallback((clearedMsg = 'Cleared saved medicines') => {
    persist([]);
    showToast(clearedMsg);
  }, []);

  return { ids, isFavourite, toggleFavourite, clearFavourites, toast };
}
