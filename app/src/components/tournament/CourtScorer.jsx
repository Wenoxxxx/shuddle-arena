import { Button } from '../ui/Button';

/** Transparent badminton scorer: header, big scores, tappable court diagram, status line, undo. */
export default function CourtScorer({ match, scoreState, busy, onPoint, onUndo, onComplete, onContinuePrompt }) {
  const game = scoreState.games?.at(-1) ?? { a: 0, b: 0 };
  const serverSide = scoreState.serverSide;
  const serverPoints = serverSide === 'B' ? game.b : game.a;
  const otherPoints = serverSide === 'B' ? game.a : game.b;
  const call = serverSide
    ? serverPoints === otherPoints ? `${serverPoints} all` : `${serverPoints}–${otherPoints}`
    : `${game.a}–${game.b}`;
  const names = new Map();
  for (const side of match.sides ?? []) {
    for (const player of side.players ?? []) names.set(String(player.id), player.name);
  }
  const serverName = serverSide ? names.get(String(scoreState.serverPlayerId)) ?? `Side ${serverSide}` : null;
  const serviceCourt = serverSide ? (serverPoints % 2 === 0 ? 'right' : 'left') : null;
  const target = (match.gamesPerMatch ?? 3) === 1 ? 31 : 21;
  const needed = Math.ceil((match.gamesPerMatch ?? 3) / 2);
  const gamePointSide = ['A', 'B'].find(side => {
    const x = side === 'A' ? game.a : game.b;
    const y = side === 'A' ? game.b : game.a;
    return (x >= target - 1 && x - y >= 2) || x === 29;
  }) ?? null;
  const sideNames = index => match.sides?.[index]?.names?.join(' / ') || `Side ${index ? 'B' : 'A'}`;
  const wins = gamePointSide === 'A' ? scoreState.gamesWonA ?? 0 : scoreState.gamesWonB ?? 0;
  const pointCall = gamePointSide && !scoreState.matchWinnerSide
    ? wins + 1 >= needed
      ? `Match point ${sideNames(gamePointSide === 'A' ? 0 : 1)}`
      : `Game point ${sideNames(gamePointSide === 'A' ? 0 : 1)}`
    : null;
  const boxName = side => court => {
    const id = scoreState.courtSides?.[side]?.[court];
    return id ? names.get(String(id)) ?? null : null;
  };
  const promptText = scoreState.prompt === 'interval' ? 'Interval at 11'
    : scoreState.prompt === 'change_ends' ? 'Change ends at 11'
    : scoreState.prompt === 'next_game' ? 'Next game: sides switch ends'
    : scoreState.prompt === 'match_complete' ? 'Match winner determined' : null;
  const scoringLocked = busy || Boolean(scoreState.prompt);
  const halfClass = side => `grid min-h-28 flex-1 grid-cols-2 divide-x divide-border rounded-xl border-2 bg-card sm:min-h-36 ${
    serverSide === side ? 'border-brand-accent' : 'border-border'}`;
  const boxClass = (side, court) => {
    const isServerBox = serverSide === side && serviceCourt === court;
    return `grid min-h-28 place-items-center p-2 text-center text-sm font-medium sm:min-h-36 ${
      isServerBox ? 'bg-brand-accent/15 text-foreground' : 'text-muted-foreground'}`;
  };
  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-muted/30 p-4 text-center">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Game {scoreState.currentGame} · {sideNames(0)} vs {sideNames(1)}
        </p>
        <p className="my-2 font-display text-5xl font-bold tabular-nums">{game.a} – {game.b}</p>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Games {scoreState.gamesWonA ?? 0}–{scoreState.gamesWonB ?? 0}
          {serverName ? ` · ${call}, ${serverName} serving (${serviceCourt})` : ` · ${call}`}
          {pointCall ? ` · ${pointCall}` : ''}
        </p>
      </div>
      {promptText && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
          <p className="font-semibold text-amber-900">{promptText}</p>
          {scoreState.prompt !== 'match_complete' && (
            <Button size="sm" className="mt-2" disabled={busy} onClick={onContinuePrompt}>Continue</Button>
          )}
        </div>
      )}
      <div className="grid gap-3 landscape:grid-cols-[auto_minmax(0,1fr)_auto] landscape:items-stretch">
        <Button className="min-h-16 text-2xl landscape:w-20 landscape:self-stretch" disabled={scoringLocked}
          aria-label="Award point to side A" onClick={() => onPoint('A')}>+1</Button>
        <div className="flex flex-col gap-2 sm:flex-row" role="group" aria-label="Court: tap a side to award the point">
          {['A', 'B'].map(side => (
            <button key={side} type="button" className={halfClass(side)} disabled={scoringLocked}
              aria-label={`Side ${side} court: tap to award the point`} onClick={() => onPoint(side)}>
              {['left', 'right'].map(court => (
                <span key={court} className={boxClass(side, court)}>
                  {boxName(side)(court) ?? <span className="text-xs">{court} court</span>}
                </span>
              ))}
            </button>
          ))}
        </div>
        <Button className="min-h-16 text-2xl landscape:w-20 landscape:self-stretch" disabled={scoringLocked}
          aria-label="Award point to side B" onClick={() => onPoint('B')}>+1</Button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button size="lg" variant="outline" className="min-h-14" disabled={busy} onClick={onUndo}>Undo last point</Button>
        {scoreState.matchWinnerSide && (
          <Button size="lg" className="min-h-14" disabled={busy} onClick={onComplete}>Confirm completion</Button>
        )}
      </div>
    </div>
  );
}
