import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { adminApi } from '../../lib/api';
import StaffPage from './Staff';

vi.mock('../../hooks/use-edit-lock', () => ({ useEditLock: () => ({ status: 'idle', canEdit: true }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const row = { _id: 's1', userId: 'u1', status: 'invited', createdAt: '2026-11-21T00:00:00.000Z', user: { _id: 'u1', email: 'new@example.com', status: 'pending', profile: { firstName: 'New', lastName: 'Staff' }, roles: ['staff'] } };

async function openInvite() {
  vi.spyOn(adminApi, 'staff').mockResolvedValue({ data: [] });
  render(<MemoryRouter initialEntries={['/?tab=staff']}><StaffPage /></MemoryRouter>);
  expect(await screen.findByText('No staff assignments found.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Invite staff' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Email address'), { target: { value: 'new@example.com' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send invite' }));
  return dialog;
}

describe('owner sub-page', () => {
  it('opens first, invites owners and keeps them apart from staff', async () => {
    const staff = vi.spyOn(adminApi, 'staff').mockResolvedValue({ data: [] });
    vi.spyOn(adminApi, 'owners').mockResolvedValue({ data: [] });
    const invite = vi.spyOn(adminApi, 'inviteOwner').mockResolvedValue({ data: { ...row, status: 'active', user: { ...row.user, email: 'owner@example.com' } } });
    render(<MemoryRouter><StaffPage /></MemoryRouter>);
    expect(await screen.findByText('No court owners found.')).toBeTruthy();
    expect(staff).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Invite owner' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Email address'), { target: { value: 'owner@example.com' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send invite' }));
    expect(await screen.findByText('owner@example.com')).toBeTruthy();
    expect(invite).toHaveBeenCalledWith({ email: 'owner@example.com' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('tab', { name: 'Staff' }));
    expect(await screen.findByText('No staff assignments found.')).toBeTruthy();
    expect(screen.queryByText('owner@example.com')).toBeNull();
  });
});

describe('account status', () => {
  it('saves active or inactive with a reason and updates the card', async () => {
    const person = { ...row, status: 'active', user: { ...row.user, status: 'active' } };
    vi.spyOn(adminApi, 'staff').mockResolvedValue({ data: [person, { ...row, _id: 's2', user: { ...row.user, email: 'pending@example.com' } }] });
    const save = vi.spyOn(adminApi, 'setStaffStatus').mockResolvedValue({ data: { ...person, status: 'inactive' } });
    render(<MemoryRouter initialEntries={['/?tab=staff']}><StaffPage /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage new@example.com' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Save changes' }).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole('combobox', { name: 'Account status' }));
    const options = await screen.findAllByRole('option');
    expect(options.map(option => option.textContent)).toEqual(['Active', 'Inactive']);
    fireEvent.pointerDown(options[1], { pointerType: 'mouse' });
    fireEvent.mouseDown(options[1]);
    fireEvent.click(options[1]);
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Left the arena' } });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Save changes' }).disabled).toBe(false));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith('s1', { status: 'inactive', reason: 'Left the arena' }));
    expect(await screen.findByText('inactive')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Manage pending@example.com', hidden: true }).disabled).toBe(true);
  });
});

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
