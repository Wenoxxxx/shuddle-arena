import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => ({ mine: vi.fn(), create: vi.fn(), archive: vi.fn(), organizers: vi.fn(), revokeOrganizer: vi.fn() }));

vi.mock('../../lib/api', () => ({ tournamentApi: api, registrationApi: {} }));
vi.mock('../../app/auth', () => ({ useAuth: () => ({ currentUser: { organizerSport: 'badminton', organizerSportChosen: true } }) }));
vi.mock('../../app/current-tournament', () => ({ useCurrentTournament: () => ({ setCurrent: vi.fn().mockResolvedValue() }) }));
vi.mock('./TournamentEditionPicker', () => ({ default: () => null }));
vi.mock('./TournamentStatusActions', () => ({ default: () => null }));
// Auto-accept confirm dialogs so tests reach the action behind them.
vi.mock('../../hooks/use-confirm', () => ({ useConfirm: () => [() => Promise.resolve(true), null] }));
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
  // The view is read from the URL, which updates just after the click.
  await screen.findByRole('heading', { name: 'Basics' });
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
    // Confirms are auto-accepted in this file, so the draft confirmation passes straight through.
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
  it('keeps the tournament header open after archiving from the main list', async () => {
    const tournament = { _id: 't1', name: 'TEST DATA - Finals Cup', status: 'completed' };
    api.mine.mockResolvedValueOnce({ data: [tournament] });
    api.archive.mockResolvedValue({ data: { ...tournament, archivedAt: '2026-12-18T01:00:00.000Z' } });

    render(<MemoryRouter><TournamentsPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage' }));
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));

    expect(await screen.findByRole('button', { name: 'Unarchive' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: tournament.name })).toBeTruthy();
    expect(screen.getByText('Archived')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'All tournaments' }));
    expect(screen.queryByText(tournament.name)).toBeNull();
  });

  it('draws the timeline, flags registration that closes after play starts, and lists what publishing needs', async () => {
    api.mine.mockResolvedValue({ data: [{
      _id: 't1', name: 'TEST DATA - Late Reg Cup', status: 'draft', sport: 'pickleball',
      startsAt: '2026-12-09T01:00:00.000Z', endsAt: '2026-12-17T01:00:00.000Z',
      registrationOpensAt: '2027-01-08T01:00:00.000Z', registrationClosesAt: '2027-01-09T01:00:00.000Z',
      contactPerson: { name: 'Test Organizer', phone: '+63 900 000 0000', email: 'organizer@example.test' },
    }] });
    render(<MemoryRouter><TournamentsPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage' }));

    expect(await screen.findByRole('heading', { name: 'TEST DATA - Late Reg Cup' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/after play starts/);
    expect(screen.getByText(/To publish, add a venue/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /organizer@example.test/ }).getAttribute('href')).toBe('mailto:organizer@example.test');
    expect(screen.getByRole('link', { name: /63 900/ }).getAttribute('href')).toBe('tel:+639000000000');
  });
});

describe('co-managers', () => {
  it('shows co-manager names and removes one by its user id', async () => {
    api.mine.mockResolvedValue({ data: [{ _id: 't1', name: 'TEST DATA - Co Cup', status: 'draft', sport: 'pickleball' }] });
    // Shape returned by GET /tournaments/:id/organizers: userId is a plain id, the account sits under user.
    api.organizers.mockResolvedValue({ data: [
      { _id: 'l1', userId: 'u-main', role: 'main', user: { email: 'main@example.test', profile: { firstName: 'Main', lastName: 'Organizer' } } },
      { _id: 'l2', userId: 'u-co', role: 'co', user: { email: 'co@example.test', profile: { firstName: 'Co', lastName: 'Manager' } } },
    ] });
    api.revokeOrganizer.mockResolvedValue({ data: {} });
    render(<MemoryRouter><TournamentsPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Co-managers' }));

    expect(await screen.findByText('Co Manager')).toBeTruthy();
    expect(screen.getByText('Main Organizer')).toBeTruthy();
    // The draft header has its own Remove button, so target the one in the co-manager row.
    const row = screen.getByText('Co Manager').closest('div').parentElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Remove' }));
    await vi.waitFor(() => expect(api.revokeOrganizer).toHaveBeenCalledWith('t1', 'u-co'));
  });
});
