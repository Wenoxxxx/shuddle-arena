import { sendBrevoEmail } from './brevo.js';
import { integrationEnabled, resendSettings } from './integrations.js';

const GENDERS = { mens: "Men's", womens: "Women's", mixed: 'Mixed' };

export const devOutbox = [];

function money(amount, currency = 'PHP') {
  if (amount == null || amount === '') return '';
  return `${currency} ${Number(amount).toLocaleString('en-PH')}`;
}

function date(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value));
}

function categoryName(category) {
  if (!category) return 'Tournament category';
  const gender = GENDERS[category.gender] ?? category.gender ?? '';
  const type = category.type === 'doubles' ? 'Doubles' : 'Singles';
  return [gender, type, category.ageGroup, category.levelLabel].filter(Boolean).join(' · ');
}

/** Plain-text approval or rejection letter; never includes ID images or document links. */
export function buildDecisionEmail({
  decision, entryCode, playerNames, tournamentName, category, teamName,
  amount, currency, paymentDeadline, payment = {}, contactPerson = {},
  rejectionReason, rejectionNote,
}) {
  const approved = decision === 'approved';
  const subject = approved
    ? `Entry approved${entryCode ? ` (${entryCode})` : ''} · ${tournamentName}`
    : `Entry rejected · ${tournamentName}`;
  const lines = [
    approved ? 'Your tournament entry was approved.' : 'Your tournament entry was rejected.',
    '',
    `Tournament: ${tournamentName}`,
    `Players: ${playerNames}`,
    `Category: ${categoryName(category)}`,
    `Team / club: ${teamName || 'None'}`,
  ];

  if (approved) {
    lines.push(`Entry code: ${entryCode}`);
    lines.push(`Status: Approved (slot held until the payment deadline)`);
    if (amount != null) lines.push(`Amount due: ${money(amount, currency)}`);
    if (paymentDeadline) lines.push(`Payment deadline: ${date(paymentDeadline)}`);
    lines.push('');
    lines.push('Payment details:');
    if (payment.gcashQrUrl) lines.push(`GCash QR: ${payment.gcashQrUrl}`);
    if (payment.bankDetails) lines.push(`Bank details: ${payment.bankDetails}`);
    if (!payment.gcashQrUrl && !payment.bankDetails) {
      lines.push('The organizer has not published payment details yet; please contact them.');
    }
    if (payment.refundPolicyText) lines.push(`Refund policy: ${payment.refundPolicyText}`);
    lines.push('');
    lines.push('Next step: open My entries to review this entry and submit your payment proof before the deadline. Your slot is released if payment is not made in time.');
  } else {
    lines.push(`Status: Rejected`);
    if (rejectionReason) lines.push(`Reason: ${rejectionReason}`);
    if (rejectionNote) lines.push(`Note from the organizer: ${rejectionNote}`);
    lines.push('');
    lines.push('Next steps: correct the issue described above, then submit a new entry if registration is still open. If the problem is with your ID or other required document, re-upload it on your profile before entering again.');
  }

  const contact = [contactPerson.name, contactPerson.phone, contactPerson.email].filter(Boolean).join(' · ');
  if (contact) {
    lines.push('');
    lines.push(`Contact person: ${contact}`);
  }
  lines.push('');
  lines.push('View My entries: /player/entries');

  return { subject, textContent: lines.join('\n') };
}

/**
 * Deliver one letter. Outside production nothing is sent: the message is logged and
 * kept in `devOutbox` so the decision can be tested without real email.
 */
export async function deliverTournamentEmail(models, config, { to, subject, textContent }) {
  if (!to) return { delivered: false, reason: 'missing_recipient' };
  if (config.NODE_ENV !== 'production') {
    devOutbox.push({ to, subject, textContent, sentAt: new Date() });
    if (devOutbox.length > 50) devOutbox.shift();
    console.info(`[mail:dev] to=${to} subject="${subject}"\n${textContent}\n`);
    return { delivered: false, dev: true };
  }

  const { credentials } = await resendSettings(models, config);
  if (!credentials.apiKey || !credentials.fromEmail || !await integrationEnabled(models, 'resend')) {
    console.warn(`[mail] skipped to=${to}: Brevo is not configured or is under maintenance`);
    return { delivered: false, reason: 'not_configured' };
  }
  try {
    await sendBrevoEmail(credentials, { to, subject, textContent });
    return { delivered: true };
  } catch (error) {
    console.warn(`[mail] delivery failed to=${to}: ${error.message}`);
    return { delivered: false, reason: 'delivery_failed' };
  }
}
