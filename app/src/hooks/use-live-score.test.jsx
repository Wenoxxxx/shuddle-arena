import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useLiveScore } from './use-live-score';

vi.mock('../../lib/api', () => ({
  liveScoreApi: { streamUrl: params => `/api/live/stream?${new URLSearchParams(params)}` },
}));

let instances;

beforeEach(() => {
  instances = [];
  vi.stubGlobal('EventSource', vi.fn(function (url) {
    const instance = {
      url,
      onopen: null,
      onerror: null,
      handlers: {},
      addEventListener: (type, handler) => { instance.handlers[type] = handler; },
      close: vi.fn(),
    };
    instances.push(instance);
    return instance;
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useLiveScore', () => {
  it('opens one stream per params and forwards score snapshots', async () => {
    const onScore = vi.fn();
    const { result, rerender, unmount } = renderHook(
      ({ params }) => ({ ...useLiveScore(params, onScore) }),
      { initialProps: { params: { tournament: ['t1'] } } },
    );
    expect(instances).toHaveLength(1);
    expect(instances[0].url).toBe('/api/live/stream?tournament=t1');

    act(() => { instances[0].onopen?.(); });
    expect(result.current.connected).toBe(true);

    const payload = { id: 'm1', status: 'live' };
    act(() => { instances[0].handlers.score?.({ data: JSON.stringify(payload) }); });
    expect(onScore).toHaveBeenCalledWith(payload);

    rerender({ params: { tournament: ['t1'] } });
    expect(instances).toHaveLength(1);

    rerender({ params: { match: ['m9'] } });
    expect(instances).toHaveLength(2);
    expect(instances[0].close).toHaveBeenCalled();

    unmount();
    expect(instances[1].close).toHaveBeenCalled();
  });

  it('stays idle without params and flags connection errors', () => {
    const { result, rerender } = renderHook(
      ({ params }) => useLiveScore(params, vi.fn()),
      { initialProps: { params: null } },
    );
    expect(instances).toHaveLength(0);
    rerender({ params: { match: ['m1'] } });
    expect(instances).toHaveLength(1);
    act(() => { instances[0].onerror?.(); });
    expect(result.current.failed).toBe(true);
  });
});
