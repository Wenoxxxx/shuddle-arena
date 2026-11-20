import InitialsAvatar from '../profile/InitialsAvatar';

const dateFormat = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' });

const statusLabel = match => {
  if (match.outcomeType === 'RETIRED') return 'RET.';
  if (['WITHDRAWN', 'WALKOVER', 'DOUBLE_DEFAULT'].includes(match.outcomeType)) return 'W.O.';
  return { scheduled: 'PENDING', live: 'LIVE', completed: 'COMPLETED', walkover: 'W.O.', bye: 'BYE', cancelled: 'CANCELLED' }[match.status] ?? match.status;
};

const courtHue = name => [...String(name ?? '')].reduce((hue, char) => (hue * 31 + char.charCodeAt(0)) % 360, 7);

export function formatNextSide(side) {
  if (typeof side === 'string') return side;
  if (Array.isArray(side?.rosterNames) && side.rosterNames.length) return side.rosterNames.join(' / ');
  if (Array.isArray(side?.names) && side.names.length) return side.names.join(' / ');
  return 'TBD';
}

export function getNextMatch(allMatches, current) {
  if (!current?.scheduledAt || !current?.court) return null;
  const currentTime = +new Date(current.scheduledAt);
  if (!Number.isFinite(currentTime)) return null;
  let next = null;
  for (const candidate of allMatches ?? []) {
    if (candidate === current) continue;
    if ((candidate.court ?? '') !== (current.court ?? '')) continue;
    const time = candidate?.scheduledAt ? +new Date(candidate.scheduledAt) : NaN;
    if (!Number.isFinite(time) || time <= currentTime) continue;
    if (!next || time < +new Date(next.scheduledAt)) next = candidate;
  }
  return next;
}

/** Read-only match summary card; `children` renders below the footer for page-specific actions. */
export default function MatchCard({ match, category, selected = false, compact = false, children = null, next = null }) {
  const when = match.scheduledAt && new Date(match.scheduledAt);
  const sides = Array.isArray(match.sides) ? match.sides : [];
  const sets = Array.isArray(match.scores) ? match.scores : [];
  const oneGame = (match.gamesPerMatch ?? (sets.length > 1 ? 3 : 1)) === 1;
  const decided = match.winnerSide === 0 || match.winnerSide === 1;
  const pad = compact ? 'px-3' : 'px-4';
  const nextText = next ? `Next: ${next.category ?? category ?? ''} - ${formatNextSide(next.sides?.[0])} vs ${formatNextSide(next.sides?.[1])}` : '';
  return <article aria-label={[category, match.round].filter(Boolean).join(' · ')}
    className={`min-w-0 divide-y divide-border rounded-xl border bg-card ${pad} text-foreground shadow-sm ${selected ? 'border-brand-accent ring-2 ring-brand-accent/40' : 'border-border'}`}>
    <header className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 py-3 text-xs font-semibold uppercase tracking-wide">
      {when ? <><time dateTime={match.scheduledAt}>{dateFormat.format(when)} · {timeFormat.format(when)}</time>
        <span className="max-w-full truncate rounded px-2 py-1" style={{
          backgroundColor: `hsl(${courtHue(match.court)} 70% 88%)`,
          color: `hsl(${courtHue(match.court)} 45% 26%)`,
        }}>{match.court}</span></>
        : null}
      <span className={`ml-auto inline-flex shrink-0 items-center gap-1.5 ${match.status === 'live' ? 'text-emerald-600' : 'text-muted-foreground'}`}>
        {match.status === 'live' && <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-emerald-400" />}
        {statusLabel(match)}{match.corrected ? ' · Corrected' : ''}
      </span>
    </header>
    {sides.map((side, index) => {
      const names = typeof side === 'string' ? [side] : side.rosterNames ?? side.names ?? [];
      const wins = sets.filter(game => index === 0 ? game.a > game.b : game.b > game.a).length;
      const won = decided && match.winnerSide === index;
      const lost = decided && match.winnerSide !== index;
      return <div key={index} className="flex items-center justify-between gap-3 py-4">
        <div className={`min-w-0 ${lost ? 'text-muted-foreground' : ''}`}>
          {(names.length ? names : ['TBD']).map((name, i) => <p key={i} className={`flex min-w-0 items-center gap-2 break-words font-display text-base font-semibold uppercase leading-snug ${won ? 'text-foreground' : ''}`}>
            {name !== 'TBD' && <InitialsAvatar name={name} />}<span className="min-w-0 truncate">{name}</span></p>)}
          {side.team && side.team !== 'None' && <p className="mt-1 truncate break-words text-xs font-medium uppercase tracking-wide text-muted-foreground">{side.team}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {oneGame
            ? <span aria-label="Points" className="font-mono text-xl font-bold tabular-nums">{sets.map(game => index === 0 ? game.a : game.b).join(' · ') || (match.status === 'scheduled' ? '0' : '—')}</span>
            : <>
              <span aria-label="Games won" className="font-mono text-xl font-bold tabular-nums">{sets.length ? wins : match.status === 'scheduled' ? '0' : '—'}</span>
              {sets.length > 0 && <span className="font-mono text-xs tabular-nums text-muted-foreground">{sets.map(game => `${game.a}-${game.b}`).join(' · ')}</span>}
            </>}
          {match.mySide !== null && match.mySide !== undefined && decided && (
            <span className={`rounded px-2 py-0.5 text-xs font-bold uppercase ${won ? 'bg-emerald-800 text-white' : 'bg-muted text-muted-foreground'}`}>
              {won ? 'WON' : 'LOST'}
            </span>
          )}
        </div>
      </div>;
    })}
    <footer className="break-words py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      {(category ?? '').toUpperCase()} [{match.group ? `BRACKET ${match.group}` : (match.round ?? '').toUpperCase()}]
      {match.umpire !== undefined && <p className="mt-1 normal-case">{match.umpire ? `Umpire: ${match.umpire}` : 'No umpire assigned'}</p>}
      {next && (
        <p title={nextText} className="mt-1 min-w-0 truncate text-[11px] font-medium normal-case text-muted-foreground">
          {nextText}
        </p>
      )}
    </footer>
    {children && <div className="py-3">{children}</div>}
  </article>;
}
