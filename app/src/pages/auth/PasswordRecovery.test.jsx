import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { authApi } from '../../lib/api';
import ForgotPassword from './ForgotPassword';
import ResetPassword from './ResetPassword';

vi.mock('../../lib/use-integration-status', () => ({ useIntegrationStatus: () => true }));
vi.mock('../../components/auth/RecaptchaCheckbox', () => ({ default: () => null }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState({}, '', '/');
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

describe('password recovery', () => {
  it('sends a recovery request through the existing API and supports resend', async () => {
    const send = vi.spyOn(authApi, 'forgotPassword').mockResolvedValue({ data: { sent: true } });
    render(<MemoryRouter><ForgotPassword /></MemoryRouter>);
    expect(screen.getByRole('region', { name: 'Request password reset' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'player@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByText('Check your inbox')).toBeTruthy();
    expect(send).toHaveBeenCalledWith('player@example.com', '');
    fireEvent.click(screen.getByRole('button', { name: 'Resend link' }));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  });

  it('submits matching passwords with the reset token', async () => {
    window.history.replaceState({}, '', '/auth/reset-password?token=example-token');
    const reset = vi.spyOn(authApi, 'resetPassword').mockResolvedValue({ data: { updated: true } });
    render(<MemoryRouter><ResetPassword /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Court1234' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Court1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set password' }));
    expect(await screen.findByText('Your password has been updated.')).toBeTruthy();
    expect(reset).toHaveBeenCalledWith({ token: 'example-token', password: 'Court1234' });
  });
});
