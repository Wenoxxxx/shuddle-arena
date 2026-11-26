import { Button } from '../ui/Button';
import { cn } from '../../lib/utils';

const other = side => (side === 'A' ? 'B' : 'A');

/** Umpire scoreboard: scores over the court, one box per side, +1 rails on the outside. */
export default function CourtScorer({ match, scoreState, busy, onPoint, onUndo, onComplete, onContinuePrompt }) {
  const game = scoreState.games?.at(-1) ?? { a: 0, b: 0 };
  const points = side => (side === 'A' ? game.a : game.b);
  const serverSide = scoreState.serverSide;
  const leftSide = scoreState.ends?.A === 'far' ? 'B' : 'A';
  const rightSide = other(leftSide);
  const names = new Map();
  for (const side of match.sides ?? []) {
    for (const player of side.players ?? []) names.set(String(player.id), player.name);
  }
  const sideName = side => match.sides?.[side === 'A' ? 0 : 1]?.names?.join(' / ') || `Side ${side}`;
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

  // Score parity decides the court: even = right court, odd = left court. The server stands there
  // and serves diagonally to the receiver in the opposite court.
  const serverCourt = points(serverSide) % 2 === 0 ? 'right' : 'left';
  const receiverCourt = serverCourt === 'right' ? 'left' : 'right';
  const side = side => {
    const serving = side === serverSide;
    const id = scoreState.courtSides?.[side]?.[serving ? serverCourt : receiverCourt];
    return (
      <div className={cn(
        'grid min-h-40 place-content-center gap-2 bg-card p-3 text-center sm:min-h-52',
        serving && 'bg-brand-accent/30',
      )}>
        {id && <span className="break-words text-base font-semibold sm:text-lg">{names.get(String(id))}</span>}
        <span className="text-xs font-bold uppercase tracking-widest text-brand-accent">{serving ? 'Serving' : 'Receiving'}</span>
      </div>
    );
  };
  const rail = side => <Button type="button" aria-label={`Point for ${sideName(side)}`} disabled={scoringLocked}
    onClick={() => onPoint(side)} className="min-h-40 text-3xl font-bold sm:min-h-52">+1</Button>;

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-3 select-none">
      <div className="grid grid-cols-[minmax(56px,88px)_minmax(0,1fr)_minmax(56px,88px)] items-center gap-3">
        {rail(leftSide)}
        <div className="grid min-w-0 gap-2">
          <div className="grid grid-cols-2 text-center">
            {[leftSide, rightSide].map(s => <div key={s}>
              <p className="font-display text-6xl font-bold tabular-nums text-brand-accent sm:text-7xl">{points(s)}</p>
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{sideName(s)}</p>
            </div>)}
          </div>
          <div className="grid grid-cols-2 gap-[3px] rounded-lg border border-border bg-border p-[3px]">
            {side(leftSide)}
            {side(rightSide)}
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
