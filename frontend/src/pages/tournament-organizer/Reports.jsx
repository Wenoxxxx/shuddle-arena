import { Download, FileText, History } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const reports = [
  { name: 'Metro Open registration summary', type: 'Entries', date: 'Sep 05, 2026', status: 'Ready' },
  { name: 'Semifinals day sheet', type: 'Fixtures', date: 'Sep 05, 2026', status: 'Ready' },
  { name: 'August revenue reconciliation', type: 'Finance', date: 'Sep 01, 2026', status: 'Ready' },
];

const history = [
  { name: 'Summer Team Clash', detail: 'Team · 8 squads · Aug 10 – 12', result: 'Champions: Smash Collective' },
  { name: 'Spring Doubles Open', detail: 'Doubles · 16 pairs · May 22 – 24', result: 'Champions: R. Diaz / L. Cruz' },
  { name: 'New Year Singles Cup', detail: 'Singles · 32 entries · Jan 09 – 11', result: 'Champion: A. Morgan' },
];

export default function ReportsPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Insights</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Reports</h1>
          <p className="mt-2 text-sm text-muted-foreground">Tournament history and generated summaries.</p>
        </div>
        <div className="flex w-fit gap-2">
          <Button variant="outline" className="w-fit"><Download size={16} /> Export</Button>
          <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><FileText size={16} /> Generate report</Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Reports generated" value="24" icon={FileText} trend="+6" trendLabel="this season" />
        <StatCard title="Past tournaments" value="9" icon={History} trendLabel="full archive" />
        <StatCard title="Total athletes served" value="412" icon={FileText} trend="+48" trendLabel="this year" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Recent reports</CardTitle>
          <CardDescription>Generated summaries available for review.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {reports.map((report) => (
            <div key={report.name} className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-accent/10 text-brand-accent">
                <FileText size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground">{report.name}</p>
                <p className="text-xs text-muted-foreground">{report.type} · Generated {report.date}</p>
              </div>
              <span className="w-fit rounded-full bg-green-100 px-2.5 py-1 text-[10px] font-semibold text-green-700">{report.status}</span>
              <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent">Open</Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Tournament history</CardTitle>
          <CardDescription>Every event you have run on Shuddle Arena.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {history.map((event) => (
            <div key={event.name} className="flex flex-col gap-1 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-foreground">{event.name}</p>
                <p className="text-xs text-muted-foreground">{event.detail}</p>
              </div>
              <p className="text-sm font-semibold text-brand-accent">{event.result}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
