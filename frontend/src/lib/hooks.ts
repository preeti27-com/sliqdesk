import { useEffect, useState } from 'react';

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · SliqDesk`;
  }, [title]);
}

/** Current time, updated every second while `active`. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}
