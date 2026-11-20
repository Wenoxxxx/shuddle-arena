const scoreKey = side => side === 'B' ? 'b' : 'a';
const opposite = side => side === 'B' ? 'A' : 'B';

/** Score as the referee calls it: "serving-receiving-server" in side-out doubles, otherwise "serving-receiving". */
export function scoreCall(state) {
  const game = state?.games?.at(-1);
  if (!game || !state.serverSide) return '0-0';
  const parts = [game[scoreKey(state.serverSide)], game[scoreKey(opposite(state.serverSide))]];
  if (state.serverNumber) parts.push(state.serverNumber);
  return parts.join('-');
}

/** Court the server serves from: score parity in singles, the server's own position in doubles. */
export function serviceCourt(state) {
  const positions = state?.courtSides?.[state.serverSide];
  if (positions?.right) return String(positions.right) === String(state.serverPlayerId) ? 'right' : 'left';
  const points = state?.games?.at(-1)?.[scoreKey(state?.serverSide)] ?? 0;
  return points % 2 === 0 ? 'right' : 'left';
}

/** Timeouts a side may still call this game. */
export const timeoutsLeft = (state, side, perGame = 2) => Math.max(0, perGame - (state?.timeoutsUsed?.[side] ?? 0));
