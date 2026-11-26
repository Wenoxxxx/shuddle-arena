import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// Own file so the real confirm dialog is used (other organizer page tests auto-accept confirms).
const api = vi.hoisted(() => ({ mine: vi.fn(), close: vi.fn() }));

vi.mock('../../lib/api', () => ({ tournamentApi: api, registrationApi: {} }));
vi.mock('../../app/auth', () => ({ useAuth: () => ({ currentUser: { organizerSport: 'badminton', organizerSportChosen: true } }) }));
vi.mock('../../app/current-tournament', () => ({ useCurrentTournament: () => ({ setCurrent: vi.fn().mockResolvedValue() }) }));
vi.mock('./TournamentEditionPicker', () => ({ default: () => null }));
vi.mock('./TournamentStatusActions', () => ({ default: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import TournamentsPage from './Tournaments';

const openTournament = { _id: 't2', name: 'TEST DATA - Open Cup', status: 'open', sport: 'badminton' };

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  api.mine.mockResolvedValue({ data: [openTournament] });
  api.close.mockResolvedValue({ data: { ...openTournament, status: 'closed' } });
});

describe('closing registration', () => {
  it('asks twice before closing from the tournament page', async () => {
    render(<MemoryRouter><TournamentsPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close registration' }));

    expect(await screen.findByText('Close registration?')).toBeTruthy();
    expect(screen.getByText(/TEST DATA - Open Cup will stop taking new entries/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Are you sure?')).toBeTruthy();
    expect(api.close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, close registration' }));
    await vi.waitFor(() => expect(api.close).toHaveBeenCalledWith('t2'));
  });

  it('does not close when either confirmation is declined', async () => {
    render(<MemoryRouter><TournamentsPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Close reg.' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Keep' }));
    await vi.waitFor(() => expect(screen.queryByText('Close registration?')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Close reg.' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    await screen.findByText('Are you sure?');
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    await vi.waitFor(() => expect(screen.queryByText('Are you sure?')).toBeNull());
    expect(api.close).not.toHaveBeenCalled();
  });
});
