import { normalizeTeamKey } from './teams.js';

export const nextPowerOfTwo = count => count <= 2 ? 2 : 2 ** Math.ceil(Math.log2(count));

export function seedPositions(size) {
  if (size < 2 || (size & (size - 1)) !== 0) throw new Error(`Bracket size must be a power of two, got ${size}`);
  let positions = [1];
  while (positions.length < size) {
    const nextSize = positions.length * 2;
    positions = positions.flatMap(seed => [seed, nextSize + 1 - seed]);
  }
  return positions;
}

export function roundName(size) {
  if (size === 2) return 'Final';
  if (size === 4) return 'Semifinals';
  if (size === 8) return 'Quarterfinals';
  return `Round of ${size}`;
}

export function bracketKey(index) {
  let key = '';
  for (let column = index + 1; column > 0; column = Math.floor((column - 1) / 26)) {
    key = String.fromCharCode(65 + (column - 1) % 26) + key;
  }
  return key;
}

const valueKey = value => normalizeTeamKey(value) ?? '';
const meaningful = value => Boolean(valueKey(value));

export function distributeGroups(entries, groupCount, { citySeparation = false } = {}) {
  if (!Number.isInteger(groupCount) || groupCount < 1 || groupCount > entries.length) {
    throw new Error('Group count must be between 1 and entry count');
  }
  const groups = Array.from({ length: groupCount }, () => []);
  const sortedSeeds = entries.filter(entry => entry.seed != null).sort((a, b) => a.seed - b.seed);
  const seeded = new Set();
  sortedSeeds.forEach((entry, index) => {
    const cycle = Math.floor(index / groupCount);
    const offset = index % groupCount;
    const groupIndex = cycle % 2 ? groupCount - offset - 1 : offset;
    groups[groupIndex].push(entry);
    seeded.add(String(entry.id));
  });

  const remaining = entries.filter(entry => !seeded.has(String(entry.id)));
  const smallest = Math.floor(entries.length / groupCount);
  const groupLimits = groups.map(() => smallest);
  const largestGroups = groups.map((group, index) => ({ size: group.length, index }))
    .sort((left, right) => right.size - left.size)
    .slice(0, entries.length % groupCount);
  for (const { index } of largestGroups) groupLimits[index] += 1;
  while (remaining.length) {
    const entry = remaining.shift();
    const available = groups.map((group, index) => ({ group, index }))
      .filter(({ group, index }) => group.length < groupLimits[index]);
    available.sort((left, right) => {
      const penalty = ({ group }) =>
        group.reduce((score, other) => score
          + (meaningful(entry.team) && valueKey(entry.team) === valueKey(other.team) ? 100 : 0)
          + (citySeparation && meaningful(entry.city) && valueKey(entry.city) === valueKey(other.city) ? 10 : 0), 0);
      return penalty(left) - penalty(right) || left.group.length - right.group.length || left.index - right.index;
    });
    available[0].group.push(entry);
  }
  return groups;
}

export function roundRobinMatches(entries) {
  const rotation = [...entries];
  if (rotation.length % 2) rotation.push(null);
  const rounds = [];
  for (let round = 0; round < rotation.length - 1; round += 1) {
    const matches = [];
    for (let index = 0; index < rotation.length / 2; index += 1) {
      const a = rotation[index];
      const b = rotation[rotation.length - 1 - index];
      if (a && b) matches.push({ entryA: a, entryB: b, roundNo: round + 1, position: matches.length + 1 });
    }
    rounds.push(matches);
    rotation.splice(1, 0, rotation.pop());
  }
  return rounds;
}

const qualifierOrder = (groups, qualifyPerGroup) => {
  const qualifiers = [];
  for (let rank = 0; rank < qualifyPerGroup; rank += 1) {
    groups.forEach((group, groupIndex) => {
      if (group[rank]) qualifiers.push({ ...group[rank], groupKey: bracketKey(groupIndex), qualifierRank: rank + 1 });
    });
  }
  return qualifiers;
};

export function repairSameGroupPairs(slots) {
  const result = [...slots];
  const seedOrder = seedPositions(result.length);
  const protectedPositions = new Set([seedOrder.indexOf(1), seedOrder.indexOf(2)]);
  result.forEach((entry, index) => {
    if (entry && !result[index ^ 1]) protectedPositions.add(index);
  });
  const pairConflicts = () => Array.from({ length: result.length / 2 }, (_, pair) => pair)
    .filter(pair => result[pair * 2]?.groupKey && result[pair * 2]?.groupKey === result[pair * 2 + 1]?.groupKey);
  for (let attempt = 0; attempt < result.length; attempt += 1) {
    const conflicts = pairConflicts();
    if (!conflicts.length) break;
    const pair = conflicts[0];
    let best = null;
    for (let left = 0; left < result.length; left += 1) {
      if (left === pair * 2 || left === pair * 2 + 1 || protectedPositions.has(left) || !result[left]) continue;
      for (let right = 0; right < result.length; right += 1) {
        if (protectedPositions.has(right) || !result[right] || right === left) continue;
        [result[left], result[right]] = [result[right], result[left]];
        const score = pairConflicts().length;
        [result[left], result[right]] = [result[right], result[left]];
        if (score < (best?.score ?? Infinity)) best = { left, right, score };
      }
    }
    if (!best || best.score >= conflicts.length) break;
    [result[best.left], result[best.right]] = [result[best.right], result[best.left]];
  }
  return result;
}

export function qualifierSlots(groups, qualifyPerGroup) {
  const ordered = qualifierOrder(groups, qualifyPerGroup);
  const size = nextPowerOfTwo(Math.max(2, ordered.length));
  const positions = seedPositions(size);
  const slots = positions.map(seed => ordered[seed - 1] ?? null);
  return repairSameGroupPairs(slots);
}

export function assignQualifierSlots(brackets, size) {
  const qualifiers = brackets.flatMap(bracket => bracket.standings
    .filter(row => row.qualified).map(row => ({ ...row, groupKey: bracket.key })));
  const byBracket = (left, right) => left.rank - right.rank || left.groupKey.localeCompare(right.groupKey);
  const byeWinners = [...qualifiers].sort((left, right) =>
    right.pointDifference - left.pointDifference || left.rank - right.rank
    || right.pointsFor - left.pointsFor || left.groupKey.localeCompare(right.groupKey),
  ).slice(0, Math.max(0, size - qualifiers.length));
  const byeIds = new Set(byeWinners.map(row => row.entryId));
  const ordered = [...byeWinners, ...qualifiers.filter(row => !byeIds.has(row.entryId)).sort(byBracket)];
  const positions = seedPositions(size);
  const slots = repairSameGroupPairs(positions.map(seed => ordered[seed - 1] ?? null));
  return new Map(positions.map((seed, index) => [seed, slots[index]?.entryId]));
}

export function buildSeededSlots(entries, random = Math.random) {
  const sorted = [...entries].sort((a, b) => (a.seed ?? Infinity) - (b.seed ?? Infinity));
  const size = nextPowerOfTwo(Math.max(2, sorted.length));
  const slots = Array(size).fill(null);
  const positions = seedPositions(size);
  sorted.filter(entry => entry.seed != null).forEach(entry => {
    const index = positions.indexOf(entry.seed);
    if (index >= 0) slots[index] = entry;
  });
  const unseeded = sorted.filter(entry => entry.seed == null);
  for (let i = unseeded.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [unseeded[i], unseeded[j]] = [unseeded[j], unseeded[i]];
  }
  const eligibleSlots = Array.from({ length: sorted.length }, (_, index) => positions.indexOf(index + 1));
  for (const entry of unseeded) {
    const empty = eligibleSlots.filter(index => !slots[index]);
    const team = valueKey(entry.team);
    const candidates = empty.map(index => ({
      index,
      score: slots.reduce((score, placed, otherIndex) => {
        if (!placed || !meaningful(team) || valueKey(placed.team) !== team) return score;
        if (Math.floor(index / 2) === Math.floor(otherIndex / 2)) return score + 10000;
        if (Math.floor(index / 4) === Math.floor(otherIndex / 4)) return score + 100;
        if (Math.floor(index / (size / 2)) === Math.floor(otherIndex / (size / 2))) return score + 1;
        return score;
      }, 0) + random() / 1000,
    })).sort((a, b) => a.score - b.score);
    slots[candidates[0].index] = entry;
  }
  return slots;
}
