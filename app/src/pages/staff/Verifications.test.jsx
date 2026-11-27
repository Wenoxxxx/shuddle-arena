import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { adminVerificationApi } from '../../lib/api';
import VerificationsPage from './Verifications';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const request = {
  id: 'u1', name: 'Juan Dela Cruz', email: 'juan@example.com', status: 'pending', team: 'Team Smash',
  sex: 'male', phone: '09170000000', address: 'Manila', birthdate: '2000-01-01', age: 26,
  tournamentPlayerId: 'TP-00123', submittedAt: new Date().toISOString(), overdue: true,
  pendingCollisions: [{ id: 'u2', name: 'Maria Santos' }],
};

describe('verification queue', () => {
  it('lists requests as rows, filters by search, and reviews with details and documents', async () => {
    vi.spyOn(adminVerificationApi, 'queue').mockResolvedValue({ data: [request], meta: { page: 1, total: 1, overdueCount: 1 } });
    const queue = adminVerificationApi.queue;
    const changeRequests = vi.spyOn(adminVerificationApi, 'changeRequests').mockResolvedValue({ data: [], meta: { page: 1, total: 0 } });
    vi.spyOn(adminVerificationApi, 'documents').mockResolvedValue({ data: [{ id: 'd1', kind: 'valid_id' }] });
    const decide = vi.spyOn(adminVerificationApi, 'decide').mockResolvedValue({ data: {} });
    render(<VerificationsPage />, { wrapper: MemoryRouter });

    expect(await screen.findByText('Juan Dela Cruz')).toBeTruthy();
    expect(screen.getByText(/Possible duplicate of Maria Santos/)).toBeTruthy();
    expect(await screen.findByText('No change requests here.')).toBeTruthy();
    // Decided requests show first; an empty decided list falls back to pending.
    expect(queue).toHaveBeenCalledWith({ status: 'verified', page: 1, limit: 8 });
    expect(queue).not.toHaveBeenCalledWith(expect.objectContaining({ status: 'pending' }));
    expect(changeRequests.mock.calls.map(([params]) => params.status)).toEqual(['approved', 'pending']);

    fireEvent.change(screen.getByLabelText('Search verification requests'), { target: { value: 'nobody' } });
    expect(screen.getByText('No requests on this page match the search.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search verification requests'), { target: { value: 'TP-00123' } });

    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('09170000000')).toBeTruthy();
    expect(await within(dialog).findByRole('button', { name: /valid id/i })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('radio', { name: /Reject/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject request' }));
    await vi.waitFor(() => expect(decide).toHaveBeenCalledWith('u1', { action: 'reject', reason: 'id_unclear', note: '' }));
  });
});
