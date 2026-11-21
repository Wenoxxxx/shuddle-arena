import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../../lib/api', () => ({ apiRequest: api.apiRequest }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const auth = vi.hoisted(() => ({ value: null }));
vi.mock('../../app/auth', () => ({ useAuth: () => auth.value }));
// Apply the theme straight away; the view-transition animation is not under test.
vi.mock('../../hooks/theme-view-transition', () => ({ revealThemeChange: apply => apply() }));

import { AccountSection } from './AccountSettings';

beforeEach(() => { vi.clearAllMocks(); auth.value = { currentUser: { email: 'player@example.test', hasPassword: true }, refresh: vi.fn() }; api.apiRequest.mockResolvedValue({ data: { updated: true } }); window.localStorage.clear(); });
afterEach(cleanup);

describe('account settings', () => {
  it('changes the password only once the new one is strong and confirmed', async () => {
    render(<AccountSection tab="security" />);
    const submit = screen.getByRole('button', { name: 'Change password' });
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'OldPassword123!' } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'NewPassword123!' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'NewPassword123?' } });
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'NewPassword123!' } });
    fireEvent.click(submit);
    await waitFor(() => expect(api.apiRequest).toHaveBeenCalledWith('/auth/change-password', {
      method: 'POST', body: { password: 'NewPassword123!', currentPassword: 'OldPassword123!' },
    }));
  });

  it('shows the server error when the current password is wrong', async () => {
    api.apiRequest.mockRejectedValue(new Error('Your current password is incorrect.'));
    render(<AccountSection tab="security" />);
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'NewPassword123!' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'NewPassword123!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Your current password is incorrect.')).toBeTruthy();
  });

  it('picks the dark theme from its preview and saves it', () => {
    render(<AccountSection tab="appearance" />);
    const light = screen.getByRole('radio', { name: /Light/ });
    const dark = screen.getByRole('radio', { name: /Dark/ });
    expect(light.getAttribute('aria-checked')).toBe('true');
    expect(dark.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(dark);
    expect(dark.getAttribute('aria-checked')).toBe('true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem('shuddle-theme')).toBe('dark');
    // Picking the theme that is already on leaves it alone.
    fireEvent.click(dark);
    expect(window.localStorage.getItem('shuddle-theme')).toBe('dark');
  });

  it('lets a Google sign-up set a password after confirming an emailed code', async () => {
    auth.value = { currentUser: { email: 'google@example.test', hasPassword: false }, refresh: vi.fn().mockResolvedValue() };
    api.apiRequest.mockImplementation(path => Promise.resolve(path.endsWith('/request-code') ? { data: { required: true } } : { data: { updated: true } }));
    render(<AccountSection tab="security" />);
    expect(screen.queryByLabelText('Current password')).toBeNull();
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'FirstPassword123!' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'FirstPassword123!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText(/sent a 6-digit code to google@example.test/)).toBeTruthy();
    expect(api.apiRequest).toHaveBeenCalledWith('/auth/change-password/request-code', { method: 'POST', body: {} });
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set password' }));
    await waitFor(() => expect(api.apiRequest).toHaveBeenCalledWith('/auth/change-password', {
      method: 'POST', body: { password: 'FirstPassword123!', code: '123456' },
    }));
    await waitFor(() => expect(auth.value.refresh).toHaveBeenCalled());
  });

  it('sets the password straight away when email codes are off', async () => {
    auth.value = { currentUser: { email: 'google@example.test', hasPassword: false }, refresh: vi.fn().mockResolvedValue() };
    api.apiRequest.mockImplementation(path => Promise.resolve(path.endsWith('/request-code') ? { data: { required: false } } : { data: { updated: true } }));
    render(<AccountSection tab="security" />);
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'FirstPassword123!' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'FirstPassword123!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(api.apiRequest).toHaveBeenCalledWith('/auth/change-password', {
      method: 'POST', body: { password: 'FirstPassword123!' },
    }));
    expect(screen.queryByLabelText('6-digit code')).toBeNull();
  });
});
