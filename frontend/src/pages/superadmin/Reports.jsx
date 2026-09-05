import { ArrowUpRight, BarChart3, Download, FileText } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';

const reports = [
  { name: 'Monthly platform performance', type: 'Operations', date: 'Sep 01, 2026', status: 'Ready' },
  { name: 'Court owner earnings', type: 'Finance', date: 'Sep 01, 2026', status: 'Ready' },
  { name: 'User growth and retention', type: 'Growth', date: 'Aug 31, 2026', status: 'Ready' },
];

export default function ReportsPage() {
  return (
    <Page>
      <PageHeader
        eyebrow="Insights"
        title="Reports"
        description="Understand platform health and business performance."
        actions={<Button variant="outline" className="w-fit"><Download size={16} /> Export report</Button>}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Reports generated" value="128" icon={FileText} trend="+16%" trendLabel="this month" />
        <StatCard title="Platform revenue" value="$124.5K" icon={BarChart3} trend="+18%" trendLabel="vs last month" />
        <StatCard title="Growth rate" value="24.8%" icon={ArrowUpRight} trend="+3.2%" trendLabel="this quarter" />
      </div>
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
              <StatusPill tone="success">{report.status}</StatusPill>
              <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">Open</Button>
            </div>
          ))}
        </CardContent>
      </Card>
    </Page>
  );
}
