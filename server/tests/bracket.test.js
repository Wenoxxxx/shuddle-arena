import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSeededSlots, distributeGroups, nextPowerOfTwo, qualifierSlots, roundRobinMatches, seedPositions,
} from '../src/services/bracket.js';

describe('draw bracket helpers', () => {
  it('uses standard seed positions and pads bracket with byes', () => {
    assert.equal(nextPowerOfTwo(5), 8);
    assert.deepEqual(seedPositions(8), [1, 8, 4, 5, 2, 7, 3, 6]);
    const slots = buildSeededSlots(Array.from({ length: 5 }, (_, index) => ({ id: index, seed: index + 1 })), () => 0);
    assert.equal(slots.length, 8);
    assert.equal(slots[0].seed, 1);
    assert.equal(slots[4].seed, 2);
    assert.equal(slots.filter(Boolean).length, 5);
  });

  it('gives unseeded short fields top-seed byes without empty first-round pairings', () => {
    const slots = buildSeededSlots(Array.from({ length: 5 }, (_, id) => ({ id })), () => 0.2);
    const pairs = Array.from({ length: slots.length / 2 }, (_, index) => [slots[index * 2], slots[index * 2 + 1]]);
    assert.equal(pairs.filter(([a, b]) => Boolean(a) && Boolean(b)).length, 1);
    assert.equal(pairs.filter(([a, b]) => Boolean(a) !== Boolean(b)).length, 3);
    assert.equal(pairs.filter(([a, b]) => !a && !b).length, 0);
  });

  it('distributes entries evenly and separates teams when feasible', () => {
    const entries = ['A', 'B', 'C', 'D'].map((team, index) => ({ id: index, team }));
    const groups = distributeGroups(entries, 2);
    assert.deepEqual(groups.map(group => group.length), [2, 2]);
    assert.notEqual(groups[0][0].team, groups[0][1].team);
    assert.notEqual(groups[1][0].team, groups[1][1].team);
  });

  it('does not treat blank or None teams as a shared team', () => {
    const groups = distributeGroups([
      { id: 1, team: 'None' }, { id: 2, team: 'None' }, { id: 3, team: 'A' }, { id: 4, team: 'B' },
    ], 2);
    assert.equal(groups.flat().length, 4);
  });

  it('keeps same-team singles apart in first-round matchups when possible', () => {
    const slots = buildSeededSlots([
      { id: 1, team: 'A' }, { id: 2, team: 'A' }, { id: 3, team: 'B' }, { id: 4, team: 'B' },
    ], () => 0.25);
    for (let index = 0; index < slots.length; index += 2) {
      assert.notEqual(slots[index].team, slots[index + 1].team);
    }
  });

  it('builds round robin schedules with each pair exactly once', () => {
    for (const count of [4, 5]) {
      const entries = Array.from({ length: count }, (_, id) => ({ id }));
      const matches = roundRobinMatches(entries).flat();
      assert.equal(matches.length, count * (count - 1) / 2);
      assert.equal(new Set(matches.map(match => [match.entryA.id, match.entryB.id].sort().join(':')).values()).size, matches.length);
    }
  });

  it('repairs same-group first-round pairs for 3, 5, and 6 groups', () => {
    for (const groupCount of [3, 5, 6]) {
      const groups = Array.from({ length: groupCount }, (_, index) => Array.from({ length: 2 }, (_, rank) => ({
        id: `${index}-${rank}`, groupKey: String.fromCharCode(65 + index),
      })));
      for (const qualifiers of [1, 2]) {
        const slots = qualifierSlots(groups, qualifiers);
        for (let index = 0; index < slots.length; index += 2) {
          if (slots[index] && slots[index + 1]) assert.notEqual(slots[index].groupKey, slots[index + 1].groupKey);
        }
      }
    }
  });
});
