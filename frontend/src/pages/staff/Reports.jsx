import { CircleAlert, FileText, TriangleAlert } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';

const reports = [
  { name: 'Daily operations summary', type: 'Shift', date: 'Sep 05, 2026', status: 'Ready' },
  { name: 'Morning check-in log', type: 'Attendance', date: 'Sep 05, 2026', status: 'Ready' },
  { name: 'Weekly court usage', type: 'Operations', date: 'Sep 01, 2026', status: 'Ready' },
];

const issues = [
  { title: 'Net sagging on Court 04', court: 'Court 04', priority: 'High', status: 'In progress', reported: 'Ramon · Sep 04' },
  { title: 'Locker room light flickering', court: 'Facility', priority: 'Medium', status: 'Open', reported: 'Liza · Sep 05' },
  { title: 'Floor scuff near baseline', court: 'Court 02', priority: 'Low', status: 'Resolved', reported: 'Paolo · Sep 03' },
];

const priorityStyles = {
  Low: 'bg-gray-200 text-gray-600',
  Medium: 'bg-amber-100 text-amber-700',
  High: 'bg-orange-100 text-orange-700',
  Critical: 'bg-red-100 text-red-700',
};

const issueStatusStyles = {
  Open: 'bg-amber-100 text-amber-700',
  'In progress': 'bg-blue-100 text-blue-700',
  Resolved: 'bg-green-100 text-green-700',
  Closed: 'bg-gray-200 text-gray-600',
};

export default function ReportsPage() {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Insights</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-brand-text">Reports</h1>
          <p className="mt-2 text-sm text-muted-foreground">Shift summaries, on-site issues, and generated reports.</p>
        </div>
        <div className="flex w-fit gap-2">
          <Button variant="outline" className="w-fit"><TriangleAlert size={16} /> Report issue</Button>
          <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]"><FileText size={16} /> Generate report</Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Reports ready" value="12" icon={FileText} trend="+3" trendLabel="this week" />
        <StatCard title="Open issues" value="2" icon={CircleAlert} trendLabel="needs attention" />
        <StatCard title="Resolved today" value="4" icon={FileText} trend="+2" trendLabel="vs yesterday" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">On-site issues</CardTitle>
          <CardDescription>Report facility problems and track them to resolution.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {issues.map((issue) => (
            <div key={issue.title} className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-accent/10 text-brand-accent">
                <CircleAlert size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground">{issue.title}</p>
                <p className="text-xs text-muted-foreground">{issue.court} · {issue.reported}</p>
              </div>
              <span className={`w-fit rounded-full px-2.5 py-1 text-[10px] font-semibold ${priorityStyles[issue.priority]}`}>
                {issue.priority}
              </span>
              <span className={`w-fit rounded-full px-2.5 py-1 text-[10px] font-semibold ${issueStatusStyles[issue.status]}`}>
                {issue.status}
              </span>
              <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent">Update</Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Recent reports</CardTitle>
          <CardDescription>Generated reports available for review.</CardDescription>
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
    </div>
  );
}
