import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SignUp from './SignUp';
import { authApi } from '../../lib/api';

vi.mock('../../lib/use-integration-status', () => ({ useIntegrationStatus: () => true }));
vi.mock('../../components/auth/RecaptchaCheckbox', () => ({ default: () => null }));

beforeEach(() => { vi.spyOn(authApi, 'emailAvailable').mockResolvedValue({ data: { available: true } }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState({}, '', '/'); });

const VALID_DETAILS = {
  'First name': 'Alex',
  'Last name': 'Player',
  'Email address': 'alex@example.com',
};
const VALID_PASSWORDS = { Password: 'Court123!', 'Confirm password': 'Court123!' };

function fillDetails(overrides = {}) {
  for (const [label, value] of Object.entries({ ...VALID_DETAILS, ...overrides })) {
    fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
  }
  return screen.getByRole('button', { name: 'Continue' });
}

async function continueToPassword() {
  const next = fillDetails();
  await screen.findByText('Email is available.');
  fireEvent.click(next);
}

async function renderPasswordStep(passwordOverrides = {}, acceptTerms = true) {
  render(<MemoryRouter><SignUp /></MemoryRouter>);
  await continueToPassword();
  for (const [label, value] of Object.entries({ ...VALID_PASSWORDS, ...passwordOverrides })) {
    fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
  }
  if (acceptTerms) fireEvent.click(screen.getByRole('checkbox'));
  return screen.getByRole('button', { name: 'Send verification code' });
}

describe('signup steps', () => {
  it('asks for name and email first, then password, on one page', async () => {
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    const step1 = within(document.querySelector('.auth-step[aria-hidden="false"]'));
    expect(screen.getByRole('progressbar', { name: 'Signup progress' }).getAttribute('aria-valuenow')).toBe('1');
    const suffix = step1.getByRole('combobox', { name: /suffix/i });
    expect(suffix.textContent).toContain('None');
    fireEvent.click(suffix);
    const choices = await screen.findAllByRole('option');
    expect(choices.map(option => option.textContent)).toEqual(['None', 'Jr.', 'Sr.', 'II', 'III', 'IV', 'V']);
    // Base UI commits a choice on pointer up, not on a bare click.
    fireEvent.pointerDown(choices[1], { pointerType: 'mouse', button: 0 });
    fireEvent.pointerUp(choices[1], { pointerType: 'mouse', button: 0 });
    fireEvent.click(choices[1]);
    await waitFor(() => expect(suffix.textContent).toContain('Jr.'));
    expect(step1.getByLabelText('Email address')).toBeTruthy();
    expect(step1.queryByLabelText('Password', { exact: true })).toBeNull();
    expect(step1.getByRole('link', { name: 'Continue with Google' }).getAttribute('href')).toBe('/api/auth/google?role=player');

    await continueToPassword();

    const step2 = within(document.querySelector('.auth-step[aria-hidden="false"]'));
    expect(screen.getByRole('progressbar', { name: 'Signup progress' }).getAttribute('aria-valuenow')).toBe('2');
    expect(step2.getByLabelText('Password', { exact: true })).toBeTruthy();
    expect(step2.getByLabelText('Confirm password', { exact: true })).toBeTruthy();
    expect(step2.queryByLabelText('Email address')).toBeNull();
  });

  it('can go back to the details step', async () => {
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    await continueToPassword();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByLabelText('First name').value).toBe('Alex');
  });

  it('restores Google sign-up and asks for a password without a role choice', async () => {
    window.history.replaceState({}, '', '/auth/signup?google=complete');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ data: { email: 'google@example.com', role: null } }) });
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    expect(await screen.findByText(/Create a password for/)).toBeTruthy();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(authApi.emailAvailable).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/google/pending', expect.objectContaining({ credentials: 'include' }));
    const submit = screen.getByRole('button', { name: 'Create account with Google' });
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Create Shuddle Arena password'), { target: { value: 'googlepassword' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'googlepassword' } });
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
    ['seven-character password', { Password: 'Court1!', 'Confirm password': 'Court1!' }],
    ['no symbol', { Password: 'Court1234', 'Confirm password': 'Court1234' }],
    ['no uppercase', { Password: 'court123!', 'Confirm password': 'court123!' }],
    ['no number', { Password: 'Courtside!', 'Confirm password': 'Courtside!' }],
    ['mismatched confirmation', { 'Confirm password': 'Different123!' }],
  ])('prevents submission with %s', async (_description, overrides) => {
    expect((await renderPasswordStep(overrides)).disabled).toBe(true);
  });

  it('requires agreement to terms', async () => {
    expect((await renderPasswordStep({}, false)).disabled).toBe(true);
  });

  it('accepts complete details with a strong matching password and ticks every rule', async () => {
    expect((await renderPasswordStep()).disabled).toBe(false);
    expect(document.querySelectorAll('#signup-password-rules li[data-met="true"]')).toHaveLength(5);
  });

  it('blocks an email that already has an account', async () => {
    authApi.emailAvailable.mockResolvedValue({ data: { available: false } });
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    const next = fillDetails();
    expect(await screen.findByText('An account with this email already exists.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign in instead' }).getAttribute('href')).toBe('/auth/login');
    expect(next.disabled).toBe(true);
    expect(authApi.emailAvailable).toHaveBeenCalledWith('alex@example.com');
  });

  it('shows actionable mismatch feedback and clears it when corrected', async () => {
    const submit = await renderPasswordStep({ 'Confirm password': 'Different123!' });
    expect(screen.getByRole('alert').textContent).toBe("Passwords don't match");
    fireEvent.change(screen.getByLabelText('Confirm password', { exact: true }), {
      target: { value: VALID_PASSWORDS.Password },
    });
    expect(screen.getByRole('alert').textContent).toBe('');
    expect(submit.disabled).toBe(false);
  });
});

describe('signup email verification', () => {
  it('emails a code, then creates the account with it', async () => {
    const send = vi.spyOn(authApi, 'requestSignupCode').mockResolvedValue({ data: { required: true } });
    const signup = vi.spyOn(authApi, 'signup').mockResolvedValue({ data: {} });
    fireEvent.click(await renderPasswordStep());
    expect(await screen.findByRole('heading', { name: 'Verify your email' })).toBeTruthy();
    expect(send).toHaveBeenCalledWith('alex@example.com', '');
    expect(screen.getByRole('button', { name: /Resend code in \d+s/ }).disabled).toBe(true);
    const verify = screen.getByRole('button', { name: 'Verify and create account' });
    expect(verify.disabled).toBe(true);
    fireEvent.paste(screen.getByLabelText('6-digit code'), { clipboardData: { getData: () => '123456' } });
    fireEvent.click(verify);
    expect(await screen.findByText("You're in!")).toBeTruthy();
    expect(signup).toHaveBeenCalledWith(expect.objectContaining({ email: 'alex@example.com', code: '123456' }));
    expect(signup.mock.calls[0][0].recaptchaToken).toBeUndefined();
  });

  it('keeps the user on the code step when the code is wrong', async () => {
    vi.spyOn(authApi, 'requestSignupCode').mockResolvedValue({ data: { required: true } });
    vi.spyOn(authApi, 'signup').mockRejectedValue(Object.assign(new Error('This code is invalid or expired.'), { code: 'INVALID_CODE' }));
    fireEvent.click(await renderPasswordStep());
    await screen.findByRole('heading', { name: 'Verify your email' });
    fireEvent.paste(screen.getByLabelText('6-digit code'), { clipboardData: { getData: () => '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Verify and create account' }));
    expect(await screen.findByText('This code is invalid or expired.')).toBeTruthy();
    expect(screen.getByLabelText('6-digit code').value).toBe('');
  });
});
