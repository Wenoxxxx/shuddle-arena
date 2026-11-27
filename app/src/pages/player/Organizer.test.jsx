import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(), refresh: vi.fn(), navigate: vi.fn(), user: null,
  verificationStatus: () => Promise.resolve({ data: { status: 'verified', tournamentPlayerId: 'TP-TEST' } }),
}));

vi.mock('../../lib/api', () => ({
  apiRequest: mocks.apiRequest,
  verificationApi: { status: () => mocks.verificationStatus() },
}));
vi.mock('../../app/auth', () => ({ useAuth: () => ({ currentUser: mocks.user, refresh: mocks.refresh }) }));
vi.mock('react-router-dom', async importOriginal => ({ ...await importOriginal(), useNavigate: () => mocks.navigate }));

import OrganizerPage from './Organizer';

const player = { id: 'p1', roles: ['player'], organizerSport: null };
const requests = list => mocks.apiRequest.mockResolvedValue({ data: list });
const renderPage = () => render(<MemoryRouter><OrganizerPage /></MemoryRouter>);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user = player;
  mocks.refresh.mockResolvedValue(null);
});
afterEach(cleanup);

describe('player organizer page', () => {
  it('shows the newest request as approved, reloads the identity and links to the dashboard', async () => {
    requests([
      { _id: 'old', status: 'rejected', sport: 'badminton', createdAt: '2026-11-01T00:00:00Z' },
      { _id: 'new', status: 'approved', sport: 'pickleball', createdAt: '2026-11-10T00:00:00Z' },
    ]);
    renderPage();

    expect(await screen.findByText('Approved')).toBeTruthy();
    expect(screen.getByText(/pickleball organizer/)).toBeTruthy();
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'Go to organizer dashboard' }));
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/organizer/dashboard'));
  });

  it('keeps showing a pending request after a reload', async () => {
    requests([{ _id: 'r1', status: 'pending', sport: 'pickleball', createdAt: '2026-11-10T00:00:00Z' }]);
    renderPage();

    expect(await screen.findByText('Pending review')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Request approval' })).toBeNull();
  });

  it('lets a rejected player send a new request', async () => {
    requests([{ _id: 'r1', status: 'rejected', sport: 'badminton', rejectionReason: 'Add your club details', createdAt: '2026-11-10T00:00:00Z' }]);
    renderPage();

    expect(await screen.findByText('Rejected')).toBeTruthy();
    expect(screen.getByText('Reason: Add your club details')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Request approval' })).toBeTruthy();
  });

  it('shows organizers their sport without needing a request', async () => {
    mocks.user = { id: 'p1', roles: ['player', 'tournament_organizer'], organizerSport: 'badminton' };
    requests([]);
    renderPage();

    expect(await screen.findByText('Approved')).toBeTruthy();
    expect(screen.getByText(/badminton organizer/)).toBeTruthy();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('asks an organizer with no saved sport to choose one and saves it', async () => {
    mocks.user = { id: 'p1', roles: ['player', 'tournament_organizer'], organizerSport: 'badminton', organizerSportChosen: false };
    requests([]);
    renderPage();

    const save = await screen.findByRole('button', { name: 'Save sport' });
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Pickleball'));
    fireEvent.click(save);

    await waitFor(() => expect(mocks.apiRequest).toHaveBeenCalledWith('/organizer/sport', { method: 'PATCH', body: { sport: 'pickleball' } }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
  });

  it('redeems a pasted six-digit code and shows a failed redeem', async () => {
    requests([]);
    renderPage();
    const submit = screen.getByRole('button', { name: 'Redeem code' });
    expect(submit.disabled).toBe(true);
    fireEvent.paste(screen.getByLabelText('Invite code'), { clipboardData: { getData: () => '482 916' } });
    expect(submit.disabled).toBe(false);

    mocks.apiRequest.mockRejectedValueOnce(new Error('Invite expired'));
    fireEvent.click(submit);
    fireEvent.click(await screen.findByRole('button', { name: 'Redeem code' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Invite expired');
    await waitFor(() => expect(submit.disabled).toBe(false));

    fireEvent.click(submit);
    fireEvent.click(await screen.findByRole('button', { name: 'Redeem code' }));
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/organizer/dashboard', { replace: true }));
    expect(mocks.apiRequest).toHaveBeenLastCalledWith('/invites/redeem', { method: 'POST', body: { code: '482916' } });
  });
});
