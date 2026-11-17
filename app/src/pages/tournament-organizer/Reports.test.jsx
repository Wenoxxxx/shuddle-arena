import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const api = vi.hoisted(() => ({
  dashboard: vi.fn(),
  tournament: vi.fn(),
  exportUrl: vi.fn(),
}));

vi.mock('../../lib/api', () => ({ reportsApi: api }));

import ReportsPage from './Reports';

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/organizer/reports?tournament=t1']}>
      <Routes><Route path="/organizer/reports" element={<ReportsPage />} /></Routes>
    </MemoryRouter>,
  );
}

const report = {
  tournament: { id: 't1', name: 'TEST DATA - Cup', status: 'ongoing' },
  categories: [{
    id: 'c1', label: "Men's Singles", registrations: { active: 2, approved: 1 },
    paid: 2, toVerify: 0, unpaid: 1, net: 900,
    refunds: { pending: 0, refunded: 1, denied: 0 },
    matches: { total: 4, scheduled: 4, completed: 2 }, completed: false,
  }],
  totals: {
    net: 900, collected: 1000, refunded: 100, paid: 2, unpaid: 1,
    matches: 4, matchesScheduled: 4, matchesCompleted: 2, categoriesCompleted: 0,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  api.dashboard.mockResolvedValue({ data: { tournaments: [{ id: 't1', name: 'TEST DATA - Cup' }] } });
  api.tournament.mockResolvedValue({ data: report });
  api.exportUrl.mockReturnValue('/api/test.csv');
});

describe('organizer reports', () => {
  it('shows live category totals and export actions', async () => {
    renderPage();
    expect((await screen.findAllByText('₱900')).length).toBe(2);
    expect(screen.getByText("Men's Singles")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Masterlist CSV' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Payments CSV' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Results CSV' })).toBeTruthy();
  });

  it('shows retry after dashboard failure', async () => {
    api.dashboard.mockRejectedValueOnce(new Error('API unavailable'));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect((await screen.findAllByText('₱900')).length).toBe(2);
  });
});
