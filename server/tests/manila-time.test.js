import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { manilaDateTime, manilaDayKey, nextManilaMidnight } from '../src/services/manila-time.js';

describe('Asia/Manila tournament time', () => {
  it('maps local midnight to the prior UTC date and keeps code-day boundaries local', () => {
    const beforeMidnight = manilaDateTime('2027-01-02', '00:05');
    assert.equal(beforeMidnight.toISOString(), '2027-01-01T16:05:00.000Z');
    assert.equal(manilaDayKey(beforeMidnight), '2027-01-02');
    assert.equal(nextManilaMidnight(beforeMidnight).toISOString(), '2027-01-02T16:00:00.000Z');
  });

  it('rejects impossible dates and times', () => {
    assert.throws(() => manilaDateTime('2027-02-30', '10:00'), /Invalid Manila date or time/);
    assert.throws(() => manilaDateTime('2027-01-02', '24:00'), /Invalid Manila date or time/);
  });
});
