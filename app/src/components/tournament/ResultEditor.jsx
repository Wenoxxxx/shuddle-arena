import { useState } from 'react';
import { Button } from '../ui/Button';
import { Input } from '../ui/input';

const sideLabel = (match, index) => match.sides?.[index]?.names?.join(' / ') || `Side ${index ? 'B' : 'A'}`;

/** Final-score form. Corrections always require a reason, which is logged with the audit entry. */
export default function ResultEditor({ match, correction = false, busy = false, onSave, onCancel }) {
  const [outcomeType, setOutcomeType] = useState(correction ? match.outcomeType ?? 'NORMAL' : 'NORMAL');
  const [winnerSide, setWinnerSide] = useState(match.winnerSide === 1 ? 'B' : 'A');
  const [reason, setReason] = useState('');
  const [games, setGames] = useState(match.scores?.length ? match.scores.map(({ a, b }) => ({ a, b })) : [{ a: 21, b: 0 }, { a: 21, b: 0 }]);
  const setGame = (index, side, value) => setGames(current => current.map((game, i) => i === index ? { ...game, [side]: Number(value) } : game));
  const selectClass = 'h-10 rounded-lg border border-border bg-background px-3';
  const reasonRequired = correction || ['RETIRED', 'DISQUALIFIED'].includes(outcomeType);
  return <form className="grid gap-3 rounded-xl border border-border p-3" noValidate onSubmit={event => {
    event.preventDefault();
    onSave({
      outcomeType, reason,
      winnerSide: outcomeType === 'DOUBLE_DEFAULT' ? undefined : winnerSide,
      games: outcomeType === 'NORMAL' ? games : undefined,
    });
  }}>
    <p className="font-semibold">{correction ? 'Correct result' : 'Enter final score'}</p>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">Outcome
        <select className={selectClass} value={outcomeType} onChange={event => setOutcomeType(event.target.value)}>
          {[['NORMAL', 'Played to completion'], ['WALKOVER', 'Walkover'], ['RETIRED', 'Retired'], ['DISQUALIFIED', 'Disqualified'], ['DOUBLE_DEFAULT', 'Double default']]
            .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {outcomeType !== 'DOUBLE_DEFAULT' && <label className="grid gap-1 text-sm">Winner
        <select className={selectClass} value={winnerSide} onChange={event => setWinnerSide(event.target.value)}>
          <option value="A">{sideLabel(match, 0)}</option>
          <option value="B">{sideLabel(match, 1)}</option>
        </select>
      </label>}
    </div>
    {outcomeType === 'NORMAL' && <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Per-game scores (side A – side B)</p>
      {games.map((game, index) => <div key={index} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <Input type="number" min="0" max="200" aria-label={`Game ${index + 1} side A`} value={game.a}
          onChange={event => setGame(index, 'a', event.target.value)} />
        <span className="text-muted-foreground">–</span>
        <Input type="number" min="0" max="200" aria-label={`Game ${index + 1} side B`} value={game.b}
          onChange={event => setGame(index, 'b', event.target.value)} />
      </div>)}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" type="button" variant="outline" disabled={games.length >= 3}
          onClick={() => setGames(current => [...current, { a: 0, b: 0 }])}>Add game</Button>
        <Button size="sm" type="button" variant="ghost" disabled={games.length <= 1}
          onClick={() => setGames(current => current.slice(0, -1))}>Remove last game</Button>
      </div>
    </div>}
    <Input aria-label="Correction reason" placeholder={reasonRequired ? 'Reason (required)' : 'Optional note'} maxLength={500}
      required={reasonRequired} value={reason} onChange={event => setReason(event.target.value)} />
    <div className="flex flex-wrap gap-2">
      <Button type="submit" size="sm" disabled={busy}>{busy ? 'Saving…' : correction ? 'Save correction' : 'Record result'}</Button>
      <Button size="sm" type="button" variant="outline" onClick={onCancel}>Cancel</Button>
    </div>
  </form>;
}
