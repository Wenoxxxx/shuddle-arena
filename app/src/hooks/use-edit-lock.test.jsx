import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen } from '@testing-library/react';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', () => ({ apiRequest }));

import { useEditLock } from './use-edit-lock';
import EditLockNotice from '../components/shared/EditLockNotice';

const granted = updatedAt => ({ data: { expiresAt: '2026-01-01T00:05:00Z', serverNow: '2026-01-01T00:00:00Z', ttlSeconds: 300, updatedAt } });
const lockedError = seconds => Object.assign(new Error('Ana User is editing this record'), {
  code: 'RECORD_LOCKED', details: { lockedBy: { id: 'u1', name: 'Ana User' }, remainingSeconds: seconds },
});
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  vi.useFakeTimers();
  apiRequest.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('useEditLock', () => {
  it('takes the lock, renews it every minute, and releases it on unmount', async () => {
    apiRequest.mockResolvedValue(granted('t1'));
    const { result, unmount } = renderHook(() => useEditLock('court', 'c1'));
    await flush();
    expect(result.current.status).toBe('held');
    expect(result.current.canEdit).toBe(true);
    expect(apiRequest).toHaveBeenCalledWith('/locks/court/c1', { method: 'POST', body: {} });
    await act(async () => { vi.advanceTimersByTime(60000); });
    await flush();
    expect(apiRequest).toHaveBeenCalledTimes(2);
    unmount();
    expect(apiRequest).toHaveBeenLastCalledWith('/locks/court/c1', { method: 'DELETE', body: {} });
  });

  it('blocks editing while another user holds the lock and retries when it frees', async () => {
    apiRequest.mockRejectedValueOnce(lockedError(30)).mockResolvedValue(granted('t1'));
    const { result } = renderHook(() => useEditLock('court', 'c1'));
    await flush();
    expect(result.current).toMatchObject({ status: 'locked', holder: 'Ana User', canEdit: false });
    await act(async () => { vi.advanceTimersByTime(30500); });
    await flush();
    expect(result.current.status).toBe('held');
  });

  it('flags the record stale when the lock lapsed and someone saved meanwhile', async () => {
    apiRequest.mockResolvedValueOnce(granted('t1')).mockResolvedValue(granted('t2'));
    const { result } = renderHook(() => useEditLock('court', 'c1'));
    await flush();
    // A sleeping tab: the heartbeat fires long after the five-minute lock lapsed.
    vi.setSystemTime(Date.now() + 10 * 60000);
    await act(async () => { vi.advanceTimersByTime(60000); });
    await flush();
    expect(result.current).toMatchObject({ status: 'stale', canEdit: false });
  });

  it('flags a form loaded before the latest save and frees its lock', async () => {
    apiRequest.mockResolvedValue(granted('t2'));
    const { result } = renderHook(() => useEditLock('court', 'c1', 't1'));
    await flush();
    expect(result.current).toMatchObject({ status: 'stale', canEdit: false });
    expect(apiRequest).toHaveBeenLastCalledWith('/locks/court/c1', { method: 'DELETE', body: {} });
  });

  it('keeps renewing after a network failure', async () => {
    apiRequest.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(granted('t1'));
    const { result } = renderHook(() => useEditLock('court', 'c1', 't1'));
    await flush();
    expect(result.current.status).toBe('error');
    await act(async () => { vi.advanceTimersByTime(60000); });
    await flush();
    expect(result.current.status).toBe('held');
  });

  it('stays idle and editable without a record id', () => {
    const { result } = renderHook(() => useEditLock('court', null));
    expect(result.current).toMatchObject({ status: 'idle', canEdit: true });
    expect(apiRequest).not.toHaveBeenCalled();
  });
});

describe('EditLockNotice', () => {
  it('shows the holder and a ticking m:ss countdown', () => {
    render(<EditLockNotice lock={{ status: 'locked', holder: 'Ana User', freeAt: Date.now() + 95000 }} />);
    expect(screen.getByRole('status').textContent).toBe('Ana User is editing this record. You can edit it in 1:35.');
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.getByRole('status').textContent).toContain('1:30');
  });
});
