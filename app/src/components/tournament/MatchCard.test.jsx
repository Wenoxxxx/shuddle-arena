import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import MatchCard from './MatchCard';
import { formatNextSide, getNextMatch } from '../../lib/next-match';

const singles = {
  scheduledAt: '2028-03-01T02:00:00.000Z', court: 'Court 1', status: 'completed',
  round: 'Quarterfinal 1', group: null, gamesPerMatch: 1, winnerSide: 0, mySide: 0,
  scores: [{ a: 21, b: 17 }], outcomeType: 'NORMAL',
  sides: [
    { rosterNames: ['Santos, Juan D.'], names: ['Juan Santos'], team: 'Smash Club' },
    { rosterNames: ['Reyes, Ana'], names: ['Ana Reyes'], team: 'Net Club' },
  ],
};

const doubles = {
  ...singles,
  gamesPerMatch: 3, winnerSide: 1, mySide: 1,
  scores: [{ a: 18, b: 21 }, { a: 21, b: 19 }, { a: 15, b: 21 }],
  sides: [
    {
      rosterNames: ['Santos, Juan D.', 'Cruz, Ramon de la III'],
      names: ['Juan Santos', 'Ramon de la Cruz'], team: 'Smash Club',
    },
    { rosterNames: ['Reyes, Ana'], names: ['Ana Reyes'], team: 'Net Club' },
  ],
};

it('shows points and dims the losing player on a completed singles card', () => {
  const view = render(<MatchCard match={singles} category="Mid-level men's singles" />);
  expect(screen.getByText('Santos, Juan D.')).toBeTruthy();
  expect(screen.getByText('21')).toBeTruthy();
  expect(screen.getByText('Santos, Juan D.').classList.contains('text-muted-foreground')).toBe(false);
  expect(screen.getByText('Reyes, Ana').classList.contains('text-muted-foreground')).toBe(true);
  expect(screen.queryByText(/^(won|lost)$/i)).toBeNull();
  expect(screen.getByText(/MID-LEVEL MEN'S SINGLES \[QUARTERFINAL 1\]/i)).toBeTruthy();
  expect(screen.getByText('Court 1')).toBeTruthy();
  view.unmount();
});

it('shows one column per game for best-of-3 and red-marks each game winner', () => {
  const view = render(<MatchCard match={{ ...doubles, mySide: 0 }} category="Men's doubles" />);
  const columns = screen.getAllByLabelText('Points by game');
  expect(columns).toHaveLength(2);
  expect(columns[0].textContent).toBe('182115');
  expect(columns[1].textContent).toBe('211921');
  expect(view.container.querySelectorAll('.text-red-600')).toHaveLength(3);
  for (const name of doubles.sides[0].rosterNames) {
    expect(screen.getByText(name).classList.contains('text-muted-foreground')).toBe(true);
  }
  expect(screen.getByText('Reyes, Ana').classList.contains('text-muted-foreground')).toBe(false);
  expect(screen.queryByText(/^(won|lost)$/i)).toBeNull();
  view.unmount();
});

it('hides the time line for unscheduled matches but still shows umpire state', () => {
  const view = render(<MatchCard match={{ ...singles, scheduledAt: null, umpire: null, winnerSide: null, mySide: null, scores: [] }} category="Men's singles" />);
  expect(screen.queryByText('Time to be announced')).toBeNull();
  expect(screen.queryByText(/To be announced/i)).toBeNull();
  expect(screen.getByText('No umpire assigned')).toBeTruthy();
  view.unmount();
});

it('labels walkovers and retirements without raw codes', () => {
  const walkover = render(<MatchCard match={{ ...singles, outcomeType: 'WALKOVER', scores: [] }} category="Men's singles" />);
  expect(screen.getByText('W.O.')).toBeTruthy();
  walkover.unmount();
  const retired = render(<MatchCard match={{ ...singles, outcomeType: 'RETIRED', scores: [] }} category="Men's singles" />);
  expect(screen.getByText('RET.')).toBeTruthy();
  retired.unmount();
});

it('shows the next match teaser on the same court and hides it when none exists', () => {
  const current = { ...singles, scheduledAt: '2028-03-01T02:00:00.000Z', court: 'Court 1' };
  const later = {
    ...singles,
    id: 'next1',
    scheduledAt: '2028-03-01T03:00:00.000Z',
    court: 'Court 1',
    status: 'scheduled',
    category: "Mid-Level Men's Doubles",
    sides: [
      { rosterNames: ['SANTOS, JUAN', 'REYES, ANA'], names: ['Juan Santos', 'Ana Reyes'], team: 'Club A' },
      { rosterNames: ['CRUZ, LIM'], names: ['Cruz', 'Lim'], team: 'Club B' },
    ],
  };
  const otherCourt = { ...later, id: 'other', court: 'Court 2', scheduledAt: '2028-03-01T02:30:00.000Z' };
  expect(getNextMatch([current, later, otherCourt], current)).toBe(later);
  expect(getNextMatch([current], current)).toBeNull();
  const view = render(<MatchCard match={current} category="Men's singles" next={later} />);
  expect(screen.getByText(/^Next:/)).toBeTruthy();
  expect(screen.getByText(/SANTOS, JUAN \/ REYES, ANA/)).toBeTruthy();
  view.unmount();
  const none = render(<MatchCard match={current} category="Men's singles" next={null} />);
  expect(none.queryByText(/^Next:/)).toBeNull();
  none.unmount();
});

it('formats placeholders with their label', () => {
  expect(formatNextSide('Winner of G3')).toBe('Winner of G3');
  expect(formatNextSide({ names: ['Bracket A - Top 1'], team: 'None' })).toBe('Bracket A - Top 1');
});

it('shows pickleball matches as upcoming or completed, never live', () => {
  const upcoming = { ...singles, status: 'live', winnerSide: null, mySide: null, scores: [], outcomeType: null };
  const view = render(<MatchCard match={upcoming} category="Pickleball doubles" sport="pickleball" />);
  expect(view.getByText('UPCOMING')).toBeTruthy();
  expect(view.queryByText('LIVE')).toBeNull();
  expect(view.container.querySelector('.animate-pulse')).toBeNull();
  view.unmount();
  render(<MatchCard match={singles} category="Pickleball doubles" sport="pickleball" />);
  expect(screen.getByText('COMPLETED')).toBeTruthy();
});
