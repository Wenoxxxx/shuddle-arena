import { useEffect, useRef, useState } from 'react';
import { liveScoreApi } from '../lib/api';

/**
 * Live score subscription over server-sent events. Replaces polling:
 * the server pushes the fresh match snapshot on every umpire action.
 * `params` is { match: [...] } for one match or { tournament: [...] } for lists;
 * null disables the stream. `onScore` receives each match payload.
 */
export function useLiveScore(params, onScore) {
  const [state, setState] = useState({ key: null, connected: false, failed: false });
  const key = params ? JSON.stringify(params) : null;
  const callback = useRef(onScore);
  useEffect(() => {
    callback.current = onScore;
  });

  useEffect(() => {
    if (!key) return undefined;
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(JSON.parse(key))) {
      for (const item of Array.isArray(value) ? value : [value]) query.append(name, item);
    }
    const source = new EventSource(liveScoreApi.streamUrl(query));
    source.onopen = () => setState({ key, connected: true, failed: false });
    source.onerror = () => setState({ key, connected: false, failed: true });
    const onMessage = event => {
      try {
        const data = JSON.parse(event.data);
        if (data?.id) callback.current?.(data);
      } catch {
        // Ignore keep-alive comments and partial frames.
      }
    };
    source.addEventListener('score', onMessage);
    return () => source.close();
  }, [key]);

  if (!key || state.key !== key) return { connected: false, failed: false };
  return { connected: state.connected, failed: state.failed };
}
