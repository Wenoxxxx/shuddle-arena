import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SignUp from './SignUp';

vi.mock('../../lib/use-integration-status', () => ({ useIntegrationStatus: () => true }));
vi.mock('../../components/auth/RecaptchaCheckbox', () => ({ default: () => null }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState({}, '', '/'); });

const VALID_DETAILS = {
  'First name': 'Alex',
  'Last name': 'Player',
  'Email address': 'alex@example.com',
};
const VALID_PASSWORDS = { Password: 'Court123', 'Confirm password': 'Court123' };

function fillDetails(overrides = {}) {
  for (const [label, value] of Object.entries({ ...VALID_DETAILS, ...overrides })) {
    fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
  }
  return screen.getByRole('button', { name: 'Continue' });
}

function renderPasswordStep(passwordOverrides = {}, acceptTerms = true) {
  render(<MemoryRouter><SignUp /></MemoryRouter>);
  fireEvent.click(fillDetails());
  for (const [label, value] of Object.entries({ ...VALID_PASSWORDS, ...passwordOverrides })) {
    fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
  }
  if (acceptTerms) fireEvent.click(screen.getByRole('checkbox'));
  return screen.getByRole('button', { name: 'Create account' });
}

describe('signup steps', () => {
  it('asks for name and email first, then password, on one page', () => {
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    const step1 = within(document.querySelector('.auth-step[aria-hidden="false"]'));
    expect(screen.getByRole('progressbar', { name: 'Signup progress' }).getAttribute('aria-valuenow')).toBe('1');
    expect(step1.getByLabelText('Email address')).toBeTruthy();
    expect(step1.queryByLabelText('Password', { exact: true })).toBeNull();
    expect(step1.getByRole('link', { name: 'Continue with Google' }).getAttribute('href')).toBe('/api/auth/google?role=player');

    fireEvent.click(fillDetails());

    const step2 = within(document.querySelector('.auth-step[aria-hidden="false"]'));
    expect(screen.getByRole('progressbar', { name: 'Signup progress' }).getAttribute('aria-valuenow')).toBe('2');
    expect(step2.getByLabelText('Password', { exact: true })).toBeTruthy();
    expect(step2.getByLabelText('Confirm password', { exact: true })).toBeTruthy();
    expect(step2.queryByLabelText('Email address')).toBeNull();
    expect(step2.getByRole('link', { name: 'Continue with Google' }).getAttribute('href')).toBe('/api/auth/google?role=player');
  });

  it('can go back to the details step', () => {
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Alex' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Player' } });
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'alex@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText('First name').value).toBe('Alex');
  });

  it('restores Google sign-up and asks for a password without a role choice', async () => {
    window.history.replaceState({}, '', '/auth/signup?google=complete');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ data: { email: 'google@example.com', role: null } }) });
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    expect(await screen.findByText(/Create a password for/)).toBeTruthy();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/google/pending', expect.objectContaining({ credentials: 'include' }));
    const submit = screen.getByRole('button', { name: 'Create account with Google' });
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Create Shuddle Arena password'), { target: { value: 'GooglePassword123!' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'GooglePassword123!' } });
    expect(submit.disabled).toBe(false);
  });
});

describe('signup submission validation', () => {
  it.each([
    ['empty first name', { 'First name': '' }],
    ['whitespace first name', { 'First name': '   ' }],
    ['empty last name', { 'Last name': '' }],
    ['whitespace last name', { 'Last name': '   ' }],
    ['empty email', { 'Email address': '' }],
    ['malformed email', { 'Email address': 'alex@example' }],
  ])('blocks the details step with %s', (_description, overrides) => {
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    expect(fillDetails(overrides).disabled).toBe(true);
  });

  it.each([
    ['empty password', { Password: '', 'Confirm password': '' }],
    ['seven-character password', { Password: 'Court12', 'Confirm password': 'Court12' }],
    ['mismatched confirmation', { 'Confirm password': 'Different123' }],
  ])('prevents submission with %s', (_description, overrides) => {
    expect(renderPasswordStep(overrides).disabled).toBe(true);
  });

  it('requires agreement to terms', () => {
    expect(renderPasswordStep({}, false).disabled).toBe(true);
  });

  it('accepts complete details with an eight-character matching password', () => {
    expect(renderPasswordStep().disabled).toBe(false);
  });

  it('shows actionable mismatch feedback and clears it when corrected', () => {
    const submit = renderPasswordStep({ 'Confirm password': 'Different123' });
    expect(screen.getByRole('alert').textContent).toBe("Passwords don't match");
    fireEvent.change(screen.getByLabelText('Confirm password', { exact: true }), {
      target: { value: VALID_PASSWORDS.Password },
    });
    expect(screen.getByRole('alert').textContent).toBe('');
    expect(submit.disabled).toBe(false);
  });
});
