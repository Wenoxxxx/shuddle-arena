import { Network, Shuffle } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const rounds = [
  {
    name: 'Quarterfinals',
    matches: [
      { top: 'A. Morgan (1)', bottom: 'D. Cruz (8)', score: '21–14, 21–17', winner: 'top', state: 'Completed' },
      { title: 'QF2', top: 'J. Santos (4)', bottom: 'G. Lim (5)', score: '19–21, 21–16, 21–12', winner: 'top', state: 'Completed' },
    ],
  },
  {
    name: 'Semifinals',
    matches: [
      { title: 'SF1', top: 'A. Morgan (1)', bottom: 'J. Santos (4)', score: 'Today · 10:00', winner: null, state: 'Scheduled' },
      { title: 'SF2', top: 'M. Reyes (3)', bottom: 'P. Aquino (2)', score: 'Today · 11:30', winner: null, state: 'Scheduled' },
    ],
  },
  {
    name: 'Final',
    matches: [
      { title: 'F', top: 'TBD', bottom: 'TBD', score: 'Today · 14:00', winner: null, state: 'Scheduled' },
    ],
  },
];

function MatchCard({ match }) {
  return (
    <div className="rounded-2xl border border-border bg-muted/20 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-muted-foreground">{match.title ?? 'QF1'}</p>
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${match.state === 'Completed' ? 'bg-green-100 text-green-700' : 'bg-muted text-muted-foreground'}`}>
          {match.state}
        </span>
      </div>
      {['top', 'bottom'].map((side) => (
        <p
          key={side}
          className={`mt-2 flex items-center justify-between rounded-xl px-3 py-2 text-sm font-semibold ${
            match.winner === side ? 'bg-brand-accent text-white' : 'bg-card text-foreground'
          }`}
        >
          {match[side]}
          {match.winner === side && <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">W</span>}
        </p>
      ))}
      <p className="mt-2 text-center text-xs text-muted-foreground">{match.score}</p>
    </div>
  );
}

export default function BracketsPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Draws</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Brackets</h1>
          <p className="mt-2 text-sm text-muted-foreground">Metro Open 2026 · single elimination · 8 seeds.</p>
        </div>
        <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]">
          <Shuffle size={16} /> Generate bracket
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Rounds" value="3" icon={Network} trendLabel="QF → Final" />
        <StatCard title="Matches decided" value="2 / 7" icon={Network} trendLabel="semifinals today" />
        <StatCard title="Seeds placed" value="8 / 8" icon={Network} trendLabel="draw complete" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Tournament draw</CardTitle>
          <CardDescription>Winners advance automatically to the next round.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <div className="grid min-w-[720px] gap-4 md:grid-cols-3">
              {rounds.map((round) => (
                <div key={round.name} className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.15em] text-brand-text-mute">{round.name}</p>
                  {round.matches.map((match, index) => (
                    <MatchCard key={`${round.name}-${index}`} match={match} />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
