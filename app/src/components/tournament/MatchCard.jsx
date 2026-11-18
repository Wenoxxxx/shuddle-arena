const dateFormat = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' });
const statusNames = { scheduled: 'Pending', live: 'Live', completed: 'Finished', walkover: 'Walkover', bye: 'Bye', cancelled: 'Cancelled' };
const outcomeNames = { WITHDRAWN: 'Withdrawn', RETIRED: 'Retired', WALKOVER: 'Walkover', DOUBLE_DEFAULT: 'Double default', DISQUALIFIED: 'Disqualified' };

/** Read-only match summary card; `children` renders below the footer for page-specific actions. */
export default function MatchCard({ match, category, selected = false, children = null }) {
  const when = match.scheduledAt && new Date(match.scheduledAt);
  return <article aria-label={[category, match.round].filter(Boolean).join(' · ')}
    className={`min-w-0 divide-y divide-slate-600/60 rounded-xl border bg-slate-800 px-4 text-slate-100 shadow-sm ${selected ? 'border-indigo-400 ring-2 ring-indigo-400/40' : 'border-slate-600/60'}`}>
    <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-3 text-xs font-semibold uppercase tracking-wide">
      {when ? <><time dateTime={match.scheduledAt}>{dateFormat.format(when)} · {timeFormat.format(when)}</time>
        <span className="max-w-full break-words rounded bg-amber-300/10 px-2 py-1 text-amber-300">{match.court}</span></>
        : <span>Time to be announced</span>}
      <span className={`ml-auto inline-flex items-center gap-1.5 ${match.status === 'live' ? 'text-emerald-300' : 'text-slate-300'}`}>
        {match.status === 'live' && <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-emerald-400" />}
        {outcomeNames[match.outcomeType] ?? statusNames[match.status]}{match.corrected ? ' · Corrected' : ''}
      </span>
    </header>
    {match.sides.map((side, index) => {
      const names = typeof side === 'string' ? [side] : side.rosterNames ?? side.names;
      const points = match.scores.map(game => index === 0 ? game.a : game.b);
      return <div key={index} className="flex items-center justify-between gap-3 py-4">
        <div className="min-w-0">
          {(names.length ? names : ['TBD']).map((name, i) => <p key={i} className="break-words font-display text-base font-semibold uppercase leading-snug">{name}</p>)}
          {side.team && side.team !== 'None' && <p className="mt-1 break-words text-xs font-medium uppercase tracking-wide text-slate-300">{side.team}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span aria-label="Game scores" className="font-mono text-xl font-bold tabular-nums">{points.length ? points.join(' · ') : match.status === 'scheduled' ? '0' : '—'}</span>
          {match.winnerSide === index && <span className="rounded bg-emerald-800 px-2 py-0.5 text-xs font-bold uppercase text-white">Won</span>}
        </div>
      </div>;
    })}
    <footer className="break-words py-3 text-xs font-semibold uppercase tracking-wide text-slate-300">
      {category} {match.group ? '[Group ' + match.group + ']' : match.round}
      {match.umpire !== undefined && <p className="mt-1 normal-case">{match.umpire ? `Umpire: ${match.umpire}` : "No umpire assigned"}</p>}
    </footer>
    {children && <div className="py-3">{children}</div>}
  </article>;
}
