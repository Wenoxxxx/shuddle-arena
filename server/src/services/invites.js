import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** One-time signed invite links (new-changes.md Part 2): emailed Accept/Decline buttons. */
export function newInviteNonce() {
  return randomBytes(16).toString('hex');
}

function payload(entryId, userId, action, nonce, expiresAt) {
  return `${entryId}.${userId}.${action}.${nonce}.${expiresAt}`;
}

export function signInviteToken(config, { entryId, userId, action, nonce, expiresAt }) {
  const body = payload(entryId, userId, action, nonce, new Date(expiresAt).getTime());
  const signature = createHmac('sha256', config.SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function verifyInviteToken(config, { entryId, userId, action, nonce, expiresAt, token }) {
  if (!token || !nonce) return false;
  const parts = String(token).split('.');
  if (parts.length < 6) return false;
  const signature = parts.pop();
  const body = parts.join('.');
  const [tokenEntry, tokenUser, tokenAction, tokenNonce, tokenExpires] = parts;
  if (tokenEntry !== String(entryId) || tokenUser !== String(userId) || tokenAction !== action) return false;
  if (tokenNonce !== nonce) return false;
  if (Number(tokenExpires) !== new Date(expiresAt).getTime()) return false;
  if (Number(tokenExpires) <= Date.now()) return false;
  const expected = createHmac('sha256', config.SESSION_SECRET).update(body).digest('base64url');
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}
