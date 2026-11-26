import { useState } from 'react';
import { CircleAlert, Download, FileText, TriangleAlert } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import { FormSelect } from '../../components/ui/FormSelect';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import ReportNotice from '../../components/shared/ReportNotice';
import StatusPill from '../../components/shared/StatusPill';
import { useApiQuery } from '../../hooks/use-api-query';
import { apiRequest } from '../../lib/api';
import { useReportDownload } from '../../lib/use-report-download';

const priorityTones = { low: 'neutral', medium: 'warning', high: 'warning', critical: 'danger' };
const issueTones = { open: 'warning', in_progress: 'info', resolved: 'success', closed: 'neutral' };
const priorities = ['low', 'medium', 'high', 'critical'];
const categories = [
  { value: 'facility', label: 'Court or facility (goes to staff)' },
  { value: 'system', label: 'System or app (goes to superadmins)' },
];

export default function ReportsPage() {
  return <ReportsBoard />;
}

function ReportsBoard() {
  const { requestDownload, saveToDrive, notice, dialog } = useReportDownload();
  const [form, setForm] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');
  const [category, setCategory] = useState('facility');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const issues = useApiQuery('/issues?limit=100');
  const loading = issues.loading;

  const open = issues.data.filter(issue => issue.status === 'open').length;
  const inProgress = issues.data.filter(issue => issue.status === 'in_progress').length;
  const resolved = issues.data.filter(issue => ['resolved', 'closed'].includes(issue.status)).length;

  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/issues', { method: 'POST', body: { title: title.trim(), description: description.trim(), priority, category } });
      setForm(null); setTitle(''); setDescription(''); setPriority('medium'); setCategory('facility'); setError('');
      issues.reload();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };

  const pageReport = {
    type: 'facility',
    title: 'Staff operations report',
    subtitle: 'Shift summary and on-site issues at the arena.',
    summary: [
      { label: 'Open issues', value: String(open) },
      { label: 'In progress', value: String(inProgress) },
      { label: 'Resolved', value: String(resolved) },
    ],
    tables: [{
      title: 'On-site issues',
      columns: [{ label: 'Issue' }, { label: 'Priority' }, { label: 'Status' }, { label: 'Reported' }],
      rows: issues.data.map(issue => [issue.title, issue.priority, issue.status, new Date(issue.createdAt).toLocaleDateString()]),
    }],
    filename: 'staff-operations-report',
  };

  return (
    <Page>
      <PageHeader
        title="Reports"
        description="Shift summaries, on-site issues, and generated reports."
        actions={<><Button variant="outline" className="w-fit hover:border-brand-accent/60 hover:text-brand-accent" onClick={() => setForm({})}><TriangleAlert size={16} /> Report issue</Button><Button variant="outline" className="w-fit hover:border-brand-accent/60 hover:text-brand-accent" onClick={() => requestDownload(pageReport)}><Download size={16} /> Download PDF</Button><Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]" onClick={() => saveToDrive(pageReport)}><FileText size={16} /> Generate report</Button></>}
      />
      <ReportNotice notice={notice} />
      {dialog}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {issues.error && <p role="alert" className="text-sm text-destructive">{issues.error}</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        {loading ? [["Open issues", CircleAlert], ["In progress", TriangleAlert], ["Resolved", FileText]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
        <StatCard title="Open issues" value={open} icon={CircleAlert} accent="amber" trendLabel={open ? 'needs attention' : 'all clear'} />
        <StatCard title="In progress" value={inProgress} icon={TriangleAlert} accent="blue" trendLabel="being handled" />
        <StatCard title="Resolved" value={resolved} icon={FileText} accent="green" trendLabel="closed out" />
        </>}
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader className="flex-col items-stretch gap-3 pb-4">
          <div><CardTitle>On-site issues</CardTitle><p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium tabular-nums text-muted-foreground"><span className="size-1.5 rounded-full bg-muted-foreground/50" aria-hidden="true" />{issues.data.length} reported</p></div>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? <div role="status" aria-label="Loading issues" className="space-y-3">{Array.from({ length: 3 }, (_, index) => <div key={index} className="flex items-center gap-3 rounded-2xl border border-border p-4"><Skeleton className="size-10 shrink-0 rounded-xl" /><div className="flex-1 space-y-1.5"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><Skeleton className="h-6 w-20 rounded-full" /></div>)}</div> : issues.data.length ? issues.data.map(issue => (
            <div key={issue._id} className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 transition-colors hover:border-brand-accent/40 sm:flex-row sm:items-center">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-accent/10 text-brand-accent">
                <CircleAlert size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-foreground">{issue.title}</p>
                <p className="text-xs text-muted-foreground">{new Date(issue.createdAt).toLocaleDateString()}{issue.description ? ` · ${issue.description}` : ''}</p>
              </div>
              <StatusPill tone={priorityTones[issue.priority] ?? 'neutral'}>{issue.priority}</StatusPill>
              <StatusPill tone={issueTones[issue.status] ?? 'neutral'}>{String(issue.status).replaceAll('_', ' ')}</StatusPill>
            </div>
          )) : <p className="py-6 text-center text-sm text-muted-foreground">No issues reported. Use Report issue when something breaks.</p>}
        </CardContent>
      </Card>

      {form && <div className="popup-scrim" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setForm(null); }}>
        <div role="alertdialog" aria-modal="true" aria-labelledby="report-issue-title" onKeyDown={event => { if (event.key === 'Escape' && !busy) setForm(null); }} className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
          <h2 id="report-issue-title" className="font-display text-xl font-bold text-foreground">Report an issue</h2>
          <p className="mt-1 text-sm text-muted-foreground">Court and facility problems go to staff; system problems go to superadmins.</p>
          <form onSubmit={submit} className="mt-4 grid gap-4">
            <label className="grid gap-2 text-sm font-medium">Title<input required maxLength={255} value={title} onChange={event => setTitle(event.target.value)} placeholder="Net sagging on Court 04" className="rounded-lg border border-border bg-background p-2.5 outline-none transition-shadow focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20" /></label>
            <label className="grid gap-2 text-sm font-medium">Details<textarea required minLength={5} maxLength={2000} rows={4} value={description} onChange={event => setDescription(event.target.value)} placeholder="What is broken and where exactly?" className="resize-none rounded-lg border border-border bg-background p-2.5 outline-none transition-shadow focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20" /></label>
            <div className="grid gap-2 text-sm font-medium"><span>Problem type</span><FormSelect label="Problem type" value={category} onValueChange={setCategory} options={categories} /></div>
            <div className="grid gap-2 text-sm font-medium"><span>Priority</span><FormSelect label="Issue priority" value={priority} onValueChange={setPriority} options={priorities.map(value => ({ value, label: value }))} /></div>
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setForm(null)}>Cancel</Button><Button type="submit" disabled={busy || !title.trim() || description.trim().length < 5} className=" bg-brand-accent text-white hover:bg-[#094d12]">{busy ? 'Reporting…' : 'Submit report'}</Button></div>
          </form>
        </div>
      </div>}
    </Page>
  );
}
