import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SignUp from './SignUp';
import { authApi } from '../../lib/api';
import { TERMS_VERSION } from '../../lib/legal-documents';

vi.mock('../../lib/use-integration-status', () => ({ useIntegrationStatus: () => true }));
vi.mock('../../components/auth/RecaptchaCheckbox', () => ({ default: () => null }));

// The signup flow waits on the email-availability debounce, so it needs more than the default budget on a loaded machine.
vi.setConfig({ testTimeout: 15000 });

beforeEach(() => {
  vi.spyOn(authApi, 'emailAvailable').mockResolvedValue({ data: { available: true } });
  vi.spyOn(authApi, 'requestSignupCode').mockResolvedValue({ data: { required: true } });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); sessionStorage.clear(); window.history.replaceState({}, '', '/'); });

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

async function continueToVerification() {
  const next = fillDetails();
  await screen.findByText('Email is available.');
  fireEvent.click(next);
}

// The email code comes before the password, so every password test walks the code step first.
async function sendCodeAndContinue() {
  fireEvent.click(screen.getByRole('button', { name: 'Send verification code' }));
  const codeInput = await screen.findByLabelText('6-digit code');
  fireEvent.paste(codeInput, { clipboardData: { getData: () => '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue to password' }));
}

async function renderPasswordStep(passwordOverrides = {}, acceptTerms = true) {
  render(<MemoryRouter><SignUp /></MemoryRouter>);
  await continueToVerification();
  await sendCodeAndContinue();
  for (const [label, value] of Object.entries({ ...VALID_PASSWORDS, ...passwordOverrides })) {
    fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
  }
  if (acceptTerms) fireEvent.click(screen.getByRole('checkbox'));
  return screen.getByRole('button', { name: 'Create account' });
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

    await continueToVerification();

    const step2 = within(document.querySelector('.auth-step[aria-hidden="false"]'));
    expect(screen.getByRole('progressbar', { name: 'Signup progress' }).getAttribute('aria-valuenow')).toBe('2');
    // The email code comes before the password.
    expect(step2.getByRole('heading', { name: 'Verify your email' })).toBeTruthy();
    expect(step2.queryByLabelText('Password', { exact: true })).toBeNull();

    await sendCodeAndContinue();

    const step3 = within(document.querySelector('.auth-step[aria-hidden="false"]'));
    expect(screen.getByRole('progressbar', { name: 'Signup progress' }).getAttribute('aria-valuenow')).toBe('3');
    expect(step3.getByLabelText('Password', { exact: true })).toBeTruthy();
    expect(step3.getByLabelText('Confirm password', { exact: true })).toBeTruthy();
    expect(step3.queryByLabelText('Email address')).toBeNull();
  });

  it('can go back to the details step', async () => {
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    await continueToVerification();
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

  it('opens the terms in a modal from the consent row', async () => {
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    await continueToVerification();
    await sendCodeAndContinue();
    fireEvent.click(screen.getByRole('button', { name: 'Terms of Service' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Acceptance of these Terms');
    // The modal hides the rest of the page, so close it before opening the other document.
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Privacy Policy' }));
    expect((await screen.findByRole('dialog')).textContent).toContain('What we collect');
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
  it('emails a code first, then creates the account with it', async () => {
    const send = vi.spyOn(authApi, 'requestSignupCode').mockResolvedValue({ data: { required: true } });
    const signup = vi.spyOn(authApi, 'signup').mockResolvedValue({ data: {} });
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    await continueToVerification();
    // The code step comes before the password step.
    expect(screen.getByRole('heading', { name: 'Verify your email' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send verification code' }));
    expect(await screen.findByLabelText('6-digit code')).toBeTruthy();
    expect(send).toHaveBeenCalledWith('alex@example.com', '');
    expect(screen.getByRole('button', { name: /Resend code in \d+s/ }).disabled).toBe(true);
    const advance = screen.getByRole('button', { name: 'Continue to password' });
    expect(advance.disabled).toBe(true);
    fireEvent.paste(screen.getByLabelText('6-digit code'), { clipboardData: { getData: () => '123456' } });
    fireEvent.click(advance);
    // Password step, then the account is created with the code.
    fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'Court123!' } });
    fireEvent.change(screen.getByLabelText('Confirm password', { exact: true }), { target: { value: 'Court123!' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText("You're in!")).toBeTruthy();
    expect(signup).toHaveBeenCalledWith(expect.objectContaining({ email: 'alex@example.com', code: '123456' }));
    expect(signup.mock.calls[0][0].recaptchaToken).toBeUndefined();
    expect(signup.mock.calls[0][0].termsVersion).toBe(TERMS_VERSION);
  });

  it('keeps the code box usable when the request is rate limited', async () => {
    vi.spyOn(authApi, 'requestSignupCode').mockRejectedValue(Object.assign(new Error('Too many requests; try again later'), { code: 'RATE_LIMITED' }));
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    await continueToVerification();
    fireEvent.click(screen.getByRole('button', { name: 'Send verification code' }));
    expect(await screen.findByText(/Too many code requests from this network/)).toBeTruthy();
    // The box stays open so a code that already arrived can still be entered.
    expect(screen.getByLabelText('6-digit code')).toBeTruthy();
  });

  it('does not spend another code request when the Google page reloads', async () => {
    window.history.replaceState({}, '', '/auth/signup?google=complete');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ data: { email: 'google@example.com', role: null, codeRequired: true } }) });
    const send = vi.spyOn(authApi, 'requestGoogleCode').mockResolvedValue({ data: { required: true } });
    const { unmount } = render(<MemoryRouter><SignUp /></MemoryRouter>);
    await screen.findByRole('heading', { name: 'Verify your email' });
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    unmount();
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    await screen.findByRole('heading', { name: 'Verify your email' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('sends the user back to the code step when the code is wrong', async () => {
    vi.spyOn(authApi, 'signup').mockRejectedValue(Object.assign(new Error('This code is invalid or expired.'), { code: 'INVALID_CODE' }));
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    await continueToVerification();
    await sendCodeAndContinue();
    fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'Court123!' } });
    fireEvent.change(screen.getByLabelText('Confirm password', { exact: true }), { target: { value: 'Court123!' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('This code is invalid or expired.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Verify your email' })).toBeTruthy();
    expect(screen.getByLabelText('6-digit code').value).toBe('');
  });
});
