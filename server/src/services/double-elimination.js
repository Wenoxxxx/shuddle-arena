import { roundName } from './bracket.js';

const SIDES = ['A', 'B'];
const idString = value => value == null ? null : String(value);

/**
 * Turns a single-elimination winners bracket into a double-elimination draw: a losers bracket fed by
 * winners-bracket losers, then a grand final. Every match after the first round names its feeders
 * explicitly (sourceMatchA/B + sourceTakeA/B), and roundNo is the play order, so results can resolve
 * sides in roundNo order. shortcut: no bracket reset; the grand final is one match even if the
 * losers-bracket champion wins it. Add a reset match if organizers ask for it.
 */
export function doubleEliminationDocs(winnersDocs, matchDoc, base) {
  const winnerRounds = [];
  for (const match of winnersDocs) (winnerRounds[match.roundNo - 1] ??= []).push(match);
  const k = winnerRounds.length;
  if (k < 2) throw new Error('Double elimination needs at least 3 entries');

  const create = (round, matchNumber, position) => matchDoc({ ...base, stage: 'knockout', roundNo: 0, position, round, matchNumber });
  const feed = (match, side, source, take) => {
    match[`sourceMatch${side}`] = source._id;
    match[`sourceTake${side}`] = take;
    if (take === 'winner') {
      source.nextMatchId = match._id;
      source.nextSlot = side;
    }
  };

  winnerRounds.forEach((round, index) => round.forEach(match => {
    match.bracket = 'winners';
    match.round = `Winners ${roundName(round.length * 2)}`;
    match.matchNumber = `W${index + 1}-${match.position}`;
    if (index > 0) {
      feed(match, 'A', winnerRounds[index - 1][match.position * 2 - 2], 'winner');
      feed(match, 'B', winnerRounds[index - 1][match.position * 2 - 1], 'winner');
    }
  }));

  const loserRounds = [];
  const lastLoserRound = 2 * (k - 1);
  for (let r = 1; r <= lastLoserRound; r += 1) {
    const name = r === lastLoserRound ? 'Losers Final' : `Losers Round ${r}`;
    const round = [];
    if (r === 1) {
      for (let i = 0; i < winnerRounds[0].length / 2; i += 1) {
        const match = create(name, `L1-${i + 1}`, i + 1);
        feed(match, 'A', winnerRounds[0][i * 2], 'loser');
        feed(match, 'B', winnerRounds[0][i * 2 + 1], 'loser');
        round.push(match);
      }
    } else if (r % 2 === 0) {
      // Fresh winners-bracket losers drop in reversed so early rematches are less likely.
      const dropping = [...winnerRounds[r / 2]].reverse();
      loserRounds[r - 2].forEach((previous, i) => {
        const match = create(name, `L${r}-${i + 1}`, i + 1);
        feed(match, 'A', previous, 'winner');
        feed(match, 'B', dropping[i], 'loser');
        round.push(match);
      });
    } else {
      const previous = loserRounds[r - 2];
      for (let i = 0; i < previous.length / 2; i += 1) {
        const match = create(name, `L${r}-${i + 1}`, i + 1);
        feed(match, 'A', previous[i * 2], 'winner');
        feed(match, 'B', previous[i * 2 + 1], 'winner');
        round.push(match);
      }
    }
    round.forEach(match => { match.bracket = 'losers'; });
    loserRounds.push(round);
  }

  const grandFinal = create('Grand Final', 'GF', 1);
  grandFinal.bracket = 'grand_final';
  feed(grandFinal, 'A', winnerRounds[k - 1][0], 'winner');
  feed(grandFinal, 'B', loserRounds.at(-1)[0], 'winner');

  // Play order: W1, then each later winners round followed by the two losers rounds it unlocks.
  const ordered = [winnerRounds[0]];
  for (let j = 2; j <= k; j += 1) ordered.push(winnerRounds[j - 1], loserRounds[2 * j - 4], loserRounds[2 * j - 3]);
  ordered.push([grandFinal]);
  ordered.forEach((round, index) => round.forEach(match => { match.roundNo = index + 1; }));

  const all = ordered.flat();
  markByes(all);
  let gameNumber = 0;
  for (const match of all) {
    if (match.status !== 'bye') match.gameNumber = ++gameNumber;
    else delete match.gameNumber;
  }
  const byId = new Map(all.map(match => [idString(match._id), match]));
  for (const match of all) {
    for (const side of SIDES) {
      const source = byId.get(idString(match[`sourceMatch${side}`]));
      if (!source || match[`entry${side}`]) continue;
      const take = match[`sourceTake${side}`] === 'loser' ? 'Loser' : 'Winner';
      match[`label${side}`] = source.status === 'bye' ? 'TBD' : `${take} of G${source.gameNumber}`;
    }
  }
  return all;
}

// Byes in the first winners round leave losers-bracket slots that can never be filled.
function markByes(matches) {
  const voidLoser = new Set();
  const voidWinner = new Set();
  for (const match of matches) {
    const key = idString(match._id);
    const sideVoid = side => {
      const source = idString(match[`sourceMatch${side}`]);
      if (!source) return !match[`entry${side}`];
      return match[`sourceTake${side}`] === 'loser' ? voidLoser.has(source) : voidWinner.has(source);
    };
    const voids = SIDES.filter(sideVoid).length;
    if (voids > 0) {
      match.status = 'bye';
      voidLoser.add(key);
      if (voids === 2) voidWinner.add(key);
    }
  }
}
