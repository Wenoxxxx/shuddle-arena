import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import PickleballScoreboard from './PickleballScoreboard';
import { scoreCall, serviceCourt, timeoutsLeft } from '../../lib/pickleball';

afterEach(cleanup);

const match = {
  sides: [
    { names: ['Ana', 'Ben'], players: [{ id: 'a1', name: 'Ana' }, { id: 'a2', name: 'Ben' }] },
    { names: ['Cara', 'Dan'], players: [{ id: 'b1', name: 'Cara' }, { id: 'b2', name: 'Dan' }] },
  ],
};
const doublesState = (extra = {}) => ({
  currentGame: 1, games: [{ a: 3, b: 1 }], serverSide: 'A', serverNumber: 2, serverPlayerId: 'a1', receiverPlayerId: 'b2',
  courtSides: { A: { left: 'a1', right: 'a2' }, B: { left: 'b1', right: 'b2' } },
  timeoutsUsed: { A: 2, B: 0 }, rallyScoring: false, prompt: null, matchWinnerSide: null, ...extra,
});

describe('pickleball client helpers', () => {
  it('calls serving score, receiving score and server number', () => {
    expect(scoreCall(doublesState())).toBe('3-1-2');
    expect(scoreCall(doublesState({ serverSide: 'B', serverNumber: 1 }))).toBe('1-3-1');
    expect(scoreCall(doublesState({ serverNumber: null }))).toBe('3-1');
  });

  it('serves from the server position in doubles and by score parity in singles', () => {
    expect(serviceCourt(doublesState())).toBe('left');
    const singles = { games: [{ a: 2, b: 0 }], serverSide: 'A', courtSides: { A: { left: 'a1', right: null } } };
    expect(serviceCourt(singles)).toBe('right');
    expect(serviceCourt({ ...singles, games: [{ a: 3, b: 0 }] })).toBe('left');
  });

  it('counts timeouts left in the game', () => {
    expect(timeoutsLeft(doublesState(), 'A')).toBe(0);
    expect(timeoutsLeft(doublesState(), 'B', 2)).toBe(2);
  });
});

describe('PickleballScoreboard', () => {
  it('shows the call and sends Point to the serving side and Fault to the receiving side', () => {
    const request = vi.fn();
    render(<PickleballScoreboard match={{ ...match, scoreState: doublesState() }} rules={{ timeoutsPerGame: 2 }} busy={false} request={request} />);
    expect(screen.getByLabelText('Score call').textContent).toBe('3-1-2');
    fireEvent.click(screen.getByRole('button', { name: /^Point/ }));
    expect(request).toHaveBeenCalledWith('point', { side: 'A' });
    fireEvent.click(screen.getByRole('button', { name: 'Fault → side-out' }));
    expect(request).toHaveBeenCalledWith('point', { side: 'B' });
  });

  it('labels the first fault as passing to server 2 and disables used-up timeouts', () => {
    const request = vi.fn();
    render(<PickleballScoreboard match={{ ...match, scoreState: doublesState({ serverNumber: 1 }) }} rules={{ timeoutsPerGame: 2 }} busy={false} request={request} />);
    expect(screen.getByRole('button', { name: 'Fault → server 2' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Timeout side A/ }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Timeout side B/ }));
    expect(request).toHaveBeenCalledWith('timeout', { side: 'B' });
  });

  it('asks to start the next game and offers completion once there is a winner', () => {
    const request = vi.fn();
    const { rerender } = render(<PickleballScoreboard match={{ ...match, scoreState: doublesState({ prompt: 'next_game' }) }} busy={false} request={request} />);
    expect(screen.getByRole('button', { name: /^Point/ }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Start next game' }));
    expect(request).toHaveBeenCalledWith('resolvePrompt', {});
    rerender(<PickleballScoreboard match={{ ...match, scoreState: doublesState({ prompt: 'match_complete', matchWinnerSide: 'A' }) }} busy={false} request={request} />);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm completion' }));
    expect(request).toHaveBeenCalledWith('complete', {});
  });
});
