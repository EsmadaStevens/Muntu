'use client';

import { useSyncExternalStore } from 'react';

/** The width from which a page gets its side panel. The stylesheet uses the same 900 px. */
export const WIDE_QUERY = '(min-width: 900px)';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const list = window.matchMedia(WIDE_QUERY);
  list.addEventListener('change', onChange);
  return () => list.removeEventListener('change', onChange);
}
const wideNow = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(WIDE_QUERY).matches;

/** True on a screen 900 px or wider. False on the server, on phones, and where the browser cannot say. */
export function useWide(): boolean {
  return useSyncExternalStore(subscribe, wideNow, () => false);
}
