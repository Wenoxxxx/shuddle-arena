import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { adminApi } from '../../lib/api';
import StaffPage from './Staff';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const row = { _id: 's1', userId: 'u1', status: 'invited', createdAt: '2026-11-21T00:00:00.000Z', user: { _id: 'u1', email: 'new@example.com', status: 'pending', profile: { firstName: 'New', lastName: 'Staff' }, roles: ['staff'] } };

async function openInvite() {
  vi.spyOn(adminApi, 'staff').mockResolvedValue({ data: [] });
  render(<StaffPage />, { wrapper: MemoryRouter });
  expect(await screen.findByText('No staff assignments found.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Invite staff' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Email address'), { target: { value: 'new@example.com' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send invite' }));
  return dialog;
}

describe('staff invite', () => {
  it('sends the invite and adds the new row', async () => {
    const invite = vi.spyOn(adminApi, 'inviteStaff').mockResolvedValue({ data: row });
    await openInvite();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Invitation sent to new@example.com. They will receive a link to set their password.'));
    expect(invite).toHaveBeenCalledWith({ email: 'new@example.com' });
    expect(screen.getByText('new@example.com')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the dialog open and shows the error inside it', async () => {
    vi.spyOn(adminApi, 'inviteStaff').mockRejectedValue(new Error('An account with this email already exists.'));
    const dialog = await openInvite();
    expect((await within(dialog).findByRole('alert')).textContent).toBe('An account with this email already exists.');
    expect(screen.getAllByText('An account with this email already exists.')).toHaveLength(1);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
