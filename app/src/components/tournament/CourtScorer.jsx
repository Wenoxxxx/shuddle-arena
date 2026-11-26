import { Button } from '../ui/Button';

const other = side => (side === 'A' ? 'B' : 'A');

/** Umpire scoreboard, laid out as in Umpire Console.html: names and game table on top, scores centred, court halves, +1 rails. */
export default function CourtScorer({ match, scoreState, busy, onPoint, onUndo, onComplete, onContinuePrompt }) {
  const game = scoreState.games?.at(-1) ?? { a: 0, b: 0 };
  const points = side => (side === 'A' ? game.a : game.b);
  const serverSide = scoreState.serverSide;
  const serverId = String(scoreState.serverPlayerId ?? '');
  const receiverId = String(scoreState.receiverPlayerId ?? '');
  const leftSide = scoreState.ends?.A === 'far' ? 'B' : 'A';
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

  const occupant = (side, court) => {
    const id = scoreState.courtSides?.[side]?.[court];
    return id ? String(id) : null;
  };
  const box = (side, court) => {
    const id = occupant(side, court);
    const serving = side === serverSide && id === serverId;
    const receiving = id !== null && id === receiverId;
    return (
      <div key={`${side}-${court}`} className={`grid min-h-24 place-content-center gap-1 p-2 text-center sm:min-h-32 ${
        serving ? 'bg-[#d2553f] text-white' : 'bg-[#1e1f1e]'} ${receiving ? 'shadow-[inset_0_0_0_3px_#2dd4bf]' : ''}`}>
        {id && <span className="text-sm font-semibold break-words sm:text-base">{names.get(id)}</span>}
        {(serving || receiving) && <span className={`text-[11px] font-bold uppercase tracking-widest ${receiving ? 'text-[#2dd4bf]' : ''}`}>
          {serving ? 'Serving' : 'Receiving'}
        </span>}
      </div>
    );
  };
  const half = position => {
    const side = position === 'L' ? leftSide : other(leftSide);
    const courts = position === 'L' ? ['left', 'right'] : ['right', 'left'];
    return <div className="grid grid-rows-2 gap-[3px] bg-[#bdbdbd]" key={position}>
      {courts.map(court => box(side, court))}
    </div>;
  };
  const rail = side => <Button type="button" aria-label={`Point for ${sideName(side)}`} disabled={scoringLocked}
    onClick={() => onPoint(side)}
    className="flex h-full min-h-24 flex-col items-center justify-center gap-2 rounded-xl bg-[#2c2d2c] text-2xl font-bold text-[#ececec] hover:bg-[#3a3b3a] sm:text-3xl">
    <span>+1</span>
    <small className="text-xs font-semibold uppercase tracking-widest text-[#9a9a9a] [writing-mode:vertical-rl] rotate-180">
      {sideName(side)}
    </small>
  </Button>;
  const leftTeam = leftSide;
  const rightTeam = other(leftSide);

  return (
    <div className="space-y-3 rounded-2xl bg-[#0b0c0b] p-3 text-[#ececec] select-none">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-2xl font-bold text-[#f5a524]">Game {scoreState.currentGame}</p>
          {['A', 'B'].map(side => <p key={side} className="flex items-center gap-2 text-sm font-semibold">
            <span className={`inline-block size-2 rounded-full ${serverSide === side ? 'bg-[#2dd4bf]' : 'bg-transparent'}`} />
            <span className="break-words">{sideName(side)}</span>
          </p>)}
        </div>
        <table className="shrink-0 border-collapse text-right text-sm tabular-nums text-[#9a9a9a]" aria-label="Game scores">
          <tbody>
            {['A', 'B'].map(side => <tr key={side}>
              <th className="rounded bg-[#2c2d2c] px-2 text-center font-semibold text-[#ececec]" title="Games won">
                {side === 'A' ? scoreState.gamesWonA : scoreState.gamesWonB}
              </th>
              {scoreState.games.map((g, i) => <td key={i} className="px-1.5">{side === 'A' ? g.a : g.b}</td>)}
              <td className="px-1.5 font-bold text-[#ececec]">{points(side)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-[minmax(56px,88px)_minmax(0,1fr)_minmax(56px,88px)] gap-3">
        {rail(leftTeam)}
        <div className="grid min-w-0 gap-1">
          <div className="grid grid-cols-2 text-center">
            {[leftTeam, rightTeam].map(side => <div key={side}>
              <p className="text-6xl font-bold tabular-nums text-[#2dd4bf] sm:text-7xl">{points(side)}</p>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#9a9a9a]">{sideName(side)}</p>
            </div>)}
          </div>
          <div className="grid grid-cols-2 gap-2 rounded bg-[#bdbdbd] p-[3px]">
            {half('L')}
            {half('R')}
          </div>
        </div>
        {rail(rightTeam)}
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 break-words text-base font-semibold" aria-live="polite">
          {status}{pointCall && <> · <em className="not-italic text-[#f5a524]">{pointCall}</em></>}
        </p>
        <Button type="button" className="min-h-12 bg-[#2c2d2c] font-bold text-[#ececec] hover:bg-[#3a3b3a]" disabled={busy} onClick={onUndo}>
          Undo
        </Button>
      </div>
      {promptText && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900">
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
