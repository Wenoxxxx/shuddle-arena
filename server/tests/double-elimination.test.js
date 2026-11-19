import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { previewMatches } from '../src/services/draws.js';
import { planCategory } from '../src/services/results.js';

const ONE_GAME = { pointsPerGame: 11, winBy: 2, cap: 99, gamesPerMatch: 1, roundOverrides: [] };
const category = { _id: new mongoose.Types.ObjectId(), tournamentId: new mongoose.Types.ObjectId(), format: 'double_elimination' };
const entries = count => Array.from({ length: count }, (_, index) => ({
  _id: new mongoose.Types.ObjectId(), name: `E${index + 1}`, team: 'None', teamName: '', seed: index + 1,
  playerIds: [`p${index + 1}`], status: 'active', createdAt: new Date(2026, 0, 1, 0, index),
}));
const id = value => value == null ? null : String(value);

function apply(matches, plan) {
  for (const match of matches) {
    const change = plan.changes.get(String(match._id));
    if (!change) continue;
    Object.assign(match, change.set);
    for (const field of change.unset) delete match[field];
  }
}

// Plays every ready match in play order; `pick` chooses the winner side of each match.
function play(matches, roster, pick) {
  let plan = planCategory({ category, matches, entries: roster, settings: ONE_GAME });
  apply(matches, plan);
  for (let guard = 0; guard < 100; guard += 1) {
    const next = matches.filter(m => m.status === 'scheduled' && m.entryA && m.entryB).sort((a, b) => a.roundNo - b.roundNo)[0];
    if (!next) break;
    const winnerSide = pick(next);
    Object.assign(next, {
      status: 'completed', outcomeType: 'NORMAL', score: { sets: [winnerSide === 'A' ? { a: 11, b: 5 } : { a: 5, b: 11 }] },
      winnerRegistrationId: next[`entry${winnerSide}`], loserRegistrationId: next[`entry${winnerSide === 'A' ? 'B' : 'A'}`],
    });
    plan = planCategory({ category, matches, entries: roster, settings: ONE_GAME });
    apply(matches, plan);
  }
  return plan;
}

describe('double elimination draw', () => {
  it('builds winners, losers and grand final matches in play order', () => {
    const matches = previewMatches(category, entries(8));
    const count = bracket => matches.filter(match => match.bracket === bracket).length;
    assert.equal(count('winners'), 7);
    assert.equal(count('losers'), 6);
    assert.equal(count('grand_final'), 1);
    const byId = new Map(matches.map(match => [id(match._id), match]));
    for (const match of matches) {
      for (const side of ['A', 'B']) {
        const source = byId.get(id(match[`sourceMatch${side}`]));
        if (source) assert.ok(source.roundNo < match.roundNo, `${match.matchNumber} is fed by an earlier match`);
      }
    }
    assert.equal(matches.at(-1).round, 'Grand Final');
    assert.equal(matches.find(m => m.bracket === 'losers' && m.matchNumber === 'L1-1').labelA, 'Loser of G1');
  });

  it('gives every entry a second chance and ranks champion, runner-up and third', () => {
    const roster = entries(4);
    const matches = previewMatches(category, roster);
    // The top seed wins every match; everyone else loses twice before the end.
    const top = id(roster[0]._id);
    const plan = play(matches, roster, match => id(match.entryA) === top ? 'A' : id(match.entryB) === top ? 'B' : 'A');
    assert.equal(plan.placements.championId, top);
    assert.ok(plan.placements.runnerUpId);
    assert.equal(plan.placements.thirdIds.length, 1);
    const losses = new Map();
    for (const match of matches.filter(m => m.status === 'completed')) {
      losses.set(id(match.loserRegistrationId), (losses.get(id(match.loserRegistrationId)) ?? 0) + 1);
    }
    assert.equal(losses.get(top), undefined);
    assert.equal(losses.get(id(plan.placements.thirdIds[0])), 2, 'third place lost twice');
  });

  it('keeps a winners-bracket loser in the draw until a second loss', () => {
    const roster = entries(4);
    const matches = previewMatches(category, roster);
    const first = matches.find(m => m.matchNumber === 'W1-1');
    Object.assign(first, {
      status: 'completed', outcomeType: 'NORMAL', score: { sets: [{ a: 11, b: 3 }] },
      winnerRegistrationId: first.entryA, loserRegistrationId: first.entryB,
    });
    const plan = planCategory({ category, matches, entries: roster, settings: ONE_GAME });
    assert.ok(!plan.out.has(id(first.entryB)));
    apply(matches, plan);
    const losersRound = matches.find(m => m.matchNumber === 'L1-1');
    assert.equal(id(losersRound.entryA), id(first.entryB));
  });

  it('turns byes into empty losers-bracket slots for odd entry counts', () => {
    const roster = entries(5);
    const plan = play(previewMatches(category, roster), roster, () => 'A');
    assert.ok(plan.placements.championId);
    assert.equal(new Set([plan.placements.championId, plan.placements.runnerUpId, ...plan.placements.thirdIds]).size, 3);
  });
});
