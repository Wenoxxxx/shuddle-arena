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
  const target = (match.gamesPerMatch ?? 3) === 1 ? 31 : 21;
  const needed = Math.ceil((match.gamesPerMatch ?? 3) / 2);
  const gamePointSide = ['A', 'B'].find(side => {
    const x = points(side);
    const y = points(other(side));
    return (x >= target - 1 && x - y >= 2) || x === 29;
  }) ?? null;
  const wins = gamePointSide ? (gamePointSide === 'A' ? scoreState.gamesWonA : scoreState.gamesWonB) ?? 0 : 0;
  const pointCall = gamePointSide && !scoreState.matchWinnerSide
    ? `${wins + 1 >= needed ? 'Match point' : 'Game point'} ${sideName(gamePointSide)}`
    : null;
  const promptText = scoreState.prompt === 'interval' ? 'Interval at 11'
    : scoreState.prompt === 'change_ends' ? 'Change ends at 11'
    : scoreState.prompt === 'next_game' ? 'Next game: sides switch ends'
    : scoreState.prompt === 'match_complete' ? 'Match winner determined' : null;
  const scoringLocked = busy || Boolean(scoreState.prompt) || Boolean(scoreState.matchWinnerSide);

  // Even score = right court, odd = left court. The server stands there; the receiver is diagonal.
  const serverCourt = points(serverSide) % 2 === 0 ? 'right' : 'left';
  const receiverCourt = serverCourt === 'right' ? 'left' : 'right';

  // Each team's right court is the bottom box on the left column and the top box on the right column.
  const courtAt = (side, bottom) => ((side === leftSide) === bottom ? 'right' : 'left');
  const cell = (side, bottom) => {
    const court = courtAt(side, bottom);
    const serving = side === serverSide && court === serverCourt;
    const receiving = side === receivingSide && court === receiverCourt;
    const teamPlayers = match.sides?.[side === 'A' ? 0 : 1]?.players ?? [];
    const singles = teamPlayers.length === 1;
    // Singles: the one player stands in the court parity selects; the other box stays empty.
    const id = singles ? String(teamPlayers[0].id) : scoreState.courtSides?.[side]?.[court];
    const showName = id && (!singles || serving || receiving);
    return (
      <div key={`${side}-${bottom}`} className={cn(
        'grid min-h-36 place-content-center gap-2 p-3 text-center sm:min-h-44',
        serving ? 'bg-[#d2553f] text-white' : 'bg-[#1e1f1e] text-[#ececec]',
        receiving && 'ring-[3px] ring-inset ring-[#2dd4bf]',
      )}>
        {showName && <span className="break-words text-base font-semibold sm:text-lg">{names.get(String(id))}</span>}
        {serving && <span className="text-xs font-bold uppercase tracking-widest">Serving</span>}
        {receiving && <span className="text-xs font-bold uppercase tracking-widest text-[#2dd4bf]">Receiving</span>}
      </div>
    );
  };
  const rail = side => <Button type="button" aria-label={`Point for ${sideName(side)}`} disabled={scoringLocked}
    onClick={() => onPoint(side)} className="min-h-36 text-3xl font-bold sm:min-h-44">+1</Button>;

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-3 select-none">
      <div className="grid grid-cols-[minmax(56px,88px)_minmax(0,1fr)_minmax(56px,88px)] items-center gap-3">
        {rail(leftSide)}
        <div className="grid min-w-0 overflow-hidden rounded-lg bg-[#0b0c0b]">
          <div className="grid grid-cols-2 pb-2 text-center">
            {[leftSide, rightSide].map(side => <div key={side}>
              <p className="font-display text-6xl font-bold tabular-nums text-[#2dd4bf] sm:text-7xl">{points(side)}</p>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#9a9a9a]">{teamLabel(side)}</p>
            </div>)}
          </div>
          <div className="grid grid-cols-2 gap-[3px] bg-[#bdbdbd]">
            {[false, true].flatMap(bottom => [leftSide, rightSide].map(side => cell(side, bottom)))}
          </div>
        </div>
        {rail(rightSide)}
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 break-words text-sm font-semibold text-brand-accent" aria-live="polite">{pointCall ?? ''}</p>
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
