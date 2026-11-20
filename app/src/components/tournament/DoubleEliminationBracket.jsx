const SECTIONS = [
  { key: 'winners', title: 'Winners bracket' },
  { key: 'losers', title: 'Losers bracket' },
  { key: 'grand_final', title: 'Grand final' },
];

function Side({ side }) {
  return <p className={`truncate text-sm ${side.winner ? 'font-semibold text-foreground' : side.placeholder || side.bye ? 'italic text-muted-foreground' : 'text-foreground'}`}>
    {side.label ?? 'TBD'}{side.mine ? ' (you)' : ''}
  </p>;
}

/** Double-elimination draw grouped into winners, losers and grand final columns; tap a match for details. */
export default function DoubleEliminationBracket({ rounds, champion, onSelect }) {
  return <div className="space-y-4">
    {champion && <p className="text-sm font-semibold">Champion: {champion.name}{champion.mine ? ' (you)' : ''}</p>}
    {SECTIONS.map(section => {
      const sectionRounds = rounds.filter(round => round.bracket === section.key);
      if (!sectionRounds.length) return null;
      return <section key={section.key} className="space-y-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{section.title}</h3>
        <div className="flex gap-3 overflow-x-auto pb-2">
          {sectionRounds.map(round => <div key={round.roundNo} className="w-48 shrink-0 space-y-2">
            <p className="text-xs font-medium text-muted-foreground">{round.name}</p>
            {round.matches.filter(match => match.status !== 'bye').map(match => <button key={match.id} type="button"
              className="w-full space-y-1 rounded-lg border border-border bg-background p-2 text-left hover:border-brand-accent"
              onClick={() => onSelect?.(match)}>
              <p className="text-xs text-muted-foreground">G{match.gameNumber ?? '?'} · {match.status}</p>
              {match.sides.map((side, index) => <Side key={index} side={side} />)}
              {match.games?.length > 0 && <p className="font-mono text-xs tabular-nums">{match.games.map(game => `${game.a}-${game.b}`).join(' · ')}</p>}
            </button>)}
          </div>)}
        </div>
      </section>;
    })}
  </div>;
}
