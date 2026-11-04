import { fail } from '../utils/http.js';
import { integrationState } from '../services/integrations.js';

/**
 * Verify Google reCAPTCHA v2 checkbox tokens when the integration is configured and enabled.
 * The token is removed before validation so existing strict request schemas stay unchanged.
 * Unconfigured reCAPTCHA (empty env and no override) is treated as disabled, not an error.
 */
export function recaptchaGuard(models, config) {
  return async (req, _res, next) => {
    const token = typeof req.body?.recaptchaToken === 'string' ? req.body.recaptchaToken.trim() : '';
    if (req.body && Object.hasOwn(req.body, 'recaptchaToken')) delete req.body.recaptchaToken;
    const state = await integrationState(models, config, 'recaptcha');
    if (!state?.enabled) return next();
    if (!token) fail(400, 'RECAPTCHA_REQUIRED', 'Complete the reCAPTCHA check to continue.');
    let result;
    try {
      const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          secret: state.credentials.secretKey, response: token, remoteip: req.ip ?? '',
        }),
      });
      if (!response.ok) fail(503, 'RECAPTCHA_UNAVAILABLE', 'reCAPTCHA verification is unavailable. Please try again.');
      result = await response.json();
    } catch (error) {
      if (error?.status) throw error;
      fail(503, 'RECAPTCHA_UNAVAILABLE', 'reCAPTCHA verification is unavailable. Please try again.');
    }
    if (result?.success !== true) fail(403, 'RECAPTCHA_FAILED', 'reCAPTCHA verification failed. Please try again.');
    next();
  };
}
