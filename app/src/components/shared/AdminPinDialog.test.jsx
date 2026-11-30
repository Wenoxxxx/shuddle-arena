import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdminPinDialog from './AdminPinDialog';

const api = vi.hoisted(() => ({ requestOtp: vi.fn(), verifyOtp: vi.fn(), setPin: vi.fn() }));
vi.mock('../../lib/api', () => ({ integrationApi: api }));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  api.requestOtp.mockResolvedValue({ data: { sent: true, email: 'o***@example.com' } });
  api.verifyOtp.mockResolvedValue({ data: { verified: true } });
  api.setPin.mockResolvedValue({ data: { configured: true } });
});

const typeDigits = (id, digits) => fireEvent.paste(document.getElementById(id), { clipboardData: { getData: () => digits } });

async function reachPinStep() {
  fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
  await screen.findByText(/Enter the code sent to o\*\*\*@example.com/);
  expect(api.requestOtp).toHaveBeenCalledWith(false, 'admin_pin');
  typeDigits('admin-pin-code', '314159');
  fireEvent.click(screen.getByRole('button', { name: 'Verify code' }));
  await screen.findByRole('heading', { name: /(Create|Reset) your admin PIN/ });
  expect(api.verifyOtp).toHaveBeenCalledWith('314159');
}

describe('AdminPinDialog', () => {
  it('greets an admin without a PIN, offers only sign out, and creates the PIN after the emailed code', async () => {
    const onDone = vi.fn();
    const onSignOut = vi.fn();
    render(<AdminPinDialog email="owner@example.com" onDone={onDone} onSignOut={onSignOut} />);
    expect(screen.getByText(/Each superadmin now has their own 6-digit PIN/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    await reachPinStep();

    typeDigits('admin-pin-new', '480271');
    typeDigits('admin-pin-confirm', '480272');
    fireEvent.click(screen.getByRole('button', { name: 'Create PIN' }));
    expect(await screen.findByText('The two PINs do not match.')).toBeTruthy();
    expect(api.setPin).not.toHaveBeenCalled();

    typeDigits('admin-pin-confirm', '480271');
    fireEvent.click(screen.getByRole('button', { name: 'Create PIN' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.setPin).toHaveBeenCalledWith({ pin: '480271' });

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalled();
  });

  it('asks for the account password when resetting and shows the server error', async () => {
    api.setPin.mockRejectedValueOnce(Object.assign(new Error('Your account password is incorrect.'), { code: 'INVALID_PASSWORD' }));
    const onDone = vi.fn();
    render(<AdminPinDialog reset email="owner@example.com" onDone={onDone} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    await reachPinStep();

    typeDigits('admin-pin-new', '602918');
    typeDigits('admin-pin-confirm', '602918');
    fireEvent.click(screen.getByRole('button', { name: 'Reset PIN' }));
    expect(await screen.findByText('Enter your account password.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Account password'), { target: { value: 'wrong-password' } });
    typeDigits('admin-pin-new', '602918');
    typeDigits('admin-pin-confirm', '602918');
    fireEvent.click(screen.getByRole('button', { name: 'Reset PIN' }));
    expect(await screen.findByText('Your account password is incorrect.')).toBeTruthy();
    expect(api.setPin).toHaveBeenCalledWith({ pin: '602918', password: 'wrong-password' });
    expect(onDone).not.toHaveBeenCalled();
  });
});
