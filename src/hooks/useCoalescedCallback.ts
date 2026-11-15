import { useCallback, useEffect, useMemo, useRef } from 'react';

/** Coalesce display refreshes; keep protocol handling outside this callback. */
export function useCoalescedCallback(callback: () => void, delay = 100) {
  const latest = useRef(callback);
  latest.current = callback;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const flush = useCallback(() => { cancel(); latest.current(); }, [cancel]);
  const schedule = useCallback(() => {
    if (timer.current !== null) return;
    timer.current = setTimeout(() => { timer.current = null; latest.current(); }, delay);
  }, [delay]);
  useEffect(() => cancel, [cancel]);
  return useMemo(() => ({ schedule, flush, cancel }), [schedule, flush, cancel]);
}
