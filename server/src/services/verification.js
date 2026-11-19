import { randomInt } from 'node:crypto';

/** Tournament Player verification (new-changes.md Part 1): two tiers, Super Admin review. */
export const VERIFICATION_STATUSES = ['none', 'pending', 'verified', 'rejected'];
export const VERIFICATION_REJECTION_REASONS = {
  id_unclear: 'ID unclear or not matching the name',
  birth_certificate_issue: 'Birth certificate missing or not matching',
  guardian_id_missing: 'Guardian ID missing',
  incomplete_information: 'Incomplete information',
  possible_duplicate: 'Possible duplicate',
  other: 'Other',
};
export const CHANGE_REQUEST_REASONS = {
  marriage: 'Marriage',
  legal_name_change: 'Legally changed name',
  correction: 'Correction of an error in my name or sex',
  other: 'Other (explain)',
};
export const CHANGE_DECISION_REASONS = {
  ...VERIFICATION_REJECTION_REASONS,
  duplicate_identity: 'Another verified player already has this name and birthdate',
};
export const VERIFICATION_OVERDUE_HOURS = 24;
export const MAX_CHANGE_REQUESTS_PER_MONTH = 3;

const TP_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateTournamentPlayerId() {
  let suffix = '';
  for (let i = 0; i < 8; i += 1) suffix += TP_ALPHABET[randomInt(TP_ALPHABET.length)];
  return `TP-${suffix}`;
}

function normalizeName(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Duplicate rule: full name + birthdate only. Middle name and suffix are ignored.
 * Returns null when the key cannot be built (missing name or birthdate).
 */
export function identityKey({ firstName, lastName, birthdate }) {
  const first = normalizeName(firstName);
  const last = normalizeName(lastName);
  const day = birthdate instanceof Date && !Number.isNaN(birthdate.getTime())
    ? birthdate.toISOString().slice(0, 10)
    : typeof birthdate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(birthdate)
      ? birthdate
      : null;
  if (!first || !last || !day) return null;
  return `${last}|${first}|${day}`;
}

export function isVerificationOverdue(submittedAt, now = new Date()) {
  if (!submittedAt) return false;
  return now.getTime() - new Date(submittedAt).getTime() > VERIFICATION_OVERDUE_HOURS * 3600000;
}

/** Proofs required for a name/sex change request. Name changes always need a new valid IDtoo. */
export function requiredChangeProofs(reason, nameChanged) {
  const proofs = [];
  if (reason === 'marriage') proofs.push('marriage_certificate');
  else if (reason === 'legal_name_change') proofs.push('court_order');
  else if (reason === 'correction') proofs.push('corrected_birth_certificate');
  if (nameChanged) proofs.push('new_valid_id');
  return proofs;
}
