import { useEffect, useEffectEvent, useState } from 'react';
import { apiRequest } from '../lib/api';

const HEARTBEAT_MS = 60000;

/**
 * Hold the server edit lock on one record while an edit form is open; pass a falsy id to release it.
 * `loadedUpdatedAt` is the updatedAt of the copy the form shows; a newer record is flagged stale instead of editable.
 * `canEdit` is false while another user holds the lock, or after the record changed during a lapsed lock.
 */
export function useEditLock(resource, id, loadedUpdatedAt) {
  const key = resource && id ? `${resource}/${id}` : null;
  const [state, setState] = useState({ key: null, status: 'idle' });
  const outdated = useEffectEvent(updatedAt => Boolean(loadedUpdatedAt && updatedAt) && updatedAt !== loadedUpdatedAt);
  useEffect(() => {
    if (!key) return undefined;
    const path = `/locks/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`;
    let alive = true;
    let timer;
    let held = false;
    let firstUpdatedAt;
    let lastRenew;
    const take = async () => {
      try {
        const { data } = await apiRequest(path, { method: 'POST', body: {} });
        if (!alive) return;
        // A renew after a gap longer than the lock means the lock lapsed; a changed updatedAt means someone saved meanwhile.
        const lapsed = held && Date.now() - lastRenew > data.ttlSeconds * 1000;
        if (!held && outdated(data.updatedAt)) {
          apiRequest(path, { method: 'DELETE', body: {} }).catch(() => {});
          setState({ key, status: 'stale' });
          return;
        }
        if (lapsed && String(data.updatedAt) !== String(firstUpdatedAt)) {
          setState({ key, status: 'stale' });
          return;
        }
        if (!held) firstUpdatedAt = data.updatedAt;
        held = true;
        lastRenew = Date.now();
        setState({ key, status: 'held', freeAt: lastRenew + (new Date(data.expiresAt) - new Date(data.serverNow)) });
        timer = setTimeout(take, HEARTBEAT_MS);
      } catch (error) {
        if (!alive) return;
        if (error.code === 'RECORD_LOCKED') {
          held = false;
          const seconds = error.details?.remainingSeconds ?? 60;
          // Count down from the server's remaining time, not its clock, so client clock skew cannot break it.
          setState({ key, status: 'locked', holder: error.details?.lockedBy?.name ?? 'Another user', freeAt: Date.now() + seconds * 1000 });
          timer = setTimeout(take, seconds * 1000 + 500);
          return;
        }
        // Lock service unreachable: stay editable; the server still refuses a save another user has locked.
        setState({ key, status: 'error', message: error.message });
        // Network and server failures pass; a refusal (4xx) would only repeat.
        if (!error.status || error.status >= 500 || error.status === 429) timer = setTimeout(take, HEARTBEAT_MS);
      }
    };
    take();
    return () => {
      alive = false;
      clearTimeout(timer);
      // shortcut: lock not released on tab close, freed by TTL; add a keepalive option to apiRequest if 5 min waits become a complaint.
      if (held) apiRequest(path, { method: 'DELETE', body: {} }).catch(() => {});
    };
  }, [key, resource, id]);
  // State from a previous record never leaks into the next one: until this record answers, it is acquiring.
  const current = !key ? { status: 'idle' } : state.key === key ? state : { status: 'acquiring' };
  return { ...current, canEdit: ['idle', 'held', 'error'].includes(current.status) };
}
