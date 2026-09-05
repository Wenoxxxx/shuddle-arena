import { Medal, TrendingUp, Trophy } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const standings = [
  { rank: 1, name: 'Alyssa Morgan', rating: 1840, record: '18W – 2L', me: false },
  { rank: 2, name: 'Paolo Aquino', rating: 1795, record: '15W – 4L', me: false },
  { rank: 3, name: 'Marco Reyes', rating: 1762, record: '14W – 5L', me: false },
  { rank: 4, name: 'Alex Rivera (you)', rating: 1620, record: '12W – 3L', me: true },
  { rank: 5, name: 'Ramon Diaz', rating: 1588, record: '10W – 4L', me: false },
  { rank: 6, name: 'Grace Lim', rating: 1490, record: '8W – 2L', me: false },
];

export default function RankingsPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Compete</p>
        <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Rankings</h1>
        <p className="mt-2 text-sm text-muted-foreground">Open · Singles — where you stand this season.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="My rank" value="#4" icon={Medal} trend="+2" trendLabel="this month" />
        <StatCard title="Rating" value="1620" icon={TrendingUp} trend="+35" trendLabel="this week" />
        <StatCard title="Season record" value="12–3" icon={Trophy} trend="80%" trendLabel="win rate" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Leaderboard</CardTitle>
          <CardDescription>Top athletes in your category.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="pb-3 font-medium">Rank</th>
                  <th className="pb-3 font-medium">Player</th>
                  <th className="pb-3 font-medium">Rating</th>
                  <th className="pb-3 font-medium">Record</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((row) => (
                  <tr key={row.name} className={`border-b border-border/70 last:border-0 ${row.me ? 'bg-brand-accent/5' : ''}`}>
                    <td className="py-4">
                      <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${row.me ? 'bg-brand-accent text-white' : 'bg-brand-accent/10 text-brand-accent'}`}>
                        {row.rank}
                      </span>
                    </td>
                    <td className="py-4 font-semibold text-foreground">{row.name}</td>
                    <td className="py-4 font-display text-base font-bold text-foreground">{row.rating}</td>
                    <td className="py-4 text-muted-foreground">{row.record}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
