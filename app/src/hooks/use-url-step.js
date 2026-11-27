import { useCallback, useState } from 'react';
import { useInRouterContext, useLocation, useNavigate, useSearchParams } from 'react-router-dom';

/**
 * History state for a pushed in-page step (tab, form, dialog). Counting the steps lets a page's own
 * "back to list" button jump past all of them at once with navigate(-(depth + 1)).
 */
export function inPageStepState(state, extra = {}) {
  return { ...state, ...extra, inPageDepth: (state?.inPageDepth ?? 0) + 1 };
}

/**
 * A step inside a page (an edit form, an inline panel) kept in the `key` search param, so Back closes it,
 * Forward reopens it, and refresh or a shared link restores it.
 * Returns [value, open(next), close()]; value is '' when no step is open.
 */
export function useUrlStep(key) {
  // Outside a router (components rendered alone in unit tests) the step only lives in state. A mounted component
  // never moves in or out of a router, so choosing once keeps hook order stable.
  // eslint-disable-next-line react-hooks/rules-of-hooks -- see above
  return useInRouterContext() ? useRoutedStep(key) : useLocalStep();
}

function useLocalStep() {
  const [value, setValue] = useState('');
  return [value, setValue, () => setValue('')];
}

function useRoutedStep(key) {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const value = params.get(key) ?? '';
  // Marks entries this page pushed, so closing can pop them instead of stacking a duplicate "closed" entry.
  const pushedHere = location.state?.urlStep === key;

  const go = useCallback((next, replace) => {
    const search = new URLSearchParams(location.search);
    if (next) search.set(key, next);
    else search.delete(key);
    const query = search.toString();
    const rest = { ...location.state };
    delete rest.urlStep;
    const state = !next ? rest : replace ? { ...location.state, urlStep: key } : inPageStepState(location.state, { urlStep: key });
    navigate({ pathname: location.pathname, search: query ? `?${query}` : '', hash: location.hash }, { replace, state });
  }, [key, location, navigate]);

  // Switching from one open step to another replaces it, so a single Back still closes the step.
  const open = useCallback(next => go(next, Boolean(value) && pushedHere), [go, value, pushedHere]);
  // After a direct link or refresh there is nothing of ours to pop, so remove the param in place.
  const close = useCallback(() => {
    if (!value) return;
    if (pushedHere) navigate(-1);
    else go('', true);
  }, [value, pushedHere, navigate, go]);

  return [value, open, close];
}
