import { playerName } from '../../../../shared/player-name.mjs';
import { useEffect, useState } from 'react';
import { MailQuestion, ShieldCheck, UserX, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { FormSelect } from '../../components/ui/FormSelect';
import { Badge } from '../../components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Label } from '../../components/ui/label';
import { TableCell, TableRow } from '../../components/ui/table';
import SearchInput from '../../components/shared/SearchInput';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import StatusPill from '../../components/shared/StatusPill';
import DataTable from '../../components/shared/DataTable';
import { staffApi } from '../../lib/api';
import { useEditLock } from '../../hooks/use-edit-lock';
import EditLockNotice from '../../components/shared/EditLockNotice';

const PAGE_SIZE = 10;
const statusOptions = [{ value: 'active', label: 'Active' }, { value: 'invited', label: 'Invited' }, { value: 'inactive', label: 'Inactive' }];
const statusTone = { active: 'success', invited: 'warning', inactive: 'neutral' };
const nameOf = member => playerName(member.user?.profile);
const emailOf = member => member.user?.email ?? '';

export default function StaffPage() {
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const lock = useEditLock('staff', selected?._id);
  const [status, setStatus] = useState('active');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [message, setMessage] = useState('');

  const visibleStaff = staff.filter(member => {
    const matchesStatus = filter === 'all' || member.status === filter;
    return matchesStatus && `${nameOf(member)} ${emailOf(member)}`.toLowerCase().includes(query.trim().toLowerCase());
  });
  const pageTotal = Math.max(1, Math.ceil(visibleStaff.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageTotal);
  const pageStaff = visibleStaff.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const count = value => staff.filter(member => member.status === value).length;

  useEffect(() => {
    let active = true;
    staffApi.list().then(result => { if (active) { setStaff(result.data); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const edit = member => { setSelected(member); setStatus(member.status); setMessage(''); setError(''); };
  const save = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      await staffApi.update(selected._id, { status });
      setStaff((await staffApi.list()).data);
      setSelected(null);
      setError('');
      setMessage('Staff status saved and recorded in audit history.');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };

  return <Page>
    <PageHeader title="Staff" description="Review your arena team and manage each member's account status." />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {loading ? [['Total staff', Users], ['Active', ShieldCheck], ['Invited', MailQuestion], ['Inactive', UserX]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
      <StatCard title="Total staff" value={staff.length.toLocaleString()} icon={Users} accent="green" />
      <StatCard title="Active" value={count('active').toLocaleString()} icon={ShieldCheck} accent="teal" />
      <StatCard title="Invited" value={count('invited').toLocaleString()} icon={MailQuestion} accent="amber" />
      <StatCard title="Inactive" value={count('inactive').toLocaleString()} icon={UserX} accent="red" />
      </>}
    </div>
    {error && !selected && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {message && <p role="status" className="rounded-xl border border-brand-accent/20 bg-brand-accent/5 p-3 text-sm">{message}</p>}
    <Card>
      <CardHeader>
        <CardTitle>Staff directory</CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">Manage account status for everyone on your team. <Badge variant="secondary" className="tabular-nums">{staff.length.toLocaleString()} members</Badge></CardDescription>
        <CardAction><Pager page={currentPage - 1} pageCount={pageTotal} label={`Page ${currentPage} of ${pageTotal}`} name="staff page" onPrev={() => setPage(currentPage - 1)} onNext={() => setPage(currentPage + 1)} /></CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput label="Search staff" placeholder="Search name or email" type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} className="flex-1 basis-48 sm:max-w-xs" />
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <div className="w-36"><FormSelect label="Filter staff by status" value={filter} onValueChange={value => { setFilter(value); setPage(1); }} options={[{ value: 'all', label: 'All statuses' }, ...statusOptions]} /></div>
          </div>
        </div>
        <DataTable headers={['Member', 'Status', 'Joined', { label: 'Action', align: 'right' }]} minWidth={560}>
          {loading ? Array.from({ length: 5 }, (_, index) => <TableRow key={index} aria-hidden="true" className="hover:bg-transparent">
            <TableCell className="px-3"><div className="flex items-center gap-3"><Skeleton className="size-9 rounded-full" /><div className="space-y-1.5"><Skeleton className="h-4 w-32" /><Skeleton className="h-3 w-44" /></div></div></TableCell>
            <TableCell className="px-3"><Skeleton className="h-6 w-16 rounded-full" /></TableCell><TableCell className="px-3"><Skeleton className="h-3 w-20" /></TableCell><TableCell className="px-3"><Skeleton className="ml-auto h-8 w-20 rounded-full" /></TableCell>
          </TableRow>) : pageStaff.map(member => {
            const fullName = nameOf(member);
            const email = emailOf(member);
            return <TableRow key={member._id} className="hover:bg-brand-accent/5">
              <TableCell className="px-3"><div className="flex items-center gap-3">
                <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-accent/10 text-xs font-semibold uppercase text-brand-accent">{(fullName || email || '?').slice(0, 2)}</span>
                <div className="min-w-0"><p className="text-sm font-semibold text-card-foreground">{fullName || (member.user ? 'Unnamed account' : 'Pending invite')}</p><p className="break-all text-xs text-muted-foreground">{email || '—'}</p></div>
              </div></TableCell>
              <TableCell className="px-3"><StatusPill tone={statusTone[member.status] ?? 'neutral'}>{member.status}</StatusPill></TableCell>
              <TableCell className="px-3 text-sm tabular-nums text-muted-foreground">{new Date(member.createdAt).toLocaleDateString()}</TableCell>
              <TableCell className="px-3 text-right"><Button variant="outline" size="sm" className="hover:border-brand-accent/60 hover:text-brand-accent" disabled={member.status === 'invited'} title={member.status === 'invited' ? 'Waiting for the invitee to answer' : undefined} onClick={() => edit(member)}>Manage<span className="sr-only"> {email || fullName}</span></Button></TableCell>
            </TableRow>;
          })}
        </DataTable>
        {!loading && pageStaff.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{staff.length === 0 ? 'No staff assigned to your arena yet.' : 'No staff match these filters.'}</p>}
      </CardContent>
    </Card>
    <Dialog open={Boolean(selected)} onOpenChange={open => { if (!open && !busy) setSelected(null); }}>
      <DialogContent className="max-w-xl">
        {selected && <form onSubmit={save}>
          <DialogHeader>
            <DialogTitle className="break-all">Manage {emailOf(selected) || nameOf(selected) || 'staff member'}</DialogTitle>
            <DialogDescription>Set this member's account status. Changes apply right away and are recorded.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <EditLockNotice lock={lock} />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {/* A pending invite changes only when the invitee answers (server returns 409), so only active and inactive are offered. */}
            <div className="grid gap-2"><Label>Status</Label><FormSelect label="Staff status" value={status} onValueChange={setStatus} options={statusOptions.filter(option => option.value !== 'invited')} /></div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setSelected(null)}>Cancel</Button>
            <Button type="submit" disabled={busy || !lock.canEdit || status === selected.status}>{busy ? 'Saving…' : 'Save changes'}</Button>
          </DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
  </Page>;
}
