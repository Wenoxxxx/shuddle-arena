function sender(value) {
  const match = value.match(/^(.*?)\s*<([^>]+)>$/);
  return match ? { name: match[1].trim(), email: match[2].trim() } : { email: value };
}

const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export function buildOtpEmailHtml({ heading, description, code, expiresIn }) {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="margin:0;padding:0;background:#f2f5f0;color:#172117;font-family:Arial,Helvetica,sans-serif">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f5f0;padding:36px 14px"><tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #e1e8df;border-radius:14px;overflow:hidden">
        <tr><td height="5" style="height:5px;background:#b9d653;font-size:0;line-height:0">&nbsp;</td></tr>
        <tr><td style="background:#0c6017;padding:24px 36px;color:#ffffff">
          <p style="margin:0;font-size:17px;font-weight:bold;letter-spacing:1.4px">SHUDDLE ARENA</p>
          <p style="margin:6px 0 0;color:#d8ead5;font-size:11px;letter-spacing:1.5px">ACCOUNT SECURITY</p>
        </td></tr>
        <tr><td style="padding:38px 36px 34px">
          <p style="margin:0 0 10px;color:#0c6017;font-size:12px;font-weight:bold;letter-spacing:1.3px">ONE-TIME CODE</p>
          <h1 style="margin:0 0 12px;color:#172117;font-size:26px;line-height:1.25">${escapeHtml(heading)}</h1>
          <p style="margin:0 0 26px;color:#536053;font-size:15px;line-height:1.6">${escapeHtml(description)}</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f8f1;border:1px solid #dce9d8;border-radius:10px">
            <tr><td align="center" style="padding:22px 12px 8px;color:#6e7d6b;font-size:11px;font-weight:bold;letter-spacing:1.5px">ENTER THIS CODE</td></tr>
            <tr><td align="center" style="padding:0 12px 20px;color:#0c6017;font-family:Consolas,'Courier New',monospace;font-size:34px;font-weight:bold;letter-spacing:9px">${escapeHtml(code)}</td></tr>
          </table>
          <p style="margin:18px 0 0;color:#536053;font-size:14px;line-height:1.5">This code expires in <strong style="color:#172117">${escapeHtml(expiresIn)}</strong>.</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:26px;background:#fff9e9;border-left:3px solid #d8aa36">
            <tr><td style="padding:13px 16px;color:#66552a;font-size:13px;line-height:1.55"><strong>Didn’t request this?</strong> Ignore this email. Never share your code with anyone.</td></tr>
          </table>
        </td></tr>
        <tr><td style="border-top:1px solid #edf0eb;padding:18px 36px;color:#748071;font-size:12px;line-height:1.5">Shuddle Arena<br>Play. Compete. Connect.</td></tr>
      </table>
    </td></tr></table>
  </body></html>`;
}

/** Send transactional mail through Brevo using the credentials configured for recovery. */
export async function sendBrevoEmail(credentials, { to, subject, textContent, htmlContent }) {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { 'api-key': credentials.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sender: sender(credentials.fromEmail), to: [{ email: to }], subject, textContent, ...(htmlContent ? { htmlContent } : {}) }),
  });
  if (!response.ok) throw new Error('Brevo rejected message');
}
