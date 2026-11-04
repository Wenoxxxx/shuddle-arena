import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Login from './Login';

vi.mock('../../components/auth/RecaptchaCheckbox', () => ({ default: () => null }));

afterEach(cleanup);

describe('login controls', () => {
  it('offers Google sign-in through the backend OAuth route', () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    const google = screen.getByRole('link', { name: 'Continue with Google' });
    expect(google.getAttribute('href')).toBe('/api/auth/google');
    expect(screen.getByRole('button', { name: 'Sign in' }).compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it('retains input validation, password visibility, and the remember checkbox', () => {
    render(<MemoryRouter><Login /></MemoryRouter>);
    const submit = screen.getByRole('button', { name: 'Sign in' });
    const password = screen.getByLabelText('Password', { exact: true });
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'alex@example.com' } });
    fireEvent.change(password, { target: { value: 'Court123' } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password.type).toBe('password');
    const remember = screen.getByRole('checkbox', { name: 'Remember me for 30 days' });
    fireEvent.click(screen.getByText('Remember me for 30 days'));
    expect(remember.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(remember);
    expect(remember.getAttribute('aria-checked')).toBe('false');
  });
});
