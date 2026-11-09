import { useState } from 'react';
import { CircleAlert, Download, FileText, TriangleAlert } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import ReportNotice from '../../components/shared/ReportNotice';
import StatusPill from '../../components/shared/StatusPill';
import { saveReportToDrive } from '../../lib/report-drive';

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

const priorityTones = { Low: 'neutral', Medium: 'warning', High: 'warning', Critical: 'danger' };
const issueTones = { Open: 'warning', 'In progress': 'info', Resolved: 'success', Closed: 'neutral' };

const summary = [
  { label: 'Reports ready', value: '12' },
  { label: 'Open issues', value: '2' },
  { label: 'Resolved today', value: '4' },
];

const issueColumns = [
  { label: 'Issue', weight: 2 },
  { label: 'Location' },
  { label: 'Priority' },
  { label: 'Status' },
  { label: 'Reported' },
];

const reportColumns = [
  { label: 'Report', weight: 2 },
  { label: 'Type' },
  { label: 'Generated' },
  { label: 'Status' },
];

const pageReport = {
  title: 'Staff operations report',
  subtitle: 'Shift summaries, on-site issues, and generated reports.',
  summary,
  tables: [
    { title: 'On-site issues', columns: issueColumns, rows: issues.map(issue => [issue.title, issue.court, issue.priority, issue.status, issue.reported]) },
    { title: 'Recent reports', columns: reportColumns, rows: reports.map(report => [report.name, report.type, report.date, report.status]) },
  ],
  filename: 'staff-operations-report',
};

export default function ReportsPage() {
  const [notice, setNotice] = useState(null);
  const generatePage = async () => setNotice(await saveReportToDrive({ ...pageReport, type: 'facility' }));
  const downloadReport = async report => setNotice(await saveReportToDrive({
    title: report.name,
    subtitle: `${report.type} report`,
    period: `Report date: ${report.date}`,
    summary: [{ label: 'Report type', value: report.type }, { label: 'Generated', value: report.date }, { label: 'Status', value: report.status }],
    tables: [{ title: 'Report details', columns: reportColumns.slice(0, 3), rows: [[report.name, report.type, report.date]] }],
    filename: report.name,
    type: 'facility',
  }));

  return (
    <Page>
      <PageHeader
        eyebrow="Insights"
        title="Reports"
        description="Shift summaries, on-site issues, and generated reports."
        actions={<><Button variant="outline" className="w-fit"><TriangleAlert size={16} /> Report issue</Button><Button variant="outline" className="w-fit" onClick={generatePage}><Download size={16} /> Download PDF</Button><Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]" onClick={generatePage}><FileText size={16} /> Generate report</Button></>}
      />
      <ReportNotice notice={notice} />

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
              <StatusPill tone={priorityTones[issue.priority]}>{issue.priority}</StatusPill>
              <StatusPill tone={issueTones[issue.status]}>{issue.status}</StatusPill>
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
              <StatusPill tone="success">{report.status}</StatusPill>
              <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent" onClick={() => downloadReport(report)}><Download size={14} /> Download</Button>
            </div>
          ))}
        </CardContent>
      </Card>
    </Page>
  );
}
