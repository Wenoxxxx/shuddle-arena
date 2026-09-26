import { Medal, TrendingUp, Trophy } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import DataTable from '../../components/shared/DataTable';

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
    <Page>
      <PageHeader
        eyebrow="Compete"
        title="Rankings"
        description="Open · Singles — where you stand this season."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard title="My rank" value="#4" icon={Medal} trend="+2" trendLabel="this month" />
        <StatCard title="Rating" value="1620" icon={TrendingUp} trend="+35" trendLabel="this week" />
        <StatCard title="Season record" value="12–3" icon={Trophy} trend="80%" trendLabel="win rate" />
      </div>

      <Card size="sm" className="bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="text-base font-semibold text-foreground">Leaderboard</CardTitle>
          <CardDescription>Top athletes in your category.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable headers={['Rank', 'Player', 'Rating', 'Record']} minWidth={560}>
            {standings.map((row) => (
              <tr key={row.name} className={`border-b border-border/70 last:border-0 ${row.me ? 'bg-brand-accent/5' : ''}`}>
                <td className="px-3 py-3">
                  <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${row.me ? 'bg-brand-accent text-white' : 'bg-brand-accent/10 text-brand-accent'}`}>
                    {row.rank}
                  </span>
                </td>
                <td className="px-3 py-3 font-semibold text-foreground">{row.name}</td>
                <td className="px-3 py-3 font-display text-sm font-bold text-foreground">{row.rating}</td>
                <td className="px-3 py-3 text-muted-foreground">{row.record}</td>
              </tr>
            ))}
          </DataTable>
        </CardContent>
      </Card>
    </Page>
  );
}
