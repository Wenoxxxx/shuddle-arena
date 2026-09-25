import { describe, expect, it } from 'vitest';
import { generateInviteCode, isInviteCodeFormat, isInviteUsable, normalizeInviteCode } from './inviteCode';

describe('normalizeInviteCode', () => {
  it('trims surrounding whitespace', () => {
    expect(normalizeInviteCode('  482916 ')).toBe('482916');
  });

  it('coerces nullish input to empty string', () => {
    expect(normalizeInviteCode(null)).toBe('');
    expect(normalizeInviteCode(undefined)).toBe('');
  });
});

describe('isInviteCodeFormat', () => {
  it('accepts exactly six digits', () => {
    expect(isInviteCodeFormat('482916')).toBe(true);
    expect(isInviteCodeFormat(' 731054 ')).toBe(true);
  });

  it('rejects wrong length, letters, and symbols', () => {
    expect(isInviteCodeFormat('48291')).toBe(false);
    expect(isInviteCodeFormat('4829167')).toBe(false);
    expect(isInviteCodeFormat('48A916')).toBe(false);
    expect(isInviteCodeFormat('48-916')).toBe(false);
    expect(isInviteCodeFormat('')).toBe(false);
  });
});

describe('generateInviteCode', () => {
  it('produces six digits from a deterministic source', () => {
    const code = generateInviteCode(() => 0.5);
    expect(code).toBe('555555');
    expect(isInviteCodeFormat(code)).toBe(true);
  });

  it('produces varied codes across calls', () => {
    const codes = new Set(Array.from({ length: 50 }, () => generateInviteCode()));
    expect(codes.size).toBeGreaterThan(1);
    for (const code of codes) {
      expect(isInviteCodeFormat(code)).toBe(true);
    }
  });
});

describe('isInviteUsable', () => {
  const now = new Date('2026-09-14T08:00:00Z');

  it('accepts an active, unexpired invite', () => {
    expect(
      isInviteUsable({ status: 'active', expiresAt: '2026-09-20T00:00:00Z' }, now),
    ).toBe(true);
  });

  it('accepts an active invite without expiry', () => {
    expect(isInviteUsable({ status: 'active', expiresAt: null }, now)).toBe(true);
  });

  it('rejects redeemed, expired, and revoked invites', () => {
    expect(isInviteUsable({ status: 'redeemed', expiresAt: null }, now)).toBe(false);
    expect(isInviteUsable({ status: 'revoked', expiresAt: null }, now)).toBe(false);
    expect(
      isInviteUsable({ status: 'active', expiresAt: '2026-09-01T00:00:00Z' }, now),
    ).toBe(false);
  });

  it('rejects missing invites', () => {
    expect(isInviteUsable(null, now)).toBe(false);
    expect(isInviteUsable(undefined, now)).toBe(false);
  });
});
