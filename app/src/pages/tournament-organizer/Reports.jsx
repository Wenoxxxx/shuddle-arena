import { useState } from 'react';
import { Download, FileText, History } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import ReportNotice from '../../components/shared/ReportNotice';
import StatusPill from '../../components/shared/StatusPill';
import { saveReportToDrive } from '../../lib/report-drive';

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

const reportColumns = [
  { label: 'Report', weight: 2 },
  { label: 'Type' },
  { label: 'Generated' },
  { label: 'Status' },
];

const historyColumns = [
  { label: 'Tournament', weight: 2 },
  { label: 'Format', weight: 2 },
  { label: 'Result', weight: 2 },
];

const pageReport = {
  title: 'Tournament operations report',
  subtitle: 'Tournament history and generated summaries.',
  summary: [
    { label: 'Reports generated', value: '24' },
    { label: 'Past tournaments', value: '9' },
    { label: 'Total athletes served', value: '412' },
  ],
  tables: [
    { title: 'Recent reports', columns: reportColumns, rows: reports.map(report => [report.name, report.type, report.date, report.status]) },
    { title: 'Tournament history', columns: historyColumns, rows: history.map(event => [event.name, event.detail, event.result]) },
  ],
  filename: 'tournament-operations-report',
};

export default function ReportsPage() {
  const [notice, setNotice] = useState(null);
  const generatePage = async () => setNotice(await saveReportToDrive({ ...pageReport, type: 'tournament' }));
  const downloadReport = async report => setNotice(await saveReportToDrive({
    title: report.name,
    subtitle: `${report.type} report`,
    period: `Report date: ${report.date}`,
    summary: [{ label: 'Report type', value: report.type }, { label: 'Generated', value: report.date }, { label: 'Status', value: report.status }],
    tables: [{ title: 'Report details', columns: reportColumns.slice(0, 3), rows: [[report.name, report.type, report.date]] }],
    filename: report.name,
    type: 'tournament',
  }));

  return (
    <Page>
      <PageHeader
        eyebrow="Insights"
        title="Reports"
        description="Tournament history and generated summaries."
        actions={<><Button variant="outline" className="w-fit" onClick={generatePage}><Download size={16} /> Export PDF</Button><Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]" onClick={generatePage}><FileText size={16} /> Generate report</Button></>}
      />
      <ReportNotice notice={notice} />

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
              <StatusPill tone="success">{report.status}</StatusPill>
              <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent" onClick={() => downloadReport(report)}><Download size={14} /> Download</Button>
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
    </Page>
  );
}
