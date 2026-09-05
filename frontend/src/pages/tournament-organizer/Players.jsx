import { Medal, Search, UserPlus, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const players = [
  { name: 'Alyssa Morgan', category: 'Open · Singles', rating: 1840, rank: 1, record: '18W – 2L', played: 20 },
  { name: 'Paolo Aquino', category: 'Open · Singles', rating: 1795, rank: 2, record: '15W – 4L', played: 19 },
  { name: 'Marco Reyes', category: 'Open · Singles', rating: 1762, rank: 3, record: '14W – 5L', played: 19 },
  { name: 'Jamie Santos', category: 'Intermediate · Singles', rating: 1620, rank: 4, record: '12W – 3L', played: 15 },
  { name: 'Ramon Diaz', category: 'Intermediate · Doubles', rating: 1588, rank: 5, record: '10W – 4L', played: 14 },
  { name: 'Grace Lim', category: 'U-18 · Singles', rating: 1490, rank: 6, record: '8W – 2L', played: 10 },
];

export default function PlayersPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">People</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Players</h1>
          <p className="mt-2 text-sm text-muted-foreground">Masterlist of athletes with rankings and seedings.</p>
        </div>
        <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]">
          <UserPlus size={16} /> Add player
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Registered players" value="86" icon={Users} trend="+14" trendLabel="this week" />
        <StatCard title="Ranked athletes" value="64" icon={Medal} trendLabel="across 3 categories" />
        <StatCard title="Top seed" value="A. Morgan" icon={Medal} trend="1840" trendLabel="rating points" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="font-display text-xl text-foreground">Player masterlist</CardTitle>
              <CardDescription>Ratings and records used for seeding.</CardDescription>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} />
              <input
                className="w-full rounded-full border border-border bg-muted/30 py-2 pl-9 pr-4 text-sm outline-none focus:border-brand-accent"
                placeholder="Search players"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="pb-3 font-medium">Player</th>
                  <th className="pb-3 font-medium">Rank</th>
                  <th className="pb-3 font-medium">Rating</th>
                  <th className="pb-3 font-medium">Record</th>
                  <th className="pb-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {players.map((player) => (
                  <tr key={player.name} className="border-b border-border/70 last:border-0">
                    <td className="py-4">
                      <p className="font-semibold text-foreground">{player.name}</p>
                      <p className="text-xs text-muted-foreground">{player.category} · {player.played} played</p>
                    </td>
                    <td className="py-4">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-brand-accent/10 text-xs font-bold text-brand-accent">
                        {player.rank}
                      </span>
                    </td>
                    <td className="py-4 font-display text-base font-bold text-foreground">{player.rating}</td>
                    <td className="py-4 text-muted-foreground">{player.record}</td>
                    <td className="py-4 text-right">
                      <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">View</Button>
                    </td>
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
