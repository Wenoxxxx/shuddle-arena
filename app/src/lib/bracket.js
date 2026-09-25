// Single-elimination bracket builder per spec §4.4 (Bracket Generation).
// Standard seeding: 1v8, 4v5, 3v6, 2v7 for 8 entries. Short fields get byes.
// Output round/matchNumber values match the matches collection shape so the
// Brackets page can render rounds by sorting on (round, matchNumber).

export function nextPowerOfTwo(n) {
  if (n <= 2) return 2;
  return 2 ** Math.ceil(Math.log2(n));
}

// Standard tournament seed positions, e.g. 8 -> [1, 8, 4, 5, 2, 7, 3, 6].
export function seedPositions(size) {
  if (size < 2 || (size & (size - 1)) !== 0) {
    throw new Error(`Bracket size must be a power of two, got ${size}`);
  }
  let positions = [1];
  while (positions.length < size) {
    const n = positions.length * 2;
    const next = [];
    for (const seed of positions) {
      next.push(seed, n + 1 - seed);
    }
    positions = next;
  }
  return positions;
}

function roundMeta(roundSize) {
  if (roundSize === 2) return { name: 'Final', prefix: 'F' };
  if (roundSize === 4) return { name: 'Semifinals', prefix: 'SF' };
  if (roundSize === 8) return { name: 'Quarterfinals', prefix: 'QF' };
  return { name: `Round of ${roundSize}`, prefix: `R${roundSize}` };
}

// Round skeleton for a field: names + matchNumbers, winners TBD.
export function buildBracketSkeleton(entryCount) {
  const size = nextPowerOfTwo(Math.max(2, entryCount));
  const rounds = [];
  let roundSize = size;
  while (roundSize >= 2) {
    const meta = roundMeta(roundSize);
    const matchCount = roundSize / 2;
    rounds.push({
      name: meta.name,
      matches: Array.from({ length: matchCount }, (_, i) => ({
        matchNumber: matchCount === 1 ? meta.prefix : `${meta.prefix}${i + 1}`,
      })),
    });
    roundSize /= 2;
  }
  return rounds;
}

// First-round pairings from seeded entries. entries: [{ id, seed? }].
// Missing seeds fall to the bottom in input order; empty slots are byes (null).
export function seedFirstRound(entries) {
  const sorted = [...entries].sort((a, b) => (a.seed ?? Infinity) - (b.seed ?? Infinity));
  const size = nextPowerOfTwo(Math.max(2, sorted.length));
  const positions = seedPositions(size);
  const slots = positions.map((seed) => sorted[seed - 1]?.id ?? null);
  const meta = roundMeta(size);
  const matches = [];
  for (let i = 0; i < slots.length; i += 2) {
    matches.push({
      round: meta.name === 'Final' ? 'Final' : `${meta.name.replace(/s$/, '')} ${matches.length + 1}`,
      matchNumber: size === 2 ? meta.prefix : `${meta.prefix}${matches.length + 1}`,
      topId: slots[i],
      bottomId: slots[i + 1],
    });
  }
  return matches;
}
