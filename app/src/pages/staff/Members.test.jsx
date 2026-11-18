import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => ({ apiRequest: vi.fn(), useApiQuery: vi.fn() }));

vi.mock('../../lib/api', () => ({ apiRequest: api.apiRequest }));
vi.mock('../../hooks/use-api-query', () => ({ useApiQuery: api.useApiQuery }));

import MembersPage from './Members';

beforeEach(() => {
  vi.clearAllMocks();
  api.apiRequest.mockResolvedValue({ data: [] });
  api.useApiQuery.mockReturnValue({
    data: Array.from({ length: 11 }, (_, index) => ({
      _id: `booking-${index}`, playerId: `player-${index}`, playerName: `Player ${index}`,
      startAt: '2026-11-18T10:00:00.000Z',
    })),
    loading: false,
    error: null,
  });
});

describe('staff members', () => {
  it('shows at most ten players per page and paginates the rest', async () => {
    render(<MemoryRouter><MembersPage /></MemoryRouter>);

    expect(await screen.findByText('Player 0')).toBeTruthy();
    expect(screen.getAllByText(/^Player \d+$/)).toHaveLength(10);
    expect(screen.queryByText('Player 10')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Next players page' }));
    expect(await screen.findByText('Player 10')).toBeTruthy();
    expect(screen.queryByText('Player 0')).toBeNull();
  });
});
