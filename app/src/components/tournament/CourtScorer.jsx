import { Button } from '../ui/Button';
import { cn } from '../../lib/utils';

const other = side => (side === 'A' ? 'B' : 'A');

/** Umpire scoreboard: names and game table on top, scores over the court, every button under the court. */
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
  const status = points('A') === 0 && points('B') === 0
    ? 'Love all, play'
    : points('A') === points('B') ? `${points('A')} all` : `${points('A')}–${points('B')}`;

  // Score parity decides the court: even = right court, odd = left court. The server stands there
  // and serves diagonally to the receiver in the opposite court.
  const serverPoints = points(serverSide);
  const serverCourt = serverPoints % 2 === 0 ? 'right' : 'left';
  const receiverCourt = serverCourt === 'right' ? 'left' : 'right';
  const receivingSide = other(serverSide);
  const occupant = (side, court) => {
    const id = scoreState.courtSides?.[side]?.[court];
    return id ? String(id) : null;
  };
  const box = (side, court) => {
    const id = occupant(side, court);
    const serving = side === serverSide && court === serverCourt;
    const receiving = side === receivingSide && court === receiverCourt;
    return (
      <div key={`${side}-${court}`} className={cn(
        'grid min-h-24 place-content-center gap-1 bg-card p-2 text-center sm:min-h-32',
        serving && 'bg-brand-accent/20 text-foreground',
        receiving && 'ring-2 ring-inset ring-brand-accent/70',
        !serving && !receiving && 'text-muted-foreground',
      )}>
        {id && <span className="break-words text-sm font-semibold sm:text-base">{names.get(id)}</span>}
        {(serving || receiving) && <span className="text-[11px] font-bold uppercase tracking-widest text-brand-accent">
          {serving ? 'Serving' : 'Receiving'}
        </span>}
      </div>
    );
  };
  const half = position => {
    const side = position === 'L' ? leftSide : rightSide;
    const courts = position === 'L' ? ['left', 'right'] : ['right', 'left'];
    return <div className="grid grid-rows-2 gap-[3px] bg-border" key={position}>
      {courts.map(court => box(side, court))}
    </div>;
  };

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-3 select-none">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xl font-bold text-brand-accent">Game {scoreState.currentGame}</p>
          {['A', 'B'].map(side => <p key={side} className="flex items-center gap-2 text-sm font-semibold">
            <span className={cn('inline-block size-2 rounded-full', serverSide === side ? 'bg-brand-accent' : 'bg-transparent')} />
            <span className="break-words">{sideName(side)}</span>
          </p>)}
        </div>
        <table className="shrink-0 border-collapse text-right text-sm tabular-nums text-muted-foreground" aria-label="Game scores">
          <tbody>
            {['A', 'B'].map(side => <tr key={side}>
              <th className="rounded bg-muted px-2 text-center font-semibold text-foreground" title="Games won">
                {side === 'A' ? scoreState.gamesWonA : scoreState.gamesWonB}
              </th>
              {scoreState.games.map((g, i) => <td key={i} className="px-1.5">{side === 'A' ? g.a : g.b}</td>)}
              <td className="px-1.5 font-bold text-foreground">{points(side)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-2 text-center">
        {[leftSide, rightSide].map(side => <div key={side}>
          <p className="font-display text-6xl font-bold tabular-nums text-brand-accent sm:text-7xl">{points(side)}</p>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{sideName(side)}</p>
        </div>)}
      </div>
      <div className="grid grid-cols-2 gap-[3px] rounded-lg border border-border bg-border p-[3px]">
        {half('L')}
        {half('R')}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[leftSide, rightSide].map(side => <Button key={side} type="button" size="lg" className="min-h-14 text-lg"
          aria-label={`Point for ${sideName(side)}`} disabled={scoringLocked} onClick={() => onPoint(side)}>
          +1 {sideName(side)}
        </Button>)}
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 break-words text-sm font-semibold" aria-live="polite">
          Games {scoreState.gamesWonA ?? 0}–{scoreState.gamesWonB ?? 0} · {status}, {names.get(String(scoreState.serverPlayerId))} serving ({serverCourt})
          {pointCall && <> · <em className="not-italic text-brand-accent">{pointCall}</em></>}
        </p>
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
