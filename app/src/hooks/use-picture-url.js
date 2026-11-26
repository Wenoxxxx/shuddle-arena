import { useEffect, useSyncExternalStore } from 'react';
import { profileApi } from '../lib/api';

// Matches the signed link lifetime, so a cached picture does not outlive lost access for long.
const PICTURE_TTL_MS = 5 * 60_000;
// Keeps a failed or rate-limited read from being repeated by every avatar that mounts.
const ERROR_TTL_MS = 30_000;
// A slow picture must not hold a page back.
const PREFETCH_WAIT_MS = 1500;
const EMPTY = { url: '', error: '', loading: false };
const PENDING = { url: '', error: '', loading: true };
const cache = new Map();
const listeners = new Set();
let viewer = '';

const keyOf = (subjectId, size, entryId = '') => `${subjectId}|${size}|${entryId}`;
const notify = () => listeners.forEach(listener => listener());
const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener); };
const release = url => { if (url?.startsWith('blob:')) URL.revokeObjectURL(url); };

function load(subjectId, size, entryId, force = false) {
  const key = keyOf(subjectId, size, entryId);
  const previous = cache.get(key);
  if (previous && !force && (previous.promise || previous.expires > Date.now())) return previous.promise ?? Promise.resolve();
  // The old picture stays up while its replacement loads.
  const pending = { subjectId, size, entryId, url: previous?.url ?? '', error: '', loading: !previous?.url };
  const settle = (url, error, ttl) => {
    // A newer load or another account took over while this one was in flight.
    if (cache.get(key) !== pending) { release(url); return; }
    cache.set(key, { subjectId, size, entryId, url, error, loading: false, expires: Date.now() + ttl });
    if (pending.url !== url) release(pending.url);
    notify();
  };
  pending.promise = profileApi.pictureUrl(subjectId, size, entryId)
    .then(url => settle(url, '', PICTURE_TTL_MS), failure => settle('', failure.message, ERROR_TTL_MS));
  cache.set(key, pending);
  notify();
  return pending.promise;
}

/** Load pictures before showing the screen that needs them; never rejects and waits a limited time. `force` skips the cache. */
export function prefetchPictures(subjectIds, { size = 'thumb', entryId, force = false } = {}) {
  let timer;
  const loads = Promise.all(subjectIds.filter(Boolean).map(id => load(id, size, entryId, force)));
  const timeout = new Promise(resolve => { timer = setTimeout(resolve, PREFETCH_WAIT_MS); });
  return Promise.race([loads, timeout]).finally(() => clearTimeout(timer));
}

/** Reload every cached size of a subject's picture after it changed. */
export function refreshPictures(subjectId) {
  return Promise.all([...cache.values()].filter(item => item.subjectId === subjectId)
    .map(item => load(subjectId, item.size, item.entryId, true)));
}

/** Drop all pictures when the signed-in account changes, so none leak to the next one. */
export function setPictureViewer(userId = '') {
  if (userId === viewer) return;
  viewer = userId;
  cache.forEach(item => release(item.url));
  cache.clear();
  notify();
}

/**
 * Cached profile picture, shared by every avatar of the same subject.
 * @param {string} subjectId - Owner of the picture.
 * @param {{size?: 'thumb' | 'full', entryId?: string}} options - Picture size and registration scope.
 * @returns {{url: string, error: string, loading: boolean, key: object}} The URL (empty when there is no picture), failure message, first-load flag and a key that changes on every load.
 */
export function usePictureUrl(subjectId, { size = 'thumb', entryId } = {}) {
  const key = keyOf(subjectId, size, entryId);
  const entry = useSyncExternalStore(subscribe, () => cache.get(key)) ?? (subjectId ? PENDING : EMPTY);
  useEffect(() => { if (subjectId) void load(subjectId, size, entryId); }, [subjectId, size, entryId]);
  return { url: entry.url, error: entry.error, loading: entry.loading, key: entry };
}
