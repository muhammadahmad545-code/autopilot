import { useEffect, useState } from 'react';
import { duration } from './describe';

/** Re-renders every `intervalMs` so countdowns stay current. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function countdown(ms: number): string {
  if (ms <= 0) return 'now';
  const m = Math.round(ms / 60_000);
  if (m < 24 * 60) return `in ${duration(m)}`;
  const days = Math.round(m / (24 * 60));
  return `in ${days} day${days === 1 ? '' : 's'}`;
}
