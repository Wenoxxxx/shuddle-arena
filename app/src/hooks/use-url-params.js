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
 * undo (opening a detail view), and `{ state }` sets that entry's history state. A push only takes effect as the
 * first update of an event; later updates in the same event refine the entry it created.
 */
export function useUrlParams(defaults) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const values = useMemo(() => read(params, defaults), [params, defaults]);
  const pending = useRef(null);

  const update = useCallback((patch, { push = false, state } = {}) => {
    // Several updates in one event (a filter, then the page reset) would each start from the URL this render saw,
    // and the last would win. The first one navigates right away; later ones in the same event build on its result
    // and rewrite that same entry, so nothing is lost and the view still changes within the event.
    const batch = pending.current;
    if (batch) {
      apply(batch.params, patch, defaults);
      if (state !== undefined) batch.state = state;
      setParams(new URLSearchParams(batch.params), { replace: true, state: batch.state });
      return;
    }
    const next = new URLSearchParams(params);
    apply(next, patch, defaults);
    // A replaced entry keeps its history state (in-page step markers); a pushed one starts from `state`.
    const entryState = state !== undefined ? state : push ? undefined : location.state;
    pending.current = { params: next, state: entryState };
    queueMicrotask(() => { pending.current = null; });
    setParams(new URLSearchParams(next), { replace: !push, state: entryState });
  }, [params, setParams, defaults, location.state]);

  return [values, update];
}
