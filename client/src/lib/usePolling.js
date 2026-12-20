import { useEffect, useRef } from 'react';

/**
 * Calls `fn` every `ms` milliseconds while the page is visible, and once straight away when the
 * page becomes visible again after being hidden for longer than `ms`.
 * Pass `{ whileHidden: true }` to keep polling in a background tab (e.g. store owners waiting for
 * new orders — browsers may slow it to about once a minute).
 */
export default function usePolling(fn, ms, enabled = true, { whileHidden = false } = {}) {
  const saved = useRef(fn);
  saved.current = fn;
  useEffect(() => {
    if (!enabled) return undefined;
    let last = Date.now();
    const run = () => { last = Date.now(); saved.current(); };
    const id = setInterval(() => { if (whileHidden || !document.hidden) run(); }, ms);
    const onVisible = () => { if (!document.hidden && Date.now() - last >= ms) run(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [ms, enabled, whileHidden]);
}
