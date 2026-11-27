import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => ({
  tournamentList: vi.fn(),
  schedulePlayer: vi.fn(),
}));

vi.mock('../../lib/api', () => ({
  tournamentApi: { list: api.tournamentList },
  schedulingApi: { player: api.schedulePlayer },
}));

import MatchesPage from './MyMatches';

const match = {
  id: 'm1', scheduledAt: '2028-05-01T02:00:00.000Z', court: 'Court 1', status: 'scheduled',
  round: 'Semifinal 1', matchNumber: 'SF1', group: null, gamesPerMatch: 1,
  mySide: 0, winnerSide: null, scores: [], outcomeType: null, categoryId: 'c1',
  sides: [
    { names: ['Mine Player'], rosterNames: ['PLAYER, Mine'], team: 'Club A' },
    { names: ['Other Player'], rosterNames: ['PLAYER, Other'], team: 'Club B' },
  ],
};

const schedule = {
  days: [
    { date: '2028-05-01', label: 'Day 1 - May 1' },
    { date: '2028-05-02', label: 'Day 2 - May 2' },
  ],
  hasEntry: true,
  unscheduledCount: 0,
  filters: {
    categories: [{ id: 'c1', name: "Men's Singles" }],
    courts: [{ id: 'court1', name: 'Court 1' }],
  },
  data: [match],
  meta: { page: 1, limit: 20, total: 1 },
};

beforeEach(() => {
  vi.clearAllMocks();
  api.tournamentList.mockResolvedValue({ data: [{ _id: 't1', name: 'Matches Cup', schedulePublishedAt: '2028-04-01T00:00:00.000Z' }] });
  api.schedulePlayer.mockResolvedValue(schedule);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('player Matches page', () => {
  it('renders day tabs without a TBA tab, and checks My matches when the player has an entry', async () => {
    render(<MemoryRouter><MatchesPage /></MemoryRouter>);
    expect(await screen.findByRole('tab', { name: 'Day 1 - May 1' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: /To be announced/i })).toBeNull();
    expect(screen.getByRole('checkbox', { name: /My matches/ }).checked).toBe(true);
    expect(await screen.findByText('PLAYER, Mine')).toBeTruthy();
    // The first load has no My matches filter; once it reports an entry the page reloads with mine=true. Both
    // replies list the same match, so the text above can appear before that reload is sent: wait for it.
    await vi.waitFor(() => expect(api.schedulePlayer.mock.calls.some(call => call[1].mine === 'true')).toBe(true));
    const calls = api.schedulePlayer.mock.calls.map(call => call[1]);
    expect(calls.some(query => query.date === '2028-05-01')).toBe(true);
    expect(calls.every(query => !('tba' in query))).toBe(true);
  });

  it('keeps the same match card mounted and updates its score during a background refresh', async () => {
    let poll;
    const setInterval = window.setInterval.bind(window);
    vi.spyOn(window, 'setInterval').mockImplementation((callback, delay, ...args) => {
      if (delay === 5000) poll = callback;
      return setInterval(callback, delay, ...args);
    });
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    render(<MemoryRouter><MatchesPage /></MemoryRouter>);
    await waitFor(() => expect(api.schedulePlayer).toHaveBeenLastCalledWith('t1', expect.objectContaining({ date: '2028-05-01', mine: 'true' })));
    const card = await screen.findByRole('article');
    let finishRefresh;
    api.schedulePlayer.mockImplementationOnce(() => new Promise(resolve => { finishRefresh = resolve; }));
    await act(async () => { poll(); });
    expect(screen.getByRole('article')).toBe(card);
    expect(screen.queryByText('Loading matches…')).toBeNull();
    await act(async () => {
      finishRefresh({ ...schedule, data: [{ ...match, status: 'live', scores: [{ a: 4, b: 2 }] }] });
    });
    expect(screen.getByRole('article')).toBe(card);
    expect(screen.getByText('4')).toBeTruthy();
    api.schedulePlayer.mockRejectedValueOnce(new Error('Network interrupted'));
    await act(async () => { poll(); });
    expect(screen.getByRole('article')).toBe(card);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('unchecking My matches reloads without the filter and paginates', async () => {
    api.schedulePlayer.mockResolvedValue({ ...schedule, data: [], meta: { page: 1, limit: 20, total: 25 } });
    render(<MemoryRouter><MatchesPage /></MemoryRouter>);
    expect(await screen.findByText('No matches for these filters.')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /My matches/ }));
    await screen.findByText('No matches for these filters.');
    const queries = api.schedulePlayer.mock.calls.map(call => call[1]);
    expect(queries.some(query => !('mine' in query))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('No matches for these filters.')).toBeTruthy();
    expect(api.schedulePlayer.mock.calls.at(-1)[1].page).toBe(2);
  });
});
