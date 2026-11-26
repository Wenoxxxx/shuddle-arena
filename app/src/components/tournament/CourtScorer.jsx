import { Button } from '../ui/Button';
import { cn } from '../../lib/utils';

const other = side => (side === 'A' ? 'B' : 'A');
const lastName = name => String(name ?? '').trim().split(/\s+/).pop();

/** Umpire scoreboard: 2x2 court, scores over each team's column, +1 rails on the outside. */
export default function CourtScorer({ match, scoreState, busy, onPoint, onUndo, onComplete, onContinuePrompt }) {
  const game = scoreState.games?.at(-1) ?? { a: 0, b: 0 };
  const points = side => (side === 'A' ? game.a : game.b);
  const serverSide = scoreState.serverSide;
  const receivingSide = other(serverSide);
  const leftSide = scoreState.ends?.A === 'far' ? 'B' : 'A';
  const rightSide = other(leftSide);
  const names = new Map();
  for (const side of match.sides ?? []) {
    for (const player of side.players ?? []) names.set(String(player.id), player.name);
  }
  const sideName = side => match.sides?.[side === 'A' ? 0 : 1]?.names?.join(' / ') || `Side ${side}`;
  const teamLabel = side => (match.sides?.[side === 'A' ? 0 : 1]?.players ?? []).map(player => lastName(player.name)).join(' / ') || sideName(side);
  const { pointsPerGame = 21, winBy = 2, cap = 30, gamesPerMatch = match.gamesPerMatch ?? 3 } = match.scoringRules ?? {};
  const needed = Math.ceil(gamesPerMatch / 2);
  const gameFinished = scoreState.prompt === 'next_game' || Boolean(scoreState.matchWinnerSide);
  const gamePointSides = gameFinished ? [] : ['A', 'B'].filter(side => {
    const nextPoint = points(side) + 1;
    return nextPoint >= cap || (nextPoint >= pointsPerGame && nextPoint - points(other(side)) >= winBy);
  });
  const pointCall = gamePointSides.map(side => {
    const wins = (side === 'A' ? scoreState.gamesWonA : scoreState.gamesWonB) ?? 0;
    return `${wins + 1 >= needed ? 'Match point' : 'Game point'} ${sideName(side)}`;
  }).join(' · ');
  const intervalAt = Math.ceil(pointsPerGame / 2);
  const promptText = scoreState.prompt === 'interval' ? `Interval at ${intervalAt}`
    : scoreState.prompt === 'change_ends' ? `Change ends at ${intervalAt}`
    : scoreState.prompt === 'next_game' ? 'Next game: sides switch ends'
    : scoreState.prompt === 'match_complete' ? 'Match winner determined' : null;
  const scoringLocked = busy || Boolean(scoreState.prompt) || Boolean(scoreState.matchWinnerSide);

  // Even score = right court, odd = left court. The server stands there and serves diagonally
  // to the receiver in the same-named court of the other side.
  const serverCourt = points(serverSide) % 2 === 0 ? 'right' : 'left';

  // Each team's right court is the bottom box on the left column and the top box on the right column.
  const courtAt = (side, bottom) => ((side === leftSide) === bottom ? 'right' : 'left');
  const cell = (side, bottom) => {
    const court = courtAt(side, bottom);
    const serving = !gameFinished && side === serverSide && court === serverCourt;
    const receiving = !gameFinished && side === receivingSide && court === serverCourt;
    const teamPlayers = match.sides?.[side === 'A' ? 0 : 1]?.players ?? [];
    const singles = teamPlayers.length === 1;
    // Singles: the one player stands in the court parity selects; the other box stays empty.
    const id = singles ? String(teamPlayers[0].id) : scoreState.courtSides?.[side]?.[court];
    const showName = id && (!singles || serving || receiving);
    return (
      <div key={`${side}-${bottom}`} className={cn(
        'grid min-h-36 place-content-center gap-2 p-2 text-center sm:min-h-44 sm:p-3',
        serving ? 'bg-[#9bbd9f] text-[#14211a]' : 'bg-white text-[#14211a]',
      )}>
        {showName && <span className="break-words text-sm font-semibold sm:text-lg">{names.get(String(id))}</span>}
        {serving && <span className="text-[10px] font-bold uppercase tracking-wide text-[#0f6b1e] sm:text-xs sm:tracking-widest">Serving</span>}
        {receiving && <span className="text-[10px] font-bold uppercase tracking-wide text-[#0f6b1e] sm:text-xs sm:tracking-widest">Receiving</span>}
      </div>
    );
  };
  const rail = side => <Button type="button" aria-label={`Point for ${sideName(side)}`} disabled={scoringLocked}
    onClick={() => onPoint(side)} className="min-h-36 bg-[#0f6b1e] text-3xl font-bold text-white hover:bg-[#0b5518] sm:min-h-44">+1</Button>;

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-3 select-none">
      <div className="grid grid-cols-[40px_minmax(0,1fr)_40px] items-center gap-2 sm:grid-cols-[minmax(56px,88px)_minmax(0,1fr)_minmax(56px,88px)] sm:gap-3">
        {rail(leftSide)}
        <div className="grid min-w-0 overflow-hidden rounded-lg">
          <div className="grid grid-cols-2 pb-2 text-center">
            {[leftSide, rightSide].map(side => <div key={side}>
              <p className="font-display text-5xl font-bold tabular-nums text-[#0f6b1e] sm:text-7xl">{points(side)}</p>
              <p className="truncate px-1 text-[10px] font-semibold uppercase tracking-wide text-[#5e6e64] sm:text-xs sm:tracking-widest">{teamLabel(side)}</p>
            </div>)}
          </div>
          <div className="grid grid-cols-2 gap-[3px] rounded-lg border border-[#d9e2db] bg-[#d9e2db] p-[3px]">
            {[false, true].flatMap(bottom => [leftSide, rightSide].map(side => cell(side, bottom)))}
          </div>
        </div>
        {rail(rightSide)}
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 break-words text-sm font-semibold text-brand-accent" aria-live="polite">{pointCall}</p>
        <Button type="button" variant="outline" disabled={busy} onClick={onUndo}>Undo last point</Button>
      </div>
      {promptText && (
        <div className="rounded-lg border border-brand-accent/40 bg-brand-accent/10 p-3">
          <p className="font-semibold">{promptText}</p>
          {scoreState.prompt !== 'match_complete' && (
            <Button size="sm" className="mt-2" disabled={busy} onClick={onContinuePrompt}>Continue</Button>
          )}
        </div>
      )}
      {scoreState.matchWinnerSide && (
        <Button size="lg" className="min-h-14 w-full" disabled={busy} onClick={onComplete}>Confirm completion</Button>
      )}
    </div>
  );
}
