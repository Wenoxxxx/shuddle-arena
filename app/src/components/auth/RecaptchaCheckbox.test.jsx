import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import RecaptchaCheckbox from './RecaptchaCheckbox';
import { authApi } from '../../lib/api';

vi.mock('../../lib/api', () => ({ authApi: { recaptcha: vi.fn() } }));

// The component renders Google's standard v2 "I'm not a robot" widget (explicit render).
// grecaptcha is stubbed, so the test checks the wiring: render options, token and expiry callbacks.
let options;
let grecaptcha;

beforeEach(() => {
  authApi.recaptcha.mockResolvedValue({ data: { enabled: true, siteKey: 'site-key' } });
  options = null;
  grecaptcha = {
    render: vi.fn((_node, config) => { options = config; return 0; }),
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
  it('renders the v2 checkbox widget and reports the token from Google', async () => {
    const onToken = vi.fn();
    const onRequiredChange = vi.fn();
    render(<RecaptchaCheckbox onToken={onToken} onRequiredChange={onRequiredChange} />);

    await waitFor(() => expect(grecaptcha.render).toHaveBeenCalledTimes(1));
    expect(onRequiredChange).toHaveBeenCalledWith(true);
    expect(options.sitekey).toBe('site-key');
    expect(options.theme).toBe('light');

    options.callback('token-123');
    expect(onToken).toHaveBeenLastCalledWith('token-123');
    options['expired-callback']();
    expect(onToken).toHaveBeenLastCalledWith('');
  });

  it('renders again after a reset, using an element Google has not seen', async () => {
    const seen = new Set();
    grecaptcha.render.mockImplementation(node => {
      if (seen.has(node)) throw new Error('reCAPTCHA has already been rendered in this element');
      seen.add(node);
      return seen.size;
    });
    const onToken = () => {};
    const { rerender, queryByRole } = render(<RecaptchaCheckbox onToken={onToken} resetSignal={0} />);
    await waitFor(() => expect(grecaptcha.render).toHaveBeenCalledTimes(1));
    rerender(<RecaptchaCheckbox onToken={onToken} resetSignal={1} />);
    await waitFor(() => expect(grecaptcha.render).toHaveBeenCalledTimes(2));
    expect(seen.size).toBe(2);
    expect(queryByRole('alert')).toBeNull();
  });

  it('is not required and renders nothing when reCAPTCHA is disabled', async () => {
    authApi.recaptcha.mockResolvedValue({ data: { enabled: false } });
    const onRequiredChange = vi.fn();
    const { container } = render(<RecaptchaCheckbox onToken={() => {}} onRequiredChange={onRequiredChange} />);
    await waitFor(() => expect(onRequiredChange).toHaveBeenCalledWith(false));
    expect(grecaptcha.render).not.toHaveBeenCalled();
    expect(container.querySelector('.auth-recaptcha')).toBeNull();
  });

  it('stays hidden until the form is complete', () => {
    const { container } = render(<RecaptchaCheckbox onToken={() => {}} visible={false} />);
    expect(container.querySelector('.auth-recaptcha')).toBeNull();
    expect(grecaptcha.render).not.toHaveBeenCalled();
  });
});
