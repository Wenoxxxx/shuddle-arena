import { CalendarPlus, Radio, Swords } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const matches = [
  { time: '10:00', round: 'Semifinal 1', players: 'A. Morgan (1) vs J. Santos (4)', court: 'Court 03', score: '—', status: 'Scheduled' },
  { time: '11:30', round: 'Semifinal 2', players: 'M. Reyes (3) vs P. Aquino (2)', court: 'Court 03', score: '—', status: 'Scheduled' },
  { time: '09:00', round: 'Quarterfinal 1', players: 'A. Morgan vs D. Cruz', court: 'Court 03', score: '21–14, 21–17', status: 'Completed' },
  { time: '09:00', round: 'Quarterfinal 2', players: 'J. Santos vs G. Lim', court: 'Court 01', score: '19–21, 21–16, 21–12', status: 'Completed' },
  { time: '14:00', round: 'Final', players: 'TBD vs TBD', court: 'Court 01', score: '—', status: 'Scheduled' },
];

const statusStyles = {
  Scheduled: 'bg-muted text-muted-foreground',
  Live: 'bg-red-100 text-red-700',
  Completed: 'bg-green-100 text-green-700',
  Walkover: 'bg-amber-100 text-amber-700',
  Cancelled: 'bg-gray-200 text-gray-600',
};

export default function MatchesPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Fixtures</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Matches</h1>
          <p className="mt-2 text-sm text-muted-foreground">Schedule fixtures, assign courts, and record scores.</p>
        </div>
        <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]">
          <CalendarPlus size={16} /> Schedule match
        </Button>
      </div>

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
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="pb-3 font-medium">Time</th>
                  <th className="pb-3 font-medium">Match</th>
                  <th className="pb-3 font-medium">Score</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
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
                    <td className="py-4">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyles[match.status]}`}>
                        {match.status}
                      </span>
                    </td>
                    <td className="py-4 text-right">
                      <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Score</Button>
                      <span className="mx-2 text-border">|</span>
                      <Button variant="link" size="sm" className="h-auto p-0 text-muted-foreground">Reschedule</Button>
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
