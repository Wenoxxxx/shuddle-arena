import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildDecisionEmail, buildInviteEmail, buildPaymentEmail, buildUmpireCodeEmail, buildVerificationEmail,
} from '../src/services/tournament-mail.js';

const tournamentName = 'Metro Open';
const category = { type: 'doubles', gender: 'mixed' };
const paymentDeadline = '2030-05-25T02:00:00.000Z';
const entry = { tournamentName, category, entryCode: 'ENT-1234', playerNames: 'Ana / Ben', amount: 1000, paymentDeadline };

function assertDetails(email, destination, expectedDetails) {
  assert.doesNotMatch(`${email.subject}\n${email.textContent}`, /https?:\/\/|www\.|mailto:|\/(?:player|invite|documents)\//i);
  assert.ok(email.textContent.includes(`Sign in to ShuddleArena to proceed. ${destination}`));
  for (const detail of expectedDetails) assert.ok(email.textContent.includes(detail), `Expected email to include "${detail}"`);
}

describe('link-free tournament emails', () => {
  it('includes who invited the partner, the category, the fee and when to respond', () => {
    const email = buildInviteEmail({
      kind: 'partner', tournamentName, category, amount: 1000, inviterName: 'Ana', inviteeName: 'Ben', expiryText: 'May 25, 2030, 10:00 AM',
    });
    assertDetails(email, 'Open My entries', ['Invited by: Ana', 'Mixed · Doubles', 'Entry fee: PHP 1,000', 'Respond by: May 25']);
  });

  it('keeps entry approval and rejection details without publishing payment or document links', () => {
    const approved = buildDecisionEmail({ ...entry, decision: 'approved', payment: {
      gcashQrUrl: 'https://example.test/qr.png', bankDetails: 'Account 1234. https://example.test/pay',
    } });
    assertDetails(approved, 'Open My entries', ['Entry code: ENT-1234', 'Amount due: PHP 1,000', 'Payment deadline:', 'GCash QR: available in My entries.', 'Bank details: Account 1234.']);
    const rejected = buildDecisionEmail({
      ...entry, decision: 'rejected', rejectionReason: 'Incorrect category', rejectionNote: 'Choose Mixed Doubles. www.example.test/file',
    });
    assertDetails(rejected, 'Open My entries', ['Reason: Incorrect category', 'Note from the organizer: Choose Mixed Doubles.']);
  });

  it('keeps the payment reminder amount, deadline and entry code', () => {
    assertDetails(buildPaymentEmail({ ...entry, kind: 'reminder' }), 'Open My entries', ['Entry code: ENT-1234', 'Amount: PHP 1,000', 'Payment deadline:']);
  });

  it('includes umpire assignment details and preserves leading zeroes in the code', () => {
    const email = buildUmpireCodeEmail({
      tournamentName, courtName: 'Court 2', day: '2030-05-25', code: '001234', expiresAt: paymentDeadline,
      match: { round: 'Final', matchNumber: 1 },
    });
    assertDetails(email, 'Open Umpire', ['Court: Court 2', 'Court day: 2030-05-25', 'Match: Final 1', 'Umpire code: 001234', 'Expires:']);
  });

  it('includes the player ID on approval and the reason and note on rejection', () => {
    const approved = buildVerificationEmail({ kind: 'approved', name: 'Ana', tournamentPlayerId: 'TP-1234' });
    assertDetails(approved, 'Open Tournaments', ['Tournament Player ID: TP-1234']);
    const rejected = buildVerificationEmail({
      kind: 'rejected', name: 'Ana', reasonLabel: 'Unreadable ID', note: 'Upload a clearer photo.',
    });
    assertDetails(rejected, 'Open your profile', ['Reason: Unreadable ID', 'Note from the reviewer: Upload a clearer photo.']);
  });
});
