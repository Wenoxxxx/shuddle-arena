import { Radio, Swords, Trophy } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const liveMatches = [
  { event: 'Metro Open · Semifinal 2', players: 'M. Reyes vs P. Aquino', score: '21–19, 14–16 · live', court: 'Court 03' },
];

const recentResults = [
  { event: 'Metro Open · Quarterfinal', players: 'You vs D. Cruz', score: '21–14, 21–17 · Won', court: 'Court 03', outcome: 'won' },
  { event: 'Club ladder', players: 'You vs R. Diaz', score: '18–21, 21–19, 21–15 · Won', court: 'Court 01', outcome: 'won' },
  { event: 'Club ladder', players: 'You vs L. Cruz', score: '19–21, 20–22 · Lost', court: 'Court 02', outcome: 'lost' },
];

export default function LiveScoresPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Compete</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Live Scores</h1>
          <p className="mt-2 text-sm text-muted-foreground">Follow live play and your recent results.</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Live now" value="1" icon={Radio} trendLabel="Metro Open SF2" />
        <StatCard title="My matches today" value="1" icon={Swords} trendLabel="semifinal 10:00" />
        <StatCard title="Win rate" value="78%" icon={Trophy} trend="+4%" trendLabel="last 20 matches" />
      </div>

      <Card className="border border-red-200 bg-red-50/60 shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 font-display text-xl text-foreground">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute h-full w-full animate-ping rounded-full bg-red-500 opacity-60" />
              <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
            </span>
            Happening now
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {liveMatches.map((match) => (
            <div key={match.players} className="rounded-2xl bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-red-600">{match.event} · {match.court}</p>
              <p className="mt-1 font-display text-xl font-bold text-foreground">{match.players}</p>
              <p className="mt-1 text-sm font-semibold text-brand-accent">{match.score}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle className="font-display text-xl text-foreground">My recent matches</CardTitle>
              <CardDescription>Scores from your latest games.</CardDescription>
            </div>
            <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Full history</Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {recentResults.map((match) => (
            <div key={`${match.event}-${match.score}`} className="flex flex-col gap-2 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{match.players}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{match.event} · {match.court}</p>
              </div>
              <p className="text-sm font-semibold text-foreground">{match.score}</p>
              <span className={`w-fit rounded-full px-2.5 py-1 text-[10px] font-semibold ${match.outcome === 'won' ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-600'}`}>
                {match.outcome === 'won' ? 'Won' : 'Lost'}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
