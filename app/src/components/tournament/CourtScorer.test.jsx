import { fireEvent, render, screen, within } from '@testing-library/react';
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
const noop = () => {};

it('shows game number, big score, server box and status call', () => {
  const view = render(<CourtScorer match={match} scoreState={state()} busy={false}
    onPoint={noop} onUndo={noop} onComplete={noop} onContinuePrompt={noop} />);
  expect(screen.queryByText(/serving \(/)).toBeNull();
  expect(within(screen.getByText('Juan Santos').parentElement).getByText('Serving')).toBeTruthy();
  expect(within(screen.getByText('Ana Reyes').parentElement).getByText('Receiving')).toBeTruthy();
  expect(screen.getByText('Ramon de la Cruz')).toBeTruthy();
  expect(screen.getByText('Liza Cruz')).toBeTruthy();
  view.unmount();
});

it('shows a singles player only in the court parity selects', () => {
  const singlesMatch = { sides: [
    { names: ['Ged Lopez'], players: [{ id: 's1', name: 'Ged Lopez' }] },
    { names: ['Shareef Diayon'], players: [{ id: 's2', name: 'Shareef Diayon' }] },
  ] };
  const view = render(<CourtScorer match={singlesMatch} busy={false}
    scoreState={state({ games: [{ a: 1, b: 3 }], serverSide: 'A', serverPlayerId: 's1', receiverPlayerId: 's2',
      courtSides: { A: { left: 's1', right: null }, B: { left: 's2', right: null } }, ends: { A: 'near', B: 'far' } })}
    onPoint={noop} onUndo={noop} onComplete={noop} onContinuePrompt={noop} />);
  expect(screen.getByText('Ged Lopez')).toBeTruthy();
  expect(screen.getByText('Shareef Diayon')).toBeTruthy();
  expect(screen.getByText('Serving')).toBeTruthy();
  expect(screen.getByText('Receiving')).toBeTruthy();
  view.unmount();
});

it('awards points with the +1 buttons under the court', () => {
  const onPoint = vi.fn();
  const view = render(<CourtScorer match={match} scoreState={state()} busy={false}
    onPoint={onPoint} onUndo={noop} onComplete={noop} onContinuePrompt={noop} />);
  fireEvent.click(screen.getByRole('button', { name: 'Point for Ana Reyes / Liza Cruz' }));
  fireEvent.click(screen.getByRole('button', { name: 'Point for Juan Santos / Ramon de la Cruz' }));
  expect(onPoint).toHaveBeenNthCalledWith(1, 'B');
  expect(onPoint).toHaveBeenNthCalledWith(2, 'A');
  view.unmount();
});

it('locks scoring while a prompt is open and offers Continue', () => {
  const onPoint = vi.fn();
  const onContinuePrompt = vi.fn();
  const view = render(<CourtScorer match={match} scoreState={state({ prompt: 'interval' })} busy={false}
    onPoint={onPoint} onUndo={noop} onComplete={noop} onContinuePrompt={onContinuePrompt} />);
  expect(screen.getByText('Interval at 11')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Point for Juan Santos / Ramon de la Cruz' }));
  expect(onPoint).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(onContinuePrompt).toHaveBeenCalledTimes(1);
  view.unmount();
});

it('calls game and match point', () => {
  const view = render(<CourtScorer
    match={{ ...match, gamesPerMatch: 3 }}
    scoreState={state({ games: [{ a: 21, b: 19 }, { a: 20, b: 18 }], gamesWonA: 1, gamesWonB: 0 })}
    busy={false} onPoint={noop} onUndo={noop} onComplete={noop} onContinuePrompt={noop} />);
  expect(screen.getByText(/Match point Juan Santos/)).toBeTruthy();
  view.unmount();
  const view2 = render(<CourtScorer
    match={{ ...match, gamesPerMatch: 3 }}
    scoreState={state({ games: [{ a: 21, b: 19 }, { a: 20, b: 18 }], gamesWonA: 0, gamesWonB: 1 })}
    busy={false} onPoint={noop} onUndo={noop} onComplete={noop} onContinuePrompt={noop} />);
  expect(screen.getByText(/Game point Juan Santos/)).toBeTruthy();
  view2.unmount();
});

it('uses the configured doubles game target and win margin for match point', () => {
  const configured = { ...match, scoringRules: { pointsPerGame: 15, cap: 21, winBy: 2, gamesPerMatch: 1 } };
  const props = { match: configured, busy: false, onPoint: noop, onUndo: noop, onComplete: noop, onContinuePrompt: noop };
  const view = render(<CourtScorer {...props} scoreState={state({ games: [{ a: 14, b: 13 }], gamesWonA: 0 })} />);
  expect(screen.getByText('Match point Juan Santos / Ramon de la Cruz')).toBeTruthy();
  view.rerender(<CourtScorer {...props} scoreState={state({ games: [{ a: 14, b: 14 }], gamesWonA: 0 })} />);
  expect(screen.queryByText(/Match point/)).toBeNull();
  view.unmount();
});

it('shows undo always and completion only when the winner is decided', () => {
  const onUndo = vi.fn();
  const onComplete = vi.fn();
  const view = render(<CourtScorer match={match} scoreState={state({ matchWinnerSide: 'A' })} busy={false}
    onPoint={noop} onUndo={onUndo} onComplete={onComplete} onContinuePrompt={noop} />);
  fireEvent.click(screen.getByRole('button', { name: 'Undo last point' }));
  expect(onUndo).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Confirm completion' }));
  expect(onComplete).toHaveBeenCalledTimes(1);
  view.unmount();
});
