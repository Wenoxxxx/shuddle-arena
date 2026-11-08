function sender(value) {
  const match = value.match(/^(.*?)\s*<([^>]+)>$/);
  return match ? { name: match[1].trim(), email: match[2].trim() } : { email: value };
}

/** Send transactional mail through Brevo using the credentials configured for recovery. */
export async function sendBrevoEmail(credentials, { to, subject, textContent }) {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { 'api-key': credentials.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sender: sender(credentials.fromEmail), to: [{ email: to }], subject, textContent }),
  });
  if (!response.ok) throw new Error('Brevo rejected message');
}
