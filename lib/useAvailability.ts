'use client';

import { useCallback, useEffect, useState } from 'react';

export type AvailabilityResult =
  | { status: 'ok'; free: string[] }
  | { status: 'bad_dates' }
  | { status: 'error' };

export type Availability = AvailabilityResult | { status: 'idle' } | { status: 'loading' };

const REFRESH_MS = 60_000;

async function fetchAvailability(from: string, to: string): Promise<AvailabilityResult> {
  try {
    const res = await fetch(`/api/availability?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 400) return { status: 'bad_dates' };
    const data = (await res.json()) as { free?: unknown };
    if (!res.ok || !Array.isArray(data.free)) return { status: 'error' };
    return { status: 'ok', free: data.free as string[] };
  } catch {
    return { status: 'error' };
  }
}

/**
 * Live availability from the owners' panel for a date range. It refreshes while
 * the page is visible; `check` asks again right now (before letting a guest continue).
 */
export function useAvailability(from: string, to: string, enabled = true) {
  const key = enabled && from && to && to > from ? `${from}|${to}` : '';
  const [last, setLast] = useState<{ key: string; result: AvailabilityResult } | null>(null);

  const check = useCallback(async (): Promise<AvailabilityResult> => {
    const result = await fetchAvailability(from, to);
    setLast({ key: `${from}|${to}`, result });
    return result;
  }, [from, to]);

  useEffect(() => {
    if (!key) return;
    let active = true;
    const load = async () => {
      const result = await fetchAvailability(from, to);
      if (active) setLast({ key, result });
    };
    const refresh = () => {
      if (document.visibilityState === 'visible') load();
    };
    load();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [key, from, to]);

  const availability: Availability = !key
    ? { status: 'idle' }
    : last?.key === key
      ? last.result
      : { status: 'loading' };

  return { availability, check };
}
