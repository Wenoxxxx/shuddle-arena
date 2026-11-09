import { useState } from 'react';
import { ArrowUpRight, BadgeDollarSign, Download, FileText, Wallet } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import ReportNotice from '../../components/shared/ReportNotice';
import StatusPill from '../../components/shared/StatusPill';
import { saveReportToDrive } from '../../lib/report-drive';

const weeklyRevenue = [
  { day: 'Mon', value: 44 },
  { day: 'Tue', value: 58 },
  { day: 'Wed', value: 48 },
  { day: 'Thu', value: 74 },
  { day: 'Fri', value: 62 },
  { day: 'Sat', value: 86 },
  { day: 'Sun', value: 68 },
];

const paymentBreakdown = [
  { label: 'Paid bookings', detail: '142 transactions', amount: '₱68,400', tone: 'success', pill: 'Paid' },
  { label: 'Pending payments', detail: '18 transactions', amount: '₱8,100', tone: 'warning', pill: 'Pending' },
  { label: 'Refunded', detail: '6 transactions', amount: '₱2,700', tone: 'neutral', pill: 'Refunded' },
];

const reports = [
  { name: 'August revenue summary', type: 'Finance', date: 'Sep 01, 2026', status: 'Ready' },
  { name: 'Court utilization report', type: 'Operations', date: 'Aug 28, 2026', status: 'Ready' },
];

const reportColumns = [
  { label: 'Report', weight: 2 },
  { label: 'Type' },
  { label: 'Generated' },
  { label: 'Status' },
];

const earningsReport = {
  title: 'Earnings report',
  subtitle: 'Revenue, payouts, and analytics from your courts.',
  period: 'Period: Current week',
  summary: [
    { label: 'Monthly revenue', value: '₱96,200' },
    { label: 'Collected this week', value: '₱24,860' },
    { label: 'Outstanding balance', value: '₱8,100' },
  ],
  tables: [
    {
      title: 'Payment status',
      columns: [{ label: 'Status', weight: 2 }, { label: 'Detail' }, { label: 'Amount', align: 'right' }],
      rows: paymentBreakdown.map(row => [row.label, row.detail, row.amount]),
    },
    { title: 'Generated reports', columns: reportColumns, rows: reports.map(report => [report.name, report.type, report.date, report.status]) },
  ],
  filename: 'earnings-report',
};


export default function EarningsPage() {
  const [notice, setNotice] = useState(null);
  const generateReport = async () => setNotice(await saveReportToDrive({ ...earningsReport, type: 'revenue' }));
  const downloadSingleReport = async report => setNotice(await saveReportToDrive({
    title: report.name,
    subtitle: `${report.type} report`,
    period: `Report date: ${report.date}`,
    summary: [{ label: 'Report type', value: report.type }, { label: 'Generated', value: report.date }, { label: 'Status', value: report.status }],
    tables: [{ title: 'Report details', columns: reportColumns.slice(0, 3), rows: [[report.name, report.type, report.date]] }],
    filename: report.name,
    type: 'revenue',
  }));

  return (
    <Page>
      <PageHeader
        eyebrow="Finance"
        title="Earnings"
        description="Revenue, payouts, and analytics from your courts."
        actions={<><Button variant="outline" className="w-fit" onClick={generateReport}><Download size={16} /> Export PDF</Button><Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]" onClick={generateReport}><FileText size={16} /> Generate report</Button></>}
      />
      <ReportNotice notice={notice} />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Monthly revenue" value="₱96,200" icon={BadgeDollarSign} trend="+12%" trendLabel="vs last month" />
        <StatCard title="Collected this week" value="₱24,860" icon={Wallet} trend="+8%" trendLabel="vs last week" />
        <StatCard title="Outstanding balance" value="₱8,100" icon={FileText} trendLabel="18 unpaid bookings" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-xl text-foreground">Revenue this week</CardTitle>
            <CardDescription>Daily collections over the last seven days.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-end justify-between gap-2 border-b border-border pb-4 pt-6">
              {weeklyRevenue.map((bar) => (
                <div key={bar.day} className="flex h-40 flex-1 flex-col items-center gap-2">
                  <div className="flex h-full w-full items-end rounded-t-sm bg-brand-accent/5">
                    <div className="w-full rounded-t-sm bg-brand-accent" style={{ height: `${bar.value}%` }} />
                  </div>
                  <span className="text-[10px] font-medium text-muted-foreground">{bar.day}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center gap-2 text-sm text-brand-accent">
              <ArrowUpRight size={16} /><span>12.4% increase this week</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-xl text-foreground">Payment status</CardTitle>
            <CardDescription>Where your booking revenue stands.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {paymentBreakdown.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-muted/20 p-4">
                <div>
                  <p className="text-sm font-semibold text-foreground">{row.label}</p>
                  <p className="text-xs text-muted-foreground">{row.detail}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-foreground">{row.amount}</p>
                  <StatusPill tone={row.tone} className="mt-1 inline-block">{row.pill}</StatusPill>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">Generated reports</CardTitle>
          <CardDescription>Summaries ready to share or download.</CardDescription>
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
              <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent" onClick={() => downloadSingleReport(report)}><Download size={14} /> Download</Button>
            </div>
          ))}
        </CardContent>
      </Card>
    </Page>
  );
}
