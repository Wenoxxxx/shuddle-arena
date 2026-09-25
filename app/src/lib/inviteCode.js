// Organizer invite codes — 6-digit codes per system spec §4.4/§5.1.
// Main Organizer issues a code; a Player redeems it to unlock Co-Organizer
// access for one tournament (organizer_invites collection).

export const INVITE_CODE_LENGTH = 6;
const CODE_DIGITS = '0123456789';

// randomSource must return a float in [0, 1). Defaults to crypto, falls back
// to Math.random only where WebCrypto is unavailable.
export function generateInviteCode(randomSource) {
  const rand =
    randomSource ??
    (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
      ? () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296
      : Math.random);
  let code = '';
  for (let i = 0; i < INVITE_CODE_LENGTH; i += 1) {
    code += CODE_DIGITS[Math.floor(rand() * CODE_DIGITS.length)];
  }
  return code;
}

export function normalizeInviteCode(input) {
  return String(input ?? '').trim();
}

// Format only — exactly 6 digits. Redemption rules live in isInviteUsable.
export function isInviteCodeFormat(code) {
  return /^[0-9]{6}$/.test(normalizeInviteCode(code));
}

// Mirrors organizer_invites validator: active status + unexpired.
export function isInviteUsable(invite, now = new Date()) {
  if (!invite || invite.status !== 'active') return false;
  if (invite.expiresAt && new Date(invite.expiresAt) <= now) return false;
  return true;
}
