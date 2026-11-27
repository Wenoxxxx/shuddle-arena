import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { tournamentApi, verificationApi } from '../../lib/api';
import { PlayerTournamentDetail } from './Tournaments';

vi.mock('../../lib/api', () => ({ tournamentApi: { get: vi.fn() }, verificationApi: { status: vi.fn() } }));
vi.mock('../../components/entry/EntryForm', () => ({ default: () => null }));

afterEach(cleanup);

function renderTournament() {
  verificationApi.status.mockResolvedValue({ data: null });
  render(
    <MemoryRouter initialEntries={['/player/tournaments/tournament']}>
      <Routes><Route path="/player/tournaments/:id" element={<PlayerTournamentDetail />} /></Routes>
    </MemoryRouter>,
  );
}

it('shows event start and end times and the registration deadline in Manila time', async () => {
  tournamentApi.get.mockResolvedValue({
    data: {
      _id: 'tournament', name: 'Metro Open', status: 'open',
      startsAt: '2026-11-27T00:30:00.000Z',
      endsAt: '2026-11-29T09:00:00.000Z',
      registrationClosesAt: '2026-11-26T22:45:00.000Z',
    },
  });
  renderTournament();

  expect(await screen.findByText(/Nov 27, 2026.*8:30 AM/)).toBeTruthy();
  expect(screen.getByText(/Nov 29, 2026.*5:00 PM/)).toBeTruthy();
  expect(screen.getByText(/Nov 27, 2026.*6:45 AM/)).toBeTruthy();
  expect(screen.getByText('All times in Manila')).toBeTruthy();
});

it('collapses mobile categories until the player opens a card to see its entry action', async () => {
  tournamentApi.get.mockResolvedValue({
    data: {
      _id: 'tournament', name: 'Metro Open', status: 'open', registrationOpen: true,
      categories: [
        { _id: 'singles', type: 'singles', gender: 'mens', entryFee: 500, slotLimit: 20 },
        { _id: 'doubles', type: 'doubles', gender: 'mixed', entryFee: 1000, slotLimit: 20, slotsRemaining: 0 },
      ],
    },
  });
  renderTournament();

  const cards = within(await screen.findByRole('list'));
  const singles = cards.getByText("Men's Singles").closest('summary');
  const doubles = cards.getByText('Mixed Doubles').closest('summary');
  expect(singles.parentElement.open).toBe(false);
  expect(doubles.parentElement.open).toBe(false);
  expect(within(singles).getByText('20 of 20 slots left')).toBeTruthy();

  fireEvent.click(singles);
  expect(singles.parentElement.open).toBe(true);
  expect(within(singles.parentElement).getByRole('button', { name: 'Enter' })).toBeTruthy();
  expect(doubles.parentElement.open).toBe(false);

  fireEvent.click(singles);
  expect(singles.parentElement.open).toBe(false);
  fireEvent.click(doubles);
  expect(doubles.parentElement.open).toBe(true);
  expect(within(doubles.parentElement).getByText('Full')).toBeTruthy();
  expect(within(doubles.parentElement).queryByRole('button', { name: 'Enter' })).toBeNull();
});

it('shows an ongoing badge during the event even if the saved status is open', async () => {
  const now = Date.now();
  tournamentApi.get.mockResolvedValue({
    data: {
      _id: 'tournament', name: 'Metro Open', status: 'open',
      startsAt: new Date(now - 60_000).toISOString(),
      endsAt: new Date(now + 60_000).toISOString(),
    },
  });
  renderTournament();

  expect(await screen.findByText(/^ongoing$/i)).toBeTruthy();
  expect(screen.queryByText(/^open$/i)).toBeNull();
});
