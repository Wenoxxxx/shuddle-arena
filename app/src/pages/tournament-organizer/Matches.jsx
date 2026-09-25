import { CalendarPlus, Radio, Swords } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import DataTable from '../../components/shared/DataTable';

const matches = [
  { time: '10:00', round: 'Semifinal 1', players: 'A. Morgan (1) vs J. Santos (4)', court: 'Court 03', score: '—', status: 'Scheduled' },
  { time: '11:30', round: 'Semifinal 2', players: 'M. Reyes (3) vs P. Aquino (2)', court: 'Court 03', score: '—', status: 'Scheduled' },
  { time: '09:00', round: 'Quarterfinal 1', players: 'A. Morgan vs D. Cruz', court: 'Court 03', score: '21–14, 21–17', status: 'Completed' },
  { time: '09:00', round: 'Quarterfinal 2', players: 'J. Santos vs G. Lim', court: 'Court 01', score: '19–21, 21–16, 21–12', status: 'Completed' },
  { time: '14:00', round: 'Final', players: 'TBD vs TBD', court: 'Court 01', score: '—', status: 'Scheduled' },
];

const statusTones = { Scheduled: 'neutral', Live: 'danger', Completed: 'success', Walkover: 'warning', Cancelled: 'neutral' };

export default function MatchesPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Fixtures"
        title="Matches"
        description="Schedule fixtures, assign courts, and record scores."
        actions={<Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><CalendarPlus size={16} /> Schedule match</Button>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Matches today" value="5" icon={Swords} trend="2 live" trendLabel="semifinals day" />
        <StatCard title="Now live" value="0" icon={Radio} trendLabel="first serve 10:00" />
        <StatCard title="Completed" value="2" icon={Swords} trendLabel="quarterfinals done" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Match schedule</CardTitle>
          <CardDescription>Metro Open 2026 · knockout stage.</CardDescription>
        </CardHeader>
        <CardContent>
          <DataTable headers={['Time', 'Match', 'Score', 'Status', { label: 'Actions', align: 'right' }]}>
            {matches.map((match) => (
              <tr key={`${match.time}-${match.round}`} className="border-b border-border/70 last:border-0">
                <td className="py-4">
                  <p className="font-display text-base font-bold text-foreground">{match.time}</p>
                  <p className="text-xs text-muted-foreground">{match.court}</p>
                </td>
                <td className="py-4">
                  <p className="font-semibold text-foreground">{match.players}</p>
                  <p className="text-xs text-muted-foreground">{match.round}</p>
                </td>
                <td className="py-4 text-muted-foreground">{match.score}</td>
                <td className="py-4"><StatusPill tone={statusTones[match.status]}>{match.status}</StatusPill></td>
                <td className="py-4 text-right">
                  <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Score</Button>
                  <span className="mx-2 text-border">|</span>
                  <Button variant="link" size="sm" className="h-auto p-0 text-muted-foreground">Reschedule</Button>
                </td>
              </tr>
            ))}
          </DataTable>
        </CardContent>
      </Card>
    </Page>
  );
}
