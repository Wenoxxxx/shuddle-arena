import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SignUp from './SignUp';

vi.mock('../../lib/use-integration-status', () => ({ useIntegrationStatus: () => true }));
vi.mock('../../components/auth/RecaptchaCheckbox', () => ({ default: () => null }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState({}, '', '/'); });

const VALID_DETAILS = {
  'First name': 'Alex',
  'Last name': 'Player',
  'Email address': 'alex@example.com',
  Password: 'Court123',
  'Confirm password': 'Court123',
};

function renderDetails(overrides = {}, acceptTerms = true) {
  render(<MemoryRouter><SignUp /></MemoryRouter>);
  fireEvent.click(screen.getByRole('radio', { name: /Player/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  for (const [label, value] of Object.entries({ ...VALID_DETAILS, ...overrides })) {
    fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
  }
  if (acceptTerms) fireEvent.click(screen.getByRole('checkbox'));
  return screen.getByRole('button', { name: 'Create account' });
}

describe('signup submission validation', () => {
  it('restores Google sign-up and requires role and agreement without asking for a password', async () => {
    window.history.replaceState({}, '', '/auth/signup?google=complete');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ data: { email: 'google@example.com', role: null } }) });
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    expect(await screen.findByText(/Choose a role for google@example.com/)).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/google/pending', expect.objectContaining({ credentials: 'include' }));
    const submit = screen.getByRole('button', { name: 'Create account with Google' });
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /Player/ }));
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Create Shuddle Arena password'), { target: { value: 'GooglePassword123!' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'GooglePassword123!' } });
    expect(submit.disabled).toBe(false);
  });
  it('requires a role before starting Google signup and passes that role to OAuth', () => {
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    const google = screen.getByRole('link', { name: 'Continue with Google' });
    expect(google.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: /Court Owner/ }));
    expect(google.getAttribute('href')).toBe('/api/auth/google?role=court_owner');
    expect(google.getAttribute('aria-disabled')).not.toBe('true');
  });
  it('offers Google below account creation on the details step', () => {
    render(<MemoryRouter><SignUp /></MemoryRouter>);
    fireEvent.click(screen.getByRole('radio', { name: /Player/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const google = screen.getByRole('link', { name: 'Continue with Google' });
    expect(google.getAttribute('href')).toBe('/api/auth/google?role=player');
    expect(screen.getByRole('button', { name: 'Create account' }).compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it.each([
    ['empty first name', { 'First name': '' }],
    ['whitespace first name', { 'First name': '   ' }],
    ['empty last name', { 'Last name': '' }],
    ['whitespace last name', { 'Last name': '   ' }],
    ['empty email', { 'Email address': '' }],
    ['malformed email', { 'Email address': 'alex@example' }],
    ['empty password', { Password: '', 'Confirm password': '' }],
    ['seven-character password', { Password: 'Court12', 'Confirm password': 'Court12' }],
    ['mismatched confirmation', { 'Confirm password': 'Different123' }],
  ])('prevents submission with %s', (_description, overrides) => {
    expect(renderDetails(overrides).disabled).toBe(true);
  });

  it('requires agreement to terms', () => {
    expect(renderDetails({}, false).disabled).toBe(true);
  });

  it('accepts complete details with an eight-character matching password', () => {
    expect(renderDetails().disabled).toBe(false);
  });

  it('shows actionable mismatch feedback and clears it when corrected', () => {
    const submit = renderDetails({ 'Confirm password': 'Different123' });
    expect(screen.getByRole('alert').textContent).toBe("Passwords don't match");
    fireEvent.change(screen.getByLabelText('Confirm password', { exact: true }), {
      target: { value: VALID_DETAILS.Password },
    });
    expect(screen.getByRole('alert').textContent).toBe('');
    expect(submit.disabled).toBe(false);
  });
});
