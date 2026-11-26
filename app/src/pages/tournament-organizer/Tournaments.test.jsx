import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => ({ mine: vi.fn(), create: vi.fn(), close: vi.fn() }));

vi.mock('../../lib/api', () => ({ tournamentApi: api, registrationApi: {} }));
vi.mock('../../app/auth', () => ({ useAuth: () => ({ currentUser: { organizerSport: 'badminton', organizerSportChosen: true } }) }));
vi.mock('../../app/current-tournament', () => ({ useCurrentTournament: () => ({ setCurrent: vi.fn().mockResolvedValue() }) }));
vi.mock('./TournamentEditionPicker', () => ({ default: () => null }));
vi.mock('./TournamentStatusActions', () => ({ default: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import TournamentsPage from './Tournaments';

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  api.mine.mockResolvedValue({ data: [] });
  api.create.mockResolvedValue({ data: null });
});

async function openCreate() {
  render(<MemoryRouter><TournamentsPage /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: /Create tournament/ }));
}

describe('tournament creation steps', () => {
  it('walks through each step and only creates on the last one', async () => {
    await openCreate();
    expect(screen.getByRole('heading', { name: 'Basics' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Tournament name/), { target: { value: 'TEST DATA - Metro Open' } });

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('heading', { name: 'Dates' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('heading', { name: 'Payment' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('heading', { name: 'Contact & review' })).toBeTruthy();
    expect(api.create).not.toHaveBeenCalled();

    // The review lists what publishing still needs, without blocking the draft.
    expect(screen.getByText(/Before you can publish, add: Venue/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create tournament' }));
    await vi.waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    expect(api.create.mock.calls[0][0]).toMatchObject({ name: 'TEST DATA - Metro Open' });
  });

  it('keeps entered values when going back, and lets visited steps be reopened', async () => {
    await openCreate();
    fireEvent.change(screen.getByLabelText(/Tournament name/), { target: { value: 'TEST DATA - Cup' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText(/Tournament name/).value).toBe('TEST DATA - Cup');

    fireEvent.click(screen.getByRole('button', { name: /Go to step 2: Dates/ }));
    expect(screen.getByRole('heading', { name: 'Dates' })).toBeTruthy();
    // Steps not reached yet are not offered as shortcuts.
    expect(screen.queryByRole('button', { name: /Go to step 4/ })).toBeNull();
  });
});

describe('tournament details', () => {
  it('draws the timeline, flags registration that closes after play starts, and lists what publishing needs', async () => {
    api.mine.mockResolvedValue({ data: [{
      _id: 't1', name: 'TEST DATA - Late Reg Cup', status: 'draft', sport: 'pickleball',
      startsAt: '2026-12-09T01:00:00.000Z', endsAt: '2026-12-17T01:00:00.000Z',
      registrationOpensAt: '2027-01-08T01:00:00.000Z', registrationClosesAt: '2027-01-09T01:00:00.000Z',
      contactPerson: { name: 'Test Organizer', phone: '+63 900 000 0000', email: 'organizer@example.test' },
    }] });
    render(<MemoryRouter><TournamentsPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage' }));

    expect(screen.getByRole('heading', { name: 'TEST DATA - Late Reg Cup' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/after play starts/);
    expect(screen.getByText(/To publish, add a venue/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /organizer@example.test/ }).getAttribute('href')).toBe('mailto:organizer@example.test');
    expect(screen.getByRole('link', { name: /63 900/ }).getAttribute('href')).toBe('tel:+639000000000');
  });
});

describe('closing registration', () => {
  const openTournament = { _id: 't2', name: 'TEST DATA - Open Cup', status: 'open', sport: 'badminton' };
  beforeEach(() => {
    api.mine.mockResolvedValue({ data: [openTournament] });
    api.close.mockResolvedValue({ data: { ...openTournament, status: 'closed' } });
  });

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
