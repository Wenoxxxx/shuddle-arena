import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import PickleballResultForm from './PickleballResultForm';
import { checkResult, gameScoreError } from '../../lib/pickleball';

afterEach(cleanup);

const rules = { pointsPerGame: 11, winBy: 2, cap: 99, gamesPerMatch: 3 };
const match = {
  id: 'm1', court: 'Court 1', rules, gamesPerMatch: 3, status: 'scheduled', scoreSequence: 0,
  sides: [{ names: ['Ana', 'Ben'], entryId: 'e1' }, { names: ['Cara', 'Dan'], entryId: 'e2' }],
};
const type = (game, side, value) => fireEvent.change(screen.getByLabelText(`Game ${game} ${side} points`), { target: { value } });
const enter = (...games) => games.forEach(([a, b], index) => {
  if (index >= 2) fireEvent.click(screen.getByRole('button', { name: 'Add game' }));
  type(index + 1, 'Ana / Ben', String(a));
  type(index + 1, 'Cara / Dan', String(b));
});

describe('pickleball result rules (client)', () => {
  it('matches the server rules for game scores', () => {
    expect(gameScoreError({ a: 11, b: 9 }, rules)).toBe('');
    expect(gameScoreError({ a: 13, b: 11 }, rules)).toBe('');
    expect(gameScoreError({ a: 11, b: 10 }, rules)).toBe('A game must be won by 2');
    expect(gameScoreError({ a: 12, b: 5 }, rules)).toMatch(/12-5 is not possible/);
    expect(gameScoreError({ a: 7, b: 7 }, rules)).toBe('A game cannot end in a tie');
    expect(gameScoreError({ a: Number.NaN, b: 11 }, rules)).toMatch(/whole numbers/);
  });

  it('flags games after the match is won and asks for missing deciding games', () => {
    const extra = checkResult([{ a: 11, b: 2 }, { a: 11, b: 3 }, { a: 2, b: 11 }], rules);
    expect(extra.gameErrors[2]).toBe('Not needed: the match was won in game 2');
    expect(extra.winnerSide).toBeNull();
    expect(checkResult([{ a: 11, b: 2 }, { a: 2, b: 11 }], rules).error).toMatch(/Enter game 3/);
    expect(checkResult([{ a: 11, b: 2 }, { a: 2, b: 11 }, { a: 9, b: 11 }], rules).winnerSide).toBe('B');
  });
});

describe('PickleballResultForm', () => {
  it('calculates the winner and shows inline errors for impossible scores', () => {
    render(<PickleballResultForm match={match} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText('decided from the game scores')).toBeTruthy();
    enter([11, 10]);
    expect(screen.getByText('Game 1: A game must be won by 2')).toBeTruthy();
    enter([11, 7], [9, 11], [11, 8]);
    expect(screen.queryByText(/Game 1:/)).toBeNull();
    expect(screen.getByText('Ana / Ben (2-1 in games)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add game' }).disabled).toBe(true);
  });

  it('does not open the summary until the games decide the match', () => {
    render(<PickleballResultForm match={match} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    enter([11, 3], [3, 11]);
    fireEvent.click(screen.getByRole('button', { name: 'Review result' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Not decided yet.*Enter game 3/);
    expect(screen.queryByRole('region', { name: 'Confirm result' })).toBeNull();
  });

  it('shows a confirmation summary and saves once even when confirm is clicked twice', async () => {
    let finish;
    const onSubmit = vi.fn(() => new Promise(resolve => { finish = resolve; }));
    render(<PickleballResultForm match={match} onSubmit={onSubmit} onCancel={vi.fn()} />);
    enter([11, 7], [11, 9]);
    fireEvent.change(screen.getByLabelText('Referee (optional)'), { target: { value: 'Ref Cruz' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review result' }));
    const summary = screen.getByRole('region', { name: 'Confirm result' });
    expect(summary.textContent).toMatch(/Game 1: 11-7/);
    expect(summary.textContent).toMatch(/WinnerAna \/ Ben/);
    expect(summary.textContent).toMatch(/RefereeRef Cruz/);

    const save = screen.getByRole('button', { name: 'Confirm and save' });
    fireEvent.click(save);
    fireEvent.click(save);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      outcomeType: 'NORMAL', games: [{ a: 11, b: 7 }, { a: 11, b: 9 }], format: { pointsPerGame: 11, gamesPerMatch: 3 }, refereeName: 'Ref Cruz',
    });
    await act(async () => finish());
  });

  it('disables saving while the parent reports it is busy', () => {
    const view = render(<PickleballResultForm match={match} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    enter([11, 7], [11, 9]);
    fireEvent.click(screen.getByRole('button', { name: 'Review result' }));
    view.rerender(<PickleballResultForm match={match} busy onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Saving…' }).disabled).toBe(true);
  });

  it('checks scores against a different format picked by the organizer', () => {
    render(<PickleballResultForm match={match} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Games to'), { target: { value: '15' } });
    enter([11, 5]);
    expect(screen.getByText('Game 1: The winner needs at least 15 points')).toBeTruthy();
  });
});
