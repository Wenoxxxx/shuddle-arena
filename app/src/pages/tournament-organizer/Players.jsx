import { Medal, UserPlus, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import SearchInput from '../../components/shared/SearchInput';
import StatusPill from '../../components/shared/StatusPill';
import DataTable from '../../components/shared/DataTable';

const players = [
  { name: 'Alyssa Morgan', category: 'Open · Singles', rating: 1840, rank: 1, record: '18W – 2L', played: 20, entry: 'Confirmed' },
  { name: 'Paolo Aquino', category: 'Open · Singles', rating: 1795, rank: 2, record: '15W – 4L', played: 19, entry: 'Confirmed' },
  { name: 'Marco Reyes', category: 'Open · Singles', rating: 1762, rank: 3, record: '14W – 5L', played: 19, entry: 'Pending' },
  { name: 'Jamie Santos', category: 'Intermediate · Singles', rating: 1620, rank: 4, record: '12W – 3L', played: 15, entry: 'Confirmed' },
  { name: 'Ramon Diaz', category: 'Intermediate · Doubles', rating: 1588, rank: 5, record: '10W – 4L', played: 14, entry: 'Confirmed' },
  { name: 'Grace Lim', category: 'U-18 · Singles', rating: 1490, rank: 6, record: '8W – 2L', played: 10, entry: 'Waitlisted' },
];

const entryTones = { Confirmed: 'success', Pending: 'warning', Waitlisted: 'info', Withdrawn: 'neutral' };

export default function PlayersPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="People"
        title="Players"
        description="Masterlist of athletes with rankings and seedings."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><UserPlus size={16} /> Add player</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Registered players" value="86" icon={Users} trend="+14" trendLabel="this week" />
        <StatCard title="Ranked athletes" value="64" icon={Medal} trendLabel="across 3 categories" />
        <StatCard title="Top seed" value="A. Morgan" icon={Medal} trend="1840" trendLabel="rating points" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <CardTitle className="font-display text-xl text-foreground">Player masterlist</CardTitle>
              <CardDescription>Ratings and records used for seeding.</CardDescription>
            </div>
            <SearchInput placeholder="Search players" />
          </div>
        </CardHeader>
        <CardContent>
          <DataTable headers={['Player', 'Rank', 'Rating', 'Record', 'Entry', { label: 'Actions', align: 'right' }]}>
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
                <td className="py-4"><StatusPill tone={entryTones[player.entry]}>{player.entry}</StatusPill></td>
                <td className="py-4 text-right">
                  <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">View</Button>
                </td>
              </tr>
            ))}
          </DataTable>
        </CardContent>
      </Card>
    </Page>
  );
}
