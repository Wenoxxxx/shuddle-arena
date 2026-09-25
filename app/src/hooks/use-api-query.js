import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';

/** Load one paginated API resource, aborting requests on unmount or URL changes. */
export function useApiQuery(path) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState({ data: [], meta: null, error: '', loading: true });
  useEffect(() => {
    const controller = new AbortController();
    apiRequest(path, { signal: controller.signal }).then(result => {
      setState({ ...result, error: '', loading: false });
    }).catch(error => {
      if (!controller.signal.aborted) setState({ data: [], meta: null, error: error.message, loading: false });
    });
    return () => controller.abort();
  }, [path, version]);
  const reload = () => { setState(previous => ({ ...previous, loading: true })); setVersion(value => value + 1); };
  return { ...state, reload };
}
