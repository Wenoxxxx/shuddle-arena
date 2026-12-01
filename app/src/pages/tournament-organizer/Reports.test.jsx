import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const api = vi.hoisted(() => ({
  tournament: vi.fn(),
  exportUrl: vi.fn(),
}));
const current = vi.hoisted(() => ({ value: { tournament: null, tournaments: [], loading: false, error: '' } }));

const drive = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock('../../lib/api', () => ({ reportsApi: api, driveApi: { status: () => Promise.resolve({ data: { configured: true, connected: false } }) } }));
vi.mock('../../lib/report-drive', () => ({ saveReportToDrive: drive.save }));
vi.mock('../../app/auth', () => ({ useAuth: () => ({ currentUser: { email: 'org@example.com', profile: { firstName: 'Olive', lastName: 'Cruz' } } }) }));
vi.mock('../../app/current-tournament', () => ({ useCurrentTournament: () => current.value }));

import ReportsPage from './Reports';

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/organizer/reports']}>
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

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  current.value = { tournament: { id: 't1', name: 'TEST DATA - Cup' }, tournaments: [], loading: false, error: '' };
  api.tournament.mockResolvedValue({ data: report });
  api.exportUrl.mockReturnValue('/api/test.csv');
  drive.save.mockResolvedValue({ message: 'Saved to Google Drive and downloaded.' });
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

  it('shows retry after report failure', async () => {
    api.tournament.mockRejectedValueOnce(new Error('API unavailable'));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect((await screen.findAllByText('₱900')).length).toBe(2);
  });

  it('asks for a current tournament when none is selected', async () => {
    current.value = { tournament: null, tournaments: [], loading: false, error: '' };
    renderPage();
    expect(await screen.findByText(/Choose a current tournament/)).toBeTruthy();
    expect(api.tournament).not.toHaveBeenCalled();
  });

  it('downloads a PDF with the same totals and category rows', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Download PDF' }));
    fireEvent.click(screen.getByRole('button', { name: 'Download and save to Drive' }));
    expect(await screen.findByText('Saved to Google Drive and downloaded.')).toBeTruthy();
    const [options, mode] = drive.save.mock.calls[0];
    expect(mode).toEqual({ keepLocal: true });
    expect(options).toMatchObject({ type: 'tournament', title: 'Tournament report', subtitle: 'TEST DATA - Cup', preparedBy: 'Prepared by: Olive Cruz <org@example.com>' });
    expect(options.summary[0]).toEqual({ label: 'Net revenue', value: 'PHP 900' });
    expect(options.tables[0].rows[0]).toEqual(["Men's Singles", '3', '2 / 0 / 1', 'PHP 900', '0 / 1 / 0', '4/4', '2/4']);
  });
});
