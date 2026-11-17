import { fail } from '../utils/http.js';

const invalid = message => fail(422, 'INVALID_CREDENTIALS', message);

async function call(provider, url, options) {
  try {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(10000) });
    return { status: response.status, body: await response.json().catch(() => ({})) };
  } catch {
    fail(503, 'VERIFICATION_UNAVAILABLE', `Could not reach ${provider} to check these credentials. Try again.`);
  }
}

/** Google answers a dummy auth code with invalid_grant only when the client ID and secret are a real pair. */
async function verifyGoogle({ clientId, clientSecret, redirectUri }) {
  if (!/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    invalid('The client ID must look like 1234567890-abc123.apps.googleusercontent.com.');
  }
  const { body } = await call('Google', 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri,
      grant_type: 'authorization_code', code: 'shuddle-credential-check',
    }),
  });
  if (body.error !== 'invalid_grant') invalid('Google rejected this client ID and secret. Check that both come from the same OAuth client.');
}

/** A token solved with the site key and accepted by the secret proves both keys belong to one reCAPTCHA pair. */
async function verifyRecaptcha({ siteKey, secretKey }, { token, remoteIp }) {
  if (!/^[\w-]{40}$/.test(siteKey)) invalid('The site key must be the 40-character key from the reCAPTCHA console.');
  if (!token) invalid('Complete the reCAPTCHA check below so the new keys can be tested.');
  const { body } = await call('Google reCAPTCHA', 'https://www.google.com/recaptcha/api/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ secret: secretKey, response: token, remoteip: remoteIp ?? '' }),
  });
  if (body.success === true) return;
  if (body['error-codes']?.includes('invalid-input-secret')) invalid('Google rejected the reCAPTCHA secret key.');
  invalid('The site key and secret key are not a matching v2 checkbox pair, or the check expired. Solve it again.');
}

/** The from address must be an active Brevo sender or belong to an authenticated Brevo domain. */
async function verifyBrevo({ apiKey, fromEmail }) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) invalid('Enter a valid from email address.');
  const headers = { Accept: 'application/json', 'api-key': apiKey };
  const senders = await call('Brevo', 'https://api.brevo.com/v3/senders', { headers });
  if (senders.status === 401) invalid(`Brevo rejected the API key${senders.body.message ? `: ${senders.body.message}` : '.'}`);
  if (senders.status !== 200) fail(503, 'VERIFICATION_UNAVAILABLE', 'Brevo could not check these credentials. Try again.');
  const email = fromEmail.toLowerCase();
  if (senders.body.senders?.some(sender => sender.active && sender.email?.toLowerCase() === email)) return;
  const domains = await call('Brevo', 'https://api.brevo.com/v3/senders/domains', { headers });
  const domain = email.split('@')[1];
  if (domains.body.domains?.some(entry => entry.authenticated && entry.domain_name?.toLowerCase() === domain)) return;
  invalid(`${fromEmail} is not an active sender or authenticated domain in this Brevo account.`);
}

const verifiers = { google: verifyGoogle, recaptcha: verifyRecaptcha, resend: verifyBrevo };

/** Check credentials against the provider before they are saved; throws 422 for fake or mismatched keys. */
export async function verifyIntegrationCredentials(name, credentials, context = {}) {
  await verifiers[name]?.(credentials, context);
}
