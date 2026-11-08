import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import RecaptchaCheckbox from './RecaptchaCheckbox';
import { authApi } from '../../lib/api';

vi.mock('../../lib/api', () => ({ authApi: { recaptcha: vi.fn() } }));

let options;
let grecaptcha;

beforeEach(() => {
  authApi.recaptcha.mockResolvedValue({ data: { enabled: true, siteKey: 'site-key' } });
  options = {};
  grecaptcha = {
    render: vi.fn((_node, config) => { options = config; return 0; }),
    execute: vi.fn(() => { options.callback('token-123'); return Promise.resolve(); }),
    reset: vi.fn(),
  };
  window.grecaptcha = grecaptcha;
});

afterEach(() => {
  cleanup();
  delete window.grecaptcha;
  vi.clearAllMocks();
});

describe('RecaptchaCheckbox', () => {
  it('renders a custom checkbox and reports the token after verification', async () => {
    const onToken = vi.fn();
    render(<RecaptchaCheckbox onToken={onToken} onRequiredChange={() => {}} />);

    const checkbox = await screen.findByRole('checkbox', { name: "I'm not a robot" });
    await waitFor(() => expect(options.size).toBe('invisible'));
    expect(checkbox.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(checkbox);

    expect(grecaptcha.execute).toHaveBeenCalledWith(0);
    await waitFor(() => expect(checkbox.getAttribute('aria-checked')).toBe('true'));
    expect(checkbox.textContent).toContain('Verified');
    expect(onToken).toHaveBeenCalledWith('token-123');
  });

  it('stays hidden until the form is complete', () => {
    const { container } = render(<RecaptchaCheckbox onToken={() => {}} visible={false} />);
    expect(container.querySelector('.auth-recaptcha')).toBeNull();
    expect(grecaptcha.render).not.toHaveBeenCalled();
  });
});
