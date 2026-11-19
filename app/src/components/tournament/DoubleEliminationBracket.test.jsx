import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DoubleEliminationBracket from './DoubleEliminationBracket';
import SpiderBracket from './SpiderBracket';
import PickleballRulesPage from '../../pages/player/PickleballRules';

afterEach(cleanup);

const side = (label, extra = {}) => ({ label, placeholder: false, bye: false, winner: false, mine: false, ...extra });
const match = (id, gameNumber, sides, status = 'scheduled') => ({ id, gameNumber, status, sides, games: [] });
const rounds = [
  { roundNo: 1, name: 'Winners Semifinals', bracket: 'winners', matches: [match('m1', 1, [side('Ana', { winner: true }), side('Ben')], 'completed')] },
  { roundNo: 3, name: 'Losers Final', bracket: 'losers', matches: [match('m2', 3, [side('Ben'), side('Loser of G2', { placeholder: true })])] },
  { roundNo: 4, name: 'Grand Final', bracket: 'grand_final', matches: [match('m3', 4, [side('Winner of G2', { placeholder: true }), side('Winner of G3', { placeholder: true })])] },
];

describe('DoubleEliminationBracket', () => {
  it('groups rounds into winners, losers and grand final and opens a match', () => {
    const onSelect = vi.fn();
    render(<DoubleEliminationBracket rounds={rounds} champion={null} onSelect={onSelect} />);
    expect(screen.getAllByRole('heading').map(heading => heading.textContent))
      .toEqual(['Winners bracket', 'Losers bracket', 'Grand final']);
    expect(screen.getByText('Loser of G2')).toBeTruthy();
    fireEvent.click(screen.getByText('Loser of G2').closest('button'));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'm2' }));
  });
});

describe('SpiderBracket', () => {
  it('hands double-elimination rounds to the winners/losers view', () => {
    render(<SpiderBracket rounds={rounds} champion={null} onSelect={() => {}} />);
    expect(screen.getByText('Losers bracket')).toBeTruthy();
  });
});

describe('PickleballRulesPage', () => {
  it('covers the two-bounce rule and the kitchen', () => {
    render(<MemoryRouter><PickleballRulesPage /></MemoryRouter>);
    expect(screen.getByText('Two-bounce rule')).toBeTruthy();
    expect(screen.getByText('The kitchen (non-volley zone)')).toBeTruthy();
    expect(screen.getByText(/0-0-2/)).toBeTruthy();
  });
});
