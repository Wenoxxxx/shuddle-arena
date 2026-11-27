import { useCallback, useMemo, useRef } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';

function read(params, defaults) {
  const values = {};
  for (const [key, fallback] of Object.entries(defaults)) {
    const raw = params.get(key);
    if (raw === null) values[key] = fallback;
    else if (typeof fallback === 'number') values[key] = Number.isFinite(Number(raw)) ? Number(raw) : fallback;
    else values[key] = raw;
  }
  return values;
}

function apply(params, patch, defaults) {
  const resolved = typeof patch === 'function' ? patch(read(params, defaults)) : patch;
  for (const [key, value] of Object.entries(resolved)) {
    if (value === undefined || value === null || value === '' || value === defaults[key]) params.delete(key);
    else params.set(key, String(value));
  }
}

/**
 * List filters kept in the URL, so Back, refresh and shared links restore them.
 * `defaults` must be a constant declared outside the component; values equal to their default are left out
 * of the URL. Filter changes replace the history entry; `{ push: true }` adds one, for changes Back should
 * undo (opening a detail view), and `{ state }` sets that entry's history state.
 */
export function useUrlParams(defaults) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const values = useMemo(() => read(params, defaults), [params, defaults]);
  const pending = useRef(null);

  const update = useCallback((patch, { push = false, state } = {}) => {
    // Several updates in one event (a filter, then the page reset) would each start from the same URL and the
    // last would win, so they are queued and written as one navigation after the handler finishes.
    if (pending.current) {
      pending.current.patches.push(patch);
      pending.current.push ||= push;
      if (state !== undefined) pending.current.state = state;
      return;
    }
    pending.current = { patches: [patch], push, state };
    queueMicrotask(() => {
      const batch = pending.current;
      pending.current = null;
      setParams(current => {
        const next = new URLSearchParams(current);
        for (const item of batch.patches) apply(next, item, defaults);
        return next;
      // A replaced entry keeps its history state (in-page step markers); a pushed one starts from `state`.
      }, { replace: !batch.push, state: batch.state !== undefined ? batch.state : batch.push ? undefined : location.state });
    });
  }, [setParams, defaults, location.state]);

  return [values, update];
}
