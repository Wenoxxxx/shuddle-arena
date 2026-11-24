import { toast } from 'sonner';
import { Button } from '../ui/Button';
import { scoreCall, serviceCourt, timeoutsLeft } from '../../lib/pickleball';

const SIDES = ['A', 'B'];
const sideIndex = side => side === 'B' ? 1 : 0;
const playerName = (match, side, playerId) => match.sides[sideIndex(side)]?.players
  ?.find(player => String(player.id) === String(playerId))?.name;
const teamName = (match, side) => match.sides[sideIndex(side)]?.names?.join(' / ') || `Side ${side}`;

/** Umpire controls for a live pickleball match: call, server, Point / Fault / Timeout / Undo. */
export default function PickleballScoreboard({ match, rules, busy, request }) {
  const state = match.scoreState;
  const serving = state.serverSide;
  const receiving = serving === 'A' ? 'B' : 'A';
  const game = state.games.at(-1) ?? { a: 0, b: 0 };
  const perGame = rules?.timeoutsPerGame ?? 2;
  const blocked = busy || Boolean(state.prompt);
  const retire = side => {
    const reason = window.prompt(`Reason for retiring side ${side} (required)`);
    if (reason === null) return;
    if (!reason.trim()) { toast.error('Retirement needs a reason'); return; }
    request('retire', { losingSide: side, reason: reason.trim() });
  };

  return <div className="space-y-3">
    <div className="rounded-[8px] bg-muted/30 p-4 text-center">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Game {state.currentGame} · {state.rallyScoring ? 'Rally scoring' : 'Side-out scoring'}
      </p>
      <p className="my-2 font-display text-5xl font-bold tabular-nums" aria-label="Score call">{scoreCall(state)}</p>
      <p className="break-words text-sm text-muted-foreground">
        Serving: {teamName(match, serving)}
        {state.serverNumber ? ` · Server ${state.serverNumber}` : ''}
        {' · '}{playerName(match, serving, state.serverPlayerId) ?? '—'} from the {serviceCourt(state)} court
      </p>
      <p className="break-words text-sm text-muted-foreground">Receiving: {playerName(match, receiving, state.receiverPlayerId) ?? '—'} (diagonal)</p>
      <p className="mt-2 text-sm tabular-nums">Side A {game.a} – {game.b} Side B</p>
      <p className="mt-1 break-words text-xs text-muted-foreground">
        Games: {state.games.map(item => `${item.a}-${item.b}`).join(' · ')}
      </p>
    </div>

    {state.prompt && <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
      <p className="font-semibold text-amber-900">
        {state.prompt === 'next_game' ? 'Game over: switch ends for the next game' : 'Match winner determined'}
      </p>
      {state.prompt === 'next_game' && <Button size="sm" className="mt-2" disabled={busy}
        onClick={() => request('resolvePrompt', {})}>Start next game</Button>}
    </div>}

    <div className="grid grid-cols-2 gap-3">
      <Button className="min-h-20 text-xl" disabled={blocked} onClick={() => request('point', { side: serving })}>
        Point<span className="sr-only"> for the serving side</span>
      </Button>
      <Button className="min-h-20 text-xl" variant="outline" disabled={blocked} onClick={() => request('point', { side: receiving })}>
        {state.rallyScoring ? 'Fault (receiver scores)' : state.serverNumber === 1 ? 'Fault → server 2' : 'Fault → side-out'}
      </Button>
    </div>
    <div className="grid grid-cols-2 gap-3">
      {SIDES.map(side => <Button key={side} variant="outline" disabled={blocked || timeoutsLeft(state, side, perGame) === 0}
        onClick={() => request('timeout', { side })}>
        Timeout side {side} ({timeoutsLeft(state, side, perGame)} left)
      </Button>)}
    </div>
    <div className="grid grid-cols-2 gap-3">
      <Button size="lg" variant="outline" className="min-h-14" disabled={busy} onClick={() => request('undo', {})}>Undo</Button>
      {state.matchWinnerSide && <Button size="lg" className="min-h-14" disabled={busy}
        onClick={() => request('complete', {})}>Confirm completion</Button>}
    </div>
    <div className="flex flex-wrap gap-2">
      {SIDES.map(side => <Button key={side} size="sm" variant="outline" disabled={busy} onClick={() => retire(side)}>Retire side {side}</Button>)}
      {['A', 'B', 'both'].map(side => <Button key={side} size="sm" variant="outline" disabled={busy}
        onClick={() => request('startDefault', { absentSide: side })}>{side === 'both' ? 'Both absent' : `Side ${side} absent`}</Button>)}
    </div>
  </div>;
}
