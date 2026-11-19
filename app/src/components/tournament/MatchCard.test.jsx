import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import MatchCard from './MatchCard';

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

it('shows a one-game singles card with points, winner emphasis and a WON badge', () => {
  const view = render(<MatchCard match={singles} category="Mid-level men's singles" />);
  expect(screen.getByText('Santos, Juan D.')).toBeTruthy();
  expect(screen.getByText('21')).toBeTruthy();
  expect(screen.getByText('WON')).toBeTruthy();
  expect(screen.getByText(/MID-LEVEL MEN'S SINGLES \[QUARTERFINAL 1\]/i)).toBeTruthy();
  expect(screen.getByText('Court 1')).toBeTruthy();
  view.unmount();
});

it('shows games won with per-game scores and a LOST badge for best-of-3 doubles', () => {
  const view = render(<MatchCard match={{ ...doubles, mySide: 0 }} category="Men's doubles" />);
  expect(screen.getAllByText('18-21 · 21-19 · 15-21')).toHaveLength(2);
  expect(screen.getByText('LOST')).toBeTruthy();
  expect(screen.getByText('WON')).toBeTruthy();
  view.unmount();
});

it('announces unscheduled matches and missing umpires', () => {
  const view = render(<MatchCard match={{ ...singles, scheduledAt: null, umpire: null, winnerSide: null, mySide: null, scores: [] }} category="Men's singles" />);
  expect(screen.getByText('Time to be announced')).toBeTruthy();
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
