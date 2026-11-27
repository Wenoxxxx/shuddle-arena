import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => ({ dashboard: vi.fn(), tournament: vi.fn() }));
const current = vi.hoisted(() => ({ value: null }));

vi.mock('../../lib/api', () => ({ reportsApi: api }));
vi.mock('../../app/current-tournament', () => ({ useCurrentTournament: () => current.value }));

import Dashboard from './Dashboard';

const counts = { registrationsAwaiting: 2, paymentsToVerify: 1, refundsPending: 0, refundsPendingAmount: 0, withdrawalRequests: 0, scheduleConflicts: 0, liveMatches: 0 };

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  current.value = { tournament: { id: 't1', name: 'TEST DATA - Metro Open', status: 'open' }, loading: false, error: '' };
  api.dashboard.mockResolvedValue({ data: { counts, conflicts: [], today: [], tournaments: [] } });
  api.tournament.mockResolvedValue({ data: {
    totals: { collected: 1500, net: 1200, matches: 10, matchesScheduled: 6, matchesCompleted: 3, categoriesCompleted: 1 },
    categories: [
      { label: "Men's Singles", paid: 3, toVerify: 1, unpaid: 2 },
      { label: "Women's Doubles", paid: 1, toVerify: 0, unpaid: 1 },
    ],
  } });
});

describe('organizer dashboard', () => {
  it('sums payment status across categories and shows tournament progress', async () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(await screen.findByText('₱1,500')).toBeTruthy();
    expect(screen.getByText('₱1,200')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Matches scheduled' }).getAttribute('aria-valuenow')).toBe('6');
    expect(screen.getByRole('progressbar', { name: 'Categories finished' }).getAttribute('aria-valuemax')).toBe('2');
    // 8 entries: 4 paid, 1 to verify, 3 unpaid. The donut has a legend; the category chart's filter tabs carry the counts.
    expect(screen.getByText('8')).toBeTruthy();
    const legends = screen.getAllByRole('list').filter(list => within(list).queryByText('To verify'));
    expect(legends.length).toBe(1);
    expect(within(legends[0]).getByText('Paid').nextSibling.textContent).toBe('4');
    expect(within(legends[0]).getByText('Unpaid').nextSibling.textContent).toBe('3');
    expect(screen.getByText('Paid · 4')).toBeTruthy();
    expect(screen.getByText('To verify · 1')).toBeTruthy();
    expect(screen.getByText('Unpaid · 3')).toBeTruthy();
  });

  it('skips the report when there is no current tournament', async () => {
    current.value = { tournament: null, loading: false, error: '' };
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(await screen.findByText('No current tournament')).toBeTruthy();
    expect(api.tournament).not.toHaveBeenCalled();
  });

  it('shows the current tournament switcher with the tournament name, not its id', async () => {
    current.value = {
      tournament: { id: 't1', name: 'TEST DATA - Metro Open', status: 'open' },
      tournaments: [{ _id: 't1', name: 'TEST DATA - Metro Open' }, { _id: 't2', name: 'TEST DATA - City Cup' }],
      loading: false, error: '', setCurrent: vi.fn(),
    };
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    const picker = await screen.findByRole('combobox', { name: 'Current tournament' });
    expect(picker.textContent).toContain('TEST DATA - Metro Open');
    expect(picker.textContent).not.toContain('t1');
  });
});
