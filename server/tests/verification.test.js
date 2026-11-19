import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  identityKey,
  generateTournamentPlayerId,
  isVerificationOverdue,
  VERIFICATION_OVERDUE_HOURS,
} from '../src/services/verification.js';

describe('tournament player identity key', () => {
  it('normalizes full name plus birthdate only', () => {
    const base = identityKey({ firstName: 'Maria', lastName: 'De la Cruz', birthdate: '2005-03-07' });
    assert.equal(base, 'de la cruz|maria|2005-03-07');
  });

  it('ignores middle name, suffix, case, accents, punctuation and extra spaces', () => {
    const plain = identityKey({ firstName: 'Jose', lastName: 'Rizal', birthdate: '2000-01-01' });
    const noisy = identityKey({ firstName: '  JOSÉ!! ', lastName: '  rizal ', birthdate: '2000-01-01' });
    assert.equal(plain, noisy);
    assert.equal(plain, 'rizal|jose|2000-01-01');
  });

  it('returns null when the key cannot be built', () => {
    assert.equal(identityKey({ firstName: '', lastName: 'Rizal', birthdate: '2000-01-01' }), null);
    assert.equal(identityKey({ firstName: 'Jose', lastName: 'Rizal', birthdate: '' }), null);
  });
});

describe('tournament player id', () => {
  it('uses TP-XXXXXXXX with unambiguous characters', () => {
    for (let i = 0; i < 50; i += 1) {
      const id = generateTournamentPlayerId();
      assert.match(id, /^TP-[A-Z2-9]{8}$/);
      assert.ok(!/[01ILO]/.test(id), `ambiguous character in ${id}`);
    }
    assert.equal(new Set(Array.from({ length: 50 }, generateTournamentPlayerId)).size > 1, true);
  });
});

describe('verification overdue marker', () => {
  it('marks requests older than 24 hours', () => {
    const old = new Date(Date.now() - (VERIFICATION_OVERDUE_HOURS + 1) * 3600000);
    const fresh = new Date(Date.now() - 3600000);
    assert.equal(isVerificationOverdue(old), true);
    assert.equal(isVerificationOverdue(fresh), false);
    assert.equal(isVerificationOverdue(null), false);
  });
});
