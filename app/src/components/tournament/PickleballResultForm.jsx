import { useRef, useState } from 'react';
import { Button } from '../ui/Button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { GAMES_OPTIONS, POINTS_OPTIONS, checkResult, gamesToWin } from '../../lib/pickleball';

const OUTCOMES = [['NORMAL', 'Played to the end'], ['RETIRED', 'Retired (injury or quit)'], ['WALKOVER', 'Walkover (no-show)']];
const selectClass = 'h-11 w-full rounded-lg border border-border bg-background px-3 text-sm';
const sideName = (match, index) => match.sides?.[index]?.names?.join(' / ') || `Side ${index ? 'B' : 'A'}`;
const toNumber = value => value === '' ? Number.NaN : Number(value);
const asText = games => games.map(({ a, b }) => ({ a: String(a), b: String(b) }));

/**
 * Final-result entry for a finished pickleball match: per-game scores with live rule checks, a read-only
 * winner, then a confirmation summary before `onSubmit` saves. `referee` hides the organizer-only fields.
 */
export default function PickleballResultForm({ match, referee = false, editing = false, busy = false, error = '', onSubmit, onCancel }) {
  const initialFormat = {
    pointsPerGame: match.rules?.pointsPerGame ?? 11,
    gamesPerMatch: match.rules?.gamesPerMatch ?? match.gamesPerMatch ?? 1,
  };
  const [format, setFormat] = useState(initialFormat);
  const [outcomeType, setOutcomeType] = useState(editing ? match.outcomeType ?? 'NORMAL' : 'NORMAL');
  const [games, setGames] = useState(() => editing && match.scores?.length
    ? asText(match.scores)
    : Array.from({ length: gamesToWin(initialFormat.gamesPerMatch) }, () => ({ a: '', b: '' })));
  const [chosenWinner, setChosenWinner] = useState(match.winnerSide === 1 ? 'B' : 'A');
  const [details, setDetails] = useState({
    courtLabel: match.resultEntry?.courtLabel ?? '', refereeName: match.resultEntry?.refereeName ?? '', notes: match.resultEntry?.notes ?? '',
  });
  const [reviewing, setReviewing] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const sending = useRef(false);

  const rules = { ...format, winBy: 2, cap: match.rules?.cap ?? 99 };
  const numericGames = games.map(game => ({ a: toNumber(game.a), b: toNumber(game.b) }));
  const check = checkResult(numericGames, rules);
  const normal = outcomeType === 'NORMAL';
  const winnerSide = normal ? check.winnerSide : chosenWinner;
  const partialError = outcomeType === 'RETIRED'
    && numericGames.some(game => ![game.a, game.b].every(points => Number.isInteger(points) && points >= 0))
    ? 'Scores must be whole numbers, 0 or more' : '';
  const formError = normal ? (check.gameErrors.some(Boolean) ? '' : check.error)
    : partialError || (outcomeType === 'RETIRED' && !details.notes.trim() ? 'A retirement needs a reason in the notes' : '');
  const ready = normal ? Boolean(check.winnerSide) : !formError;
  const touched = game => game.a !== '' && game.b !== '';

  const setGame = (index, side, value) => setGames(current => current.map((game, i) => i === index ? { ...game, [side]: value.replace(/\D/g, '').slice(0, 2) } : game));
  const setDetail = (key, value) => setDetails(current => ({ ...current, [key]: value }));
  function changeGamesPerMatch(value) {
    const gamesPerMatch = Number(value);
    setFormat(current => ({ ...current, gamesPerMatch }));
    setGames(current => {
      const trimmed = current.slice(0, gamesPerMatch);
      while (trimmed.length < gamesToWin(gamesPerMatch)) trimmed.push({ a: '', b: '' });
      return trimmed;
    });
  }

  function review(event) {
    event.preventDefault();
    setShowErrors(true);
    if (ready) setReviewing(true);
  }

  async function confirm() {
    // The ref blocks a second click before React re-renders the disabled button.
    if (sending.current || busy) return;
    sending.current = true;
    try {
      await onSubmit({
        outcomeType, format,
        games: outcomeType === 'WALKOVER' ? [] : numericGames,
        ...(normal ? {} : { winnerSide }),
        courtLabel: details.courtLabel.trim(), refereeName: details.refereeName.trim(), notes: details.notes.trim(),
      });
    } finally {
      sending.current = false;
    }
  }

  const title = editing ? 'Edit final result' : 'Enter final result';
  const scoreLine = games.filter(touched).map(game => `${game.a}-${game.b}`).join(', ');

  if (reviewing) {
    return <section aria-label="Confirm result" className="grid gap-3 rounded-xl border border-border p-3 sm:p-4">
      <p className="font-semibold">Check the result before saving</p>
      <dl className="grid gap-2 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-4">
        <dt className="text-muted-foreground">Match</dt><dd className="break-words">{sideName(match, 0)} vs {sideName(match, 1)}</dd>
        <dt className="text-muted-foreground">Format</dt><dd>Best of {format.gamesPerMatch}, games to {format.pointsPerGame}, win by 2</dd>
        {outcomeType !== 'WALKOVER' && <><dt className="text-muted-foreground">Games</dt>
          <dd><ol className="space-y-0.5">{games.filter(touched).map((game, index) => <li key={index} className="tabular-nums">Game {index + 1}: {game.a}-{game.b}</li>)}</ol></dd></>}
        {!normal && <><dt className="text-muted-foreground">Outcome</dt><dd>{OUTCOMES.find(([value]) => value === outcomeType)[1]}</dd></>}
        <dt className="text-muted-foreground">Winner</dt><dd className="font-semibold">{sideName(match, winnerSide === 'B' ? 1 : 0)}</dd>
        {details.courtLabel.trim() && <><dt className="text-muted-foreground">Court</dt><dd>{details.courtLabel.trim()}</dd></>}
        {details.refereeName.trim() && <><dt className="text-muted-foreground">Referee</dt><dd>{details.refereeName.trim()}</dd></>}
        {details.notes.trim() && <><dt className="text-muted-foreground">Notes</dt><dd className="break-words">{details.notes.trim()}</dd></>}
      </dl>
      <p className="text-xs text-muted-foreground">Saving marks the match completed and updates standings and the bracket.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="grid gap-2 sm:flex sm:flex-wrap">
        <Button type="button" className="min-h-11" disabled={busy} onClick={confirm}>{busy ? 'Saving…' : editing ? 'Confirm and save changes' : 'Confirm and save'}</Button>
        <Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={() => setReviewing(false)}>Back to edit</Button>
      </div>
    </section>;
  }

  return <form noValidate onSubmit={review} aria-label={title} className="grid gap-4 rounded-xl border border-border p-3 sm:p-4">
    <div>
      <p className="font-semibold">{title}</p>
      <p className="break-words text-sm text-muted-foreground">{sideName(match, 0)} <span aria-hidden="true">vs</span><span className="sr-only">versus</span> {sideName(match, 1)}</p>
    </div>

    <div className="grid gap-3 sm:grid-cols-3">
      <label className="grid gap-1 text-sm">Outcome
        <select className={selectClass} value={outcomeType} onChange={event => setOutcomeType(event.target.value)}>
          {OUTCOMES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {referee
        ? <p className="text-sm sm:col-span-2 sm:self-end">Best of {format.gamesPerMatch} · games to {format.pointsPerGame}, win by 2</p>
        : <>
          <label className="grid gap-1 text-sm">Best of
            <select className={selectClass} value={format.gamesPerMatch} onChange={event => changeGamesPerMatch(event.target.value)}>
              {GAMES_OPTIONS.map(value => <option key={value} value={value}>{value === 1 ? '1 game' : `${value} games`}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">Games to
            <select className={selectClass} value={format.pointsPerGame} onChange={event => setFormat(current => ({ ...current, pointsPerGame: Number(event.target.value) }))}>
              {POINTS_OPTIONS.map(value => <option key={value} value={value}>{value} points, win by 2</option>)}
            </select>
          </label>
        </>}
    </div>

    {outcomeType !== 'WALKOVER' && <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">{normal ? 'Score of each game' : 'Games played before the match stopped (optional)'}</legend>
      <div className="grid grid-cols-[3.5rem_1fr_1fr] gap-2 text-xs font-medium text-muted-foreground" aria-hidden="true">
        <span /><span className="truncate">{sideName(match, 0)}</span><span className="truncate">{sideName(match, 1)}</span>
      </div>
      {games.map((game, index) => {
        const message = normal && (showErrors || touched(game)) ? check.gameErrors[index] : '';
        const errorId = `game-${index + 1}-error`;
        return <div key={index} className="grid gap-1">
          <div className="grid grid-cols-[3.5rem_1fr_1fr] items-center gap-2">
            <span className="text-sm font-medium">Game {index + 1}</span>
            {['a', 'b'].map((side, sideIndex) => <Input key={side} type="text" inputMode="numeric" pattern="[0-9]*" className="h-11 text-center text-lg tabular-nums"
              aria-label={`Game ${index + 1} ${sideName(match, sideIndex)} points`} aria-invalid={Boolean(message)} aria-describedby={message ? errorId : undefined}
              value={game[side]} onChange={event => setGame(index, side, event.target.value)} />)}
          </div>
          {message && <p id={errorId} className="text-sm text-destructive">Game {index + 1}: {message}</p>}
        </div>;
      })}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" type="button" variant="outline" disabled={games.length >= format.gamesPerMatch || (normal && Boolean(check.winnerSide))}
          onClick={() => setGames(current => [...current, { a: '', b: '' }])}>Add game</Button>
        <Button size="sm" type="button" variant="ghost" disabled={games.length <= 1}
          onClick={() => setGames(current => current.slice(0, -1))}>Remove last game</Button>
      </div>
    </fieldset>}

    {normal
      ? <p className="rounded-lg bg-muted/40 p-3 text-sm" aria-live="polite">
        Winner: <output className="font-semibold">{check.winnerSide ? `${sideName(match, check.winnerSide === 'A' ? 0 : 1)} (${Math.max(check.wins.A, check.wins.B)}-${Math.min(check.wins.A, check.wins.B)} in games)` : 'decided from the game scores'}</output>
      </p>
      : <label className="grid gap-1 text-sm">Winner
        <select className={selectClass} value={chosenWinner} onChange={event => setChosenWinner(event.target.value)}>
          <option value="A">{sideName(match, 0)}</option>
          <option value="B">{sideName(match, 1)}</option>
        </select>
      </label>}

    <div className="grid gap-3 sm:grid-cols-2">
      {!referee && <>
        <label className="grid gap-1 text-sm">Court (optional)
          <Input className="h-11" maxLength={60} value={details.courtLabel} placeholder={match.court ?? 'Court 1'} onChange={event => setDetail('courtLabel', event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">Referee (optional)
          <Input className="h-11" maxLength={120} value={details.refereeName} onChange={event => setDetail('refereeName', event.target.value)} />
        </label>
      </>}
      <label className="grid gap-1 text-sm sm:col-span-2">{outcomeType === 'RETIRED' ? 'Notes (reason required)' : 'Notes (optional)'}
        <Textarea rows={2} maxLength={500} value={details.notes} onChange={event => setDetail('notes', event.target.value)} />
      </label>
    </div>

    {showErrors && formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
    {!showErrors && normal && scoreLine && check.error && !check.gameErrors.some(Boolean) && <p className="text-sm text-muted-foreground">{check.error}</p>}
    <div className="grid gap-2 sm:flex sm:flex-wrap">
      <Button type="submit" className="min-h-11" disabled={busy}>Review result</Button>
      <Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>
    </div>
  </form>;
}
