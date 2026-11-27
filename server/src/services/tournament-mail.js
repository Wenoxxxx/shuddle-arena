import { sendBrevoEmail } from './brevo.js';
import { integrationEnabled, resendSettings } from './integrations.js';

const GENDERS = { mens: "Men's", womens: "Women's", mixed: 'Mixed' };

export const devOutbox = [];

const signIn = 'Sign in to ShuddleArena to proceed.';

function detailsEmail(subject, lines) {
  const withoutLinks = value => value.replace(/\b(?:https?:\/\/|www\.|mailto:)[^\s<>"']+/gi, '').trimEnd();
  return { subject: withoutLinks(subject), textContent: lines.map(withoutLinks).join('\n') };
}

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
    if (payment.gcashQrUrl) lines.push('GCash QR: available in My entries.');
    if (payment.bankDetails) lines.push(`Bank details: ${payment.bankDetails}`);
    if (!payment.gcashQrUrl && !payment.bankDetails) {
      lines.push('The organizer has not published payment details yet; please contact them.');
    }
    if (payment.refundPolicyText) lines.push(`Refund policy: ${payment.refundPolicyText}`);
  } else {
    lines.push(`Status: Rejected`);
    if (rejectionReason) lines.push(`Reason: ${rejectionReason}`);
    if (rejectionNote) lines.push(`Note from the organizer: ${rejectionNote}`);
  }

  const contact = [contactPerson.name, contactPerson.phone, contactPerson.email].filter(Boolean).join(' · ');
  if (contact) {
    lines.push('');
    lines.push(`Contact person: ${contact}`);
  }
  lines.push('', approved
    ? `${signIn} Open My entries to review the payment details and submit your proof before the deadline. Your slot is released if payment is not made in time.`
    : `${signIn} Open My entries to review the decision. Correct the issue and submit a new entry if registration is still open. If a required document needs correction, update it in your profile first.`);
  return detailsEmail(subject, lines);
}

/**
 * Deliver one letter. Outside production nothing is sent: the message is logged and
 * kept in `devOutbox` so the decision can be tested without real email.
 */
export async function deliverTournamentEmail(models, config, { to, subject, textContent, privateContent = false }) {
  if (!to) return { delivered: false, reason: 'missing_recipient' };
  if (config.NODE_ENV !== 'production') {
    devOutbox.push({ to, subject, textContent, sentAt: new Date() });
    if (devOutbox.length > 50) devOutbox.shift();
    console.info(`[mail:dev] to=${to} subject="${subject}"${privateContent ? '' : `\n${textContent}\n`}`);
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

/** Payment-stage letters: reminder, expired, ready to compete (confirmed), and proof rejected. */
export function buildPaymentEmail({
  kind, tournamentName, entryCode, playerNames, category, teamName, amount, currency,
  paymentDeadline, reasonLabel, note, contactPerson = {}, resubmitAllowed = false,
}) {
  const deadline = date(paymentDeadline);
  const subjects = {
    reminder: `Payment due soon (${entryCode}) · ${tournamentName}`,
    expired: `Entry expired (${entryCode}) · ${tournamentName}`,
    confirmed: `Payment confirmed, ready to compete (${entryCode}) · ${tournamentName}`,
    rejected: `Payment proof rejected (${entryCode}) · ${tournamentName}`,
  };
  const intros = {
    reminder: `Payment for your entry is due ${deadline ? `by ${deadline}` : 'soon'}. Your slot is held until then.`,
    expired: 'Your entry expired because payment was not received by the deadline. The slot has been released.',
    confirmed: 'Your payment is confirmed. You are ready to compete.',
    rejected: resubmitAllowed
      ? 'The payment proof for your entry was rejected. You can send a new proof before the deadline.'
      : 'The payment proof for your entry was rejected, and the deadline has passed, so the entry has expired.',
  };
  const lines = [
    intros[kind],
    '',
    `Entry code: ${entryCode}`,
    `Tournament: ${tournamentName}`,
    `Players: ${playerNames}`,
    `Category: ${categoryName(category)}`,
    `Team / club: ${teamName || 'None'}`,
  ];
  if (amount != null && kind !== 'expired') lines.push(`Amount: ${money(amount, currency)}`);
  if (deadline && (kind === 'reminder' || kind === 'rejected')) lines.push(`Payment deadline: ${deadline}`);
  if (reasonLabel) lines.push(`Reason: ${reasonLabel}`);
  if (note) lines.push(`Note from the organizer: ${note}`);
  const contact = [contactPerson.name, contactPerson.phone, contactPerson.email].filter(Boolean).join(' · ');
  if (contact) {
    lines.push('');
    lines.push(`Contact person: ${contact}`);
  }
  lines.push('');
  if (kind === 'reminder') {
    lines.push(`${signIn} Open My entries to view the payment details and submit your proof before the deadline.`);
    return detailsEmail(subjects[kind], lines);
  }
  lines.push('View My entries: /player/entries');
  return { subject: subjects[kind], textContent: lines.join('\n') };
}

/**
 * Withdrawal, refund and tournament-status letters. Plain text, same layout as the
 * other tournament letters: an intro, entry facts, optional remarks, contact person.
 */
export function buildNoticeEmail({
  subject, intro, tournamentName, entryCode, playerNames, category, teamName,
  details = [], note, contactPerson = {}, link = '/player/entries',
}) {
  const lines = [intro, ''];
  if (entryCode) lines.push(`Entry code: ${entryCode}`);
  lines.push(`Tournament: ${tournamentName}`);
  if (playerNames) lines.push(`Players: ${playerNames}`);
  if (category) lines.push(`Category: ${categoryName(category)}`);
  if (entryCode) lines.push(`Team / club: ${teamName || 'None'}`);
  for (const detail of details.filter(Boolean)) lines.push(detail);
  if (note) lines.push(`Note from the organizer: ${note}`);
  const contact = [contactPerson.name, contactPerson.phone, contactPerson.email].filter(Boolean).join(' · ');
  if (contact) lines.push('', `Contact person: ${contact}`);
  lines.push('', `View: ${link}`);
  return { subject: `${subject} · ${tournamentName}`, textContent: lines.join('\n') };
}

export const formatMoney = money;
export const formatManilaDate = date;

/** Doubles partner or register-another-player invitation. */
export function buildInviteEmail({
  kind, inviterName, inviterTeam, inviterCity, inviteeName, tournamentName, category,
  amount, currency, expiryText,
}) {
  const subject = kind === 'partner'
    ? `Doubles partner invite · ${tournamentName}`
    : `Tournament entry invite · ${tournamentName}`;
  const lines = [
    kind === 'partner'
      ? `Hi ${inviteeName || 'player'}, ${inviterName} invited you to be their doubles partner.`
      : `Hi ${inviteeName || 'player'}, ${inviterName} invited you to confirm a tournament entry they submitted for you.`,
    '',
    `Tournament: ${tournamentName}`,
    `Invited by: ${inviterName}${inviterTeam && inviterTeam !== 'None' ? ` (${inviterTeam})` : ''}${inviterCity ? ` · ${inviterCity}` : ''}`,
    `Category: ${categoryName(category)}`,
    ...(amount != null ? [`Entry fee: ${money(amount, currency)}`] : []),
    `${inviterName} pays the full fee.`,
    `Respond by: ${expiryText} (Manila time)`,
    '',
    `${signIn} Open My entries to accept or decline the invitation before it expires.`,
  ];
  return detailsEmail(subject, lines);
}

export function buildUmpireCodeEmail({ tournamentName, courtName, day, code, expiresAt, match, invitation = false }) {
  return detailsEmail(`Umpire code · ${tournamentName}`, [
    invitation ? 'You have an invitation to umpire this tournament.' : 'Your one-time umpire code is ready.',
    '',
    `Tournament: ${tournamentName}`,
    `Court: ${courtName}`,
    `Court day: ${day} (Manila time)`,
    ...(match ? [`Match: ${match.round} ${match.matchNumber}`] : []),
    `Umpire code: ${code}`,
    `Expires: ${date(expiresAt)} (Manila time)`,
    '',
    invitation
      ? `${signIn} Open Umpire to accept the invitation and enter the code on your court day.`
      : `${signIn} Open Umpire to enter the code on your court day.`,
  ]);
}

/** Accept / decline / expiry / cancellation notices to both sides of an invite. */
export function buildInviteNoticeEmail({ kind, event, tournamentName, playerNames, category, entryCode, note }) {
  const subjects = {
    accepted: `Partner invite accepted · ${tournamentName}`,
    declined: `Partner invite declined · ${tournamentName}`,
    expired: `Partner invite expired · ${tournamentName}`,
    cancelled: `Doubles entry cancelled · ${tournamentName}`,
  };
  const intros = {
    accepted: 'The invite was accepted. The entry is now under review.',
    declined: 'The invite was declined. The entry was cancelled and the slot released.',
    expired: 'The invite expired without an answer. The entry was cancelled and the slot released.',
    cancelled: 'The entry was cancelled by the submitter before the invite was answered.',
  };
  const lines = [
    intros[event] ?? event,
    '',
    `Tournament: ${tournamentName}`,
    playerNames ? `Players: ${playerNames}` : '',
    category ? `Category: ${categoryName(category)}` : '',
    entryCode ? `Entry code: ${entryCode}` : '',
    note ? `Note: ${note}` : '',
    '',
    'View My entries: /player/entries',
  ].filter(Boolean);
  return { subject: subjects[event] ?? `${kind} invite update · ${tournamentName}`, textContent: lines.join('\n') };
}

/** Tournament Player verification letters: approval with TP ID, rejection, overdue reminder. Never includes documents. */
export function buildVerificationEmail({ kind, name, tournamentPlayerId, reasonLabel, note, count, oldestSubmittedAt, hours }) {
  if (kind === 'approved') {
    return detailsEmail(`Tournament Player verified (${tournamentPlayerId})`, [
      `Hi ${name || 'player'}, your Tournament Player verification was approved.`,
      '',
      `Tournament Player ID: ${tournamentPlayerId}`,
      '',
      `${signIn} Open Tournaments to choose a category and enter.`,
    ]);
  }
  if (kind === 'rejected') {
    return detailsEmail('Tournament Player verification needs correction', [
      `Hi ${name || 'player'}, your Tournament Player verification was rejected.`,
      '',
      ...(reasonLabel ? [`Reason: ${reasonLabel}`] : []),
      ...(note ? [`Note from the reviewer: ${note}`] : []),
      '',
      `${signIn} Open your profile to make the corrections and resubmit your verification. You can enter tournaments once you’re approved.`,
    ]);
  }
  if (kind === 'change_approved') {
    return {
      subject: 'Name/sex change approved',
      textContent: [
        `Hi ${name || 'player'}, your name/sex change request was approved.`,
        '',
        'The new values now show everywhere, including past results. Your verified status and Tournament Player ID are unchanged.',
        '',
        'View: /player/profile',
      ].join('\n'),
    };
  }
  if (kind === 'change_rejected') {
    return {
      subject: 'Name/sex change needs correction',
      textContent: [
        `Hi ${name || 'player'}, your name/sex change request was rejected.`,
        '',
        reasonLabel ? `Reason: ${reasonLabel}` : '',
        note ? `Note from the reviewer: ${note}` : '',
        '',
        'View: /player/profile',
      ].filter(Boolean).join('\n'),
    };
  }
  return {
    subject: `Tournament verification overdue (${count} pending over ${hours}h)`,
    textContent: [
      `${count} Tournament Player verification request(s) have been waiting over ${hours} hours.`,
      oldestSubmittedAt ? `Oldest submitted: ${date(oldestSubmittedAt)}` : '',
      '',
      'Open the staff verification queue to review them oldest first. Requests show "usually confirmed within 24 hours" to players.',
      '',
      'View: /staff/verifications',
    ].filter(Boolean).join('\n'),
  };
}
