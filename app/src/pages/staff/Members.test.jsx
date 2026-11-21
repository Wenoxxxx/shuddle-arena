import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => ({ apiRequest: vi.fn(), useApiQuery: vi.fn(), reload: vi.fn() }));

vi.mock('../../lib/api', () => ({ apiRequest: api.apiRequest }));
vi.mock('../../hooks/use-api-query', () => ({ useApiQuery: api.useApiQuery }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import MembersPage from './Members';

const request = { _id: 'req-1', playerId: 'p1', playerName: 'Ana Cruz', status: 'pending', sport: 'badminton', message: 'I run a ladder.', createdAt: '2026-11-18T10:00:00.000Z' };
const result = (data, meta = null) => ({ data, meta, loading: false, error: '', reload: api.reload });

beforeEach(() => {
  vi.clearAllMocks();
  api.apiRequest.mockResolvedValue({ data: {} });
  api.useApiQuery.mockImplementation(path => {
    if (path.startsWith('/organizer-requests')) return result([request]);
    if (path.endsWith('?limit=1')) return result([], { total: 24, active: 9 });
    const page = Number(new URL(path, 'http://x').searchParams.get('page'));
    return result([{ playerId: `p-${page}`, name: `Player on page ${page}`, visits: 2, bookings: 3, noShows: 1, lastVisitAt: null, nextBookingAt: null }], { total: 24 });
  });
});

afterEach(cleanup);

describe('staff members', () => {
  it('pages members from the server and shows directory totals', async () => {
    render(<MemoryRouter><MembersPage /></MemoryRouter>);
    expect(screen.getByText('Player on page 1')).toBeTruthy();
    expect(screen.getByText('24')).toBeTruthy();
    expect(screen.getByText('9')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next players page' }));
    expect(await screen.findByText('Player on page 2')).toBeTruthy();
  });

  it('rejects a request with the reason typed in the dialog', async () => {
    render(<MemoryRouter><MembersPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.change(await screen.findByLabelText(/Reason/), { target: { value: 'Need club proof' } });
    fireEvent.click(screen.getByRole('button', { name: 'Reject request' }));
    await waitFor(() => expect(api.apiRequest).toHaveBeenCalledWith('/organizer-requests/req-1', {
      method: 'PATCH', body: { status: 'rejected', reason: 'Need club proof' },
    }));
    expect(api.reload).toHaveBeenCalled();
  });
});
