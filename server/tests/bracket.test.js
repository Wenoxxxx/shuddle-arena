import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSeededSlots, distributeGroups, nextPowerOfTwo, qualifierSlots, roundRobinMatches, seedPositions,
} from '../src/services/bracket.js';
import { previewMatches } from '../src/services/draws.js';
import { planCategory, resultSettings } from '../src/services/results.js';
import { feeders } from '../src/services/schedule-plan.js';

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

  it('previews balanced brackets from actual entries and derives knockout slots', () => {
    const category = { format: 'group_then_knockout', slotLimit: 20, numGroups: 4, groupSize: 5, qualifyPerGroup: 1 };
    for (const [count, sizes, knockoutSize] of [[9, [4, 5], 1], [12, [4, 4, 4], 3], [20, [5, 5, 5, 5], 3]]) {
      const entries = Array.from({ length: count }, (_, index) => ({ _id: String(index), teamName: index < 5 ? 'Same team' : 'None' }));
      const matches = previewMatches(category, entries);
      const groups = new Map();
      for (const { groupKey, entryA, entryB } of matches.filter(match => match.stage === 'group')) {
        if (!groups.has(groupKey)) groups.set(groupKey, new Set());
        groups.get(groupKey).add(entryA).add(entryB);
      }
      assert.deepEqual([...groups.values()].map(group => group.size).sort(), sizes);
      assert.equal(matches.filter(match => match.stage === 'knockout').length, knockoutSize);
    }
    for (const count of [0, 3, 6, 7, 11]) {
      assert.deepEqual(previewMatches(category, Array.from({ length: count }, (_, index) => ({ _id: String(index) }))), []);
    }
  });

  it('awards placements from standings when the draw has just one bracket', () => {
    const category = { format: 'group_then_knockout', qualifyPerGroup: 2 };
    for (const count of [4, 5]) {
      const entries = Array.from({ length: count }, (_, index) => ({ _id: String(index), name: String(index) }));
      const matches = previewMatches(category, entries).map(match => {
        const winner = [match.entryA, match.entryB].sort()[0];
        const game = winner === match.entryA ? { a: 21, b: 10 } : { a: 10, b: 21 };
        return { ...match, status: 'completed', outcomeType: 'NORMAL', winnerRegistrationId: winner, score: { sets: [game] } };
      });
      assert.equal(matches.length, count * (count - 1) / 2);
      const plan = planCategory({
        category, entries, matches, settings: resultSettings({ scoringSettings: { gamesPerMatch: 1 } }),
      });
      assert.equal(plan.format, 'round_robin');
      assert.equal(plan.knockout.length, 0);
      assert.equal(plan.placements.championId, '0');
      assert.equal(plan.placements.order.length, count);
      assert.equal(plan.brackets[0].standings.some(row => row.qualified), false);
    }
  });

  it('awards both semifinal byes by point difference across all six qualifiers', () => {
    const category = { format: 'group_then_knockout', qualifyPerGroup: 2 };
    const entries = Array.from({ length: 12 }, (_, index) => ({ _id: String(index), name: String(index) }));
    const matches = previewMatches(category, entries);
    const groupMatches = matches.filter(match => match.stage === 'group');
    const firstRound = matches.filter(match => match.stage === 'knockout' && match.roundNo === 1);
    const produceResult = (match, wideWins = true) => {
      const members = [...new Set(groupMatches.filter(item => item.groupKey === match.groupKey)
        .flatMap(item => [item.entryA, item.entryB]))].sort();
      const rankA = members.indexOf(match.entryA);
      const rankB = members.indexOf(match.entryB);
      const winnerRank = Math.min(rankA, rankB);
      const loserPoints = wideWins && match.groupKey === 'A' && winnerRank === 1 ? 0
        : match.groupKey === 'B' && winnerRank === 0 ? 5 : 19;
      const aWon = rankA < rankB;
      return {
        ...match, status: 'completed', outcomeType: 'NORMAL', winnerRegistrationId: aWon ? match.entryA : match.entryB,
        score: { sets: [aWon ? { a: 21, b: loserPoints } : { a: loserPoints, b: 21 }] },
      };
    };
    const settings = resultSettings({ scoringSettings: { gamesPerMatch: 1 } });
    const completed = matches.map(match => match.stage === 'group' ? produceResult(match) : match);
    const provisional = planCategory({
      category, entries, settings, matches: completed.map((match, index) => index === groupMatches.length - 1 ? matches[index] : match),
    });
    assert.ok(provisional.knockout.every(match => !match.entryA && !match.entryB));

    const plan = planCategory({ category, entries, settings, matches: completed });
    const roundOne = plan.knockout.filter(match => match.roundNo === 1);
    const [bracketA, bracketB] = plan.brackets;
    const byeEntries = [bracketA.standings[1].entryId, bracketB.standings[0].entryId];
    const byes = roundOne.filter(match => match.status === 'bye');
    assert.deepEqual(new Set(byes.map(match => match.entryA ?? match.entryB)), new Set(byeEntries));
    const quarters = roundOne.filter(match => match.status === 'scheduled');
    assert.equal(quarters.length, 2);
    const groupOf = new Map(plan.brackets.flatMap(bracket => bracket.standings.map(row => [row.entryId, bracket.key])));
    assert.ok(quarters.every(match => groupOf.get(match.entryA) !== groupOf.get(match.entryB)));
    const semis = plan.knockout.filter(match => match.roundNo === 2);
    assert.ok(semis.every(match => [match.entryA, match.entryB].some(entry => byeEntries.includes(entry))));
    assert.equal(feeders(firstRound.find(match => match.status === 'scheduled'), matches).length, groupMatches.length);
    assert.ok(semis.every(match => feeders(match, matches).length === groupMatches.length + 1));

    const revised = planCategory({
      category, entries, settings,
      matches: [...groupMatches.map(match => produceResult(match, false)), ...plan.knockout],
    });
    const revisedByes = revised.knockout.filter(match => match.roundNo === 1 && match.status === 'bye');
    assert.deepEqual(
      new Set(revisedByes.map(match => match.entryA ?? match.entryB)),
      new Set([bracketA.standings[0].entryId, bracketB.standings[0].entryId]),
    );
  });
});
