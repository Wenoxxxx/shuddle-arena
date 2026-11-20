import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { authApi } from '../../lib/api';
import ForgotPassword from './ForgotPassword';

vi.mock('../../lib/use-integration-status', () => ({ useIntegrationStatus: () => true }));
vi.mock('../../components/auth/RecaptchaCheckbox', () => ({ default: () => null }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('password recovery', () => {
  it('requests an OTP and submits it with the new password', async () => {
    const send = vi.spyOn(authApi, 'forgotPassword').mockResolvedValue({ data: { sent: true } });
    const reset = vi.spyOn(authApi, 'resetPassword').mockResolvedValue({ data: { updated: true } });
    render(<MemoryRouter><ForgotPassword /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'player@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset code' }));
    expect(await screen.findByText('Enter your reset code')).toBeTruthy();
    expect(send).toHaveBeenCalledWith('player@example.com', '');
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Court1234!' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Court1234!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set password' }));
    expect(await screen.findByText(/Your password has been updated\./)).toBeTruthy();
    expect(reset).toHaveBeenCalledWith({ token: '123456', password: 'Court1234!' });
  });

  it('returns to the code step when the code is rejected', async () => {
    vi.spyOn(authApi, 'forgotPassword').mockResolvedValue({ data: { sent: true } });
    vi.spyOn(authApi, 'resetPassword').mockRejectedValue(Object.assign(new Error('This reset code is invalid or expired.'), { code: 'INVALID_RESET' }));
    render(<MemoryRouter><ForgotPassword /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'player@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset code' }));
    fireEvent.change(await screen.findByLabelText('6-digit code'), { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Court1234!' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Court1234!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set password' }));
    expect((await screen.findByText('This reset code is invalid or expired.')).getAttribute('role')).toBe('alert');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('2');
    expect(screen.getByLabelText('6-digit code').value).toBe('');
  });
});
