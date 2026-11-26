import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import CourtScorer from './CourtScorer';

const sides = [
  { names: ['Juan Santos', 'Ramon de la Cruz'], players: [{ id: 'p1', name: 'Juan Santos' }, { id: 'p2', name: 'Ramon de la Cruz' }], team: 'Smash Club' },
  { names: ['Ana Reyes', 'Liza Cruz'], players: [{ id: 'p3', name: 'Ana Reyes' }, { id: 'p4', name: 'Liza Cruz' }], team: 'Net Club' },
];
const state = (overrides = {}) => ({
  currentGame: 2, games: [{ a: 21, b: 19 }, { a: 12, b: 10 }], gamesWonA: 1, gamesWonB: 0,
  serverSide: 'A', serverPlayerId: 'p1', receiverPlayerId: 'p3',
  courtSides: { A: { left: 'p2', right: 'p1' }, B: { left: 'p4', right: 'p3' } },
  ends: { A: 'near', B: 'far' }, prompt: null, matchWinnerSide: null,
  ...overrides,
});
const match = { sides };

it('shows game number, big score, server box and status call', () => {
  const view = render(<CourtScorer match={match} scoreState={state()} busy={false}
    onPoint={() => {}} onUndo={() => {}} onComplete={() => {}} onContinuePrompt={() => {}} />);
  expect(screen.getByText(/Game 2/)).toBeTruthy();
  expect(screen.getByText(/Games 1–0/)).toBeTruthy();
  expect(screen.getByText(/12–10, Juan Santos serving \(right\)/)).toBeTruthy();
  expect(screen.getByText('Juan Santos')).toBeTruthy();
  view.unmount();
});

it('awards points by tapping a side or the edge +1 buttons', () => {
  const onPoint = vi.fn();
  const view = render(<CourtScorer match={match} scoreState={state()} busy={false}
    onPoint={onPoint} onUndo={() => {}} onComplete={() => {}} onContinuePrompt={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Award point to side B' }));
  fireEvent.click(screen.getByRole('button', { name: 'Side A court: tap to award the point' }));
  expect(onPoint).toHaveBeenNthCalledWith(1, 'B');
  expect(onPoint).toHaveBeenNthCalledWith(2, 'A');
  view.unmount();
});

it('locks scoring while a prompt is open and offers Continue', () => {
  const onPoint = vi.fn();
  const onContinuePrompt = vi.fn();
  const view = render(<CourtScorer match={match} scoreState={state({ prompt: 'interval' })} busy={false}
    onPoint={onPoint} onUndo={() => {}} onComplete={() => {}} onContinuePrompt={onContinuePrompt} />);
  expect(screen.getByText('Interval at 11')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Award point to side A' }));
  expect(onPoint).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(onContinuePrompt).toHaveBeenCalledTimes(1);
  view.unmount();
});

it('calls game and match point', () => {
  const view = render(<CourtScorer
    match={{ ...match, gamesPerMatch: 3 }}
    scoreState={state({ games: [{ a: 21, b: 19 }, { a: 20, b: 18 }], gamesWonA: 1, gamesWonB: 0 })}
    busy={false} onPoint={() => {}} onUndo={() => {}} onComplete={() => {}} onContinuePrompt={() => {}} />);
  expect(screen.getByText(/Match point Juan Santos/)).toBeTruthy();
  view.unmount();
  const view2 = render(<CourtScorer
    match={{ ...match, gamesPerMatch: 3 }}
    scoreState={state({ games: [{ a: 21, b: 19 }, { a: 20, b: 18 }], gamesWonA: 0, gamesWonB: 1 })}
    busy={false} onPoint={() => {}} onUndo={() => {}} onComplete={() => {}} onContinuePrompt={() => {}} />);
  expect(screen.getByText(/Game point Juan Santos/)).toBeTruthy();
  view2.unmount();
});

it('shows undo always and completion only when the winner is decided', () => {
  const onUndo = vi.fn();
  const onComplete = vi.fn();
  const view = render(<CourtScorer match={match} scoreState={state({ matchWinnerSide: 'A' })} busy={false}
    onPoint={() => {}} onUndo={onUndo} onComplete={onComplete} onContinuePrompt={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Undo last point' }));
  expect(onUndo).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Confirm completion' }));
  expect(onComplete).toHaveBeenCalledTimes(1);
  view.unmount();
});
