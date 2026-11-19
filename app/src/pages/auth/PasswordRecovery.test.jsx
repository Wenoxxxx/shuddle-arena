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
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Court1234!' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Court1234!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set password' }));
    expect(await screen.findByText('Your password has been updated.')).toBeTruthy();
    expect(reset).toHaveBeenCalledWith({ token: '123456', password: 'Court1234!' });
  });
});
