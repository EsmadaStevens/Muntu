'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiResult } from '@/lib/api';

export type LoadResult<T> =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; data: T };

/** Runs `load` on mount and again on `reload`. `load` must be stable (wrap it in `useCallback`). */
export function useLoad<T>(load: () => Promise<ApiResult<T>>): { result: LoadResult<T>; reload: () => void } {
  const [result, setResult] = useState<LoadResult<T>>({ state: 'loading' });
  const alive = useRef(true);

  const run = useCallback(async () => {
    setResult({ state: 'loading' });
    const answer = await load();
    if (!alive.current) return;
    setResult(answer.ok ? { state: 'ready', data: answer.data } : { state: 'error', message: answer.message });
  }, [load]);

  useEffect(() => {
    alive.current = true;
    void run();
    return () => {
      alive.current = false;
    };
  }, [run]);

  return { result, reload: () => void run() };
}
