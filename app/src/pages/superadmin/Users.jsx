import { playerName } from '../../../../shared/player-name.mjs';
import { useEffect, useState } from 'react';
import { CalendarDays, Shield, UserRound, Users, Volleyball } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/checkbox';
import { FormSelect } from '../../components/ui/FormSelect';
import { Badge } from '../../components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Label } from '../../components/ui/label';
import { TableCell, TableRow } from '../../components/ui/table';
import { Textarea } from '../../components/ui/textarea';
import SearchInput from '../../components/shared/SearchInput';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import StatusPill from '../../components/shared/StatusPill';
import DataTable from '../../components/shared/DataTable';
import SecondFactorDialog from '../../components/shared/SecondFactorDialog';
import { adminApi, staffApi } from '../../lib/api';
import { SPORT_OPTIONS } from '../../lib/sports';
import { useEditLock } from '../../hooks/use-edit-lock';
import EditLockNotice from '../../components/shared/EditLockNotice';

const roles = ['player', 'court_owner', 'staff', 'tournament_organizer', 'superadmin'];
// Roles are exclusive except organizer, which always rides on a player account.
const roleSelection = (role, checked) => role === 'tournament_organizer'
  ? (checked ? ['player', role] : ['player'])
  : (checked ? [role] : []);
const statusOptions = [{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }, { value: 'deleted', label: 'Deactivated' }];
const staffStatusOptions = [{ value: 'active', label: 'Active' }, { value: 'invited', label: 'Invited' }, { value: 'inactive', label: 'Inactive' }];

export default function UsersPage() {
  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [page, setPage] = useState(1);
  const [showDeleted, setShowDeleted] = useState(false);
  const [selected, setSelected] = useState(null);
  const lock = useEditLock('user', selected?._id);
  const [status, setStatus] = useState('active');
  const [organizerSport, setOrganizerSport] = useState('badminton');
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [message, setMessage] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [assignments, setAssignments] = useState(new Map());
  const [staffStatus, setStaffStatus] = useState('');
  const needsStaffAssignment = selectedRoles.includes('staff') && !selected?.roles.includes('staff');
  const assignment = selected ? assignments.get(String(selected._id)) : null;

  const pageTotal = Math.max(1, Math.ceil(meta.total / (meta.limit ?? 10)));
  const visibleUsers = users.filter(user => {
    const matchesStatus = filter === 'all' || user.status === filter;
    const matchesRole = roleFilter === 'all' || user.roles.includes(roleFilter);
    const name = playerName(user.profile);
    return matchesStatus && matchesRole && `${name} ${user.email} ${user.roles.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase());
  });

  useEffect(() => {
    let active = true;
    adminApi.users(page, 10, showDeleted).then(result => { if (active) { setUsers(result.data); setMeta(result.meta); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, showDeleted]);

  const loadAssignments = () => adminApi.staff().then(result => setAssignments(new Map(result.data.map(item => [String(item.userId), item]))));
  useEffect(() => {
    let active = true;
    adminApi.staff().then(result => { if (active) setAssignments(new Map(result.data.map(item => [String(item.userId), item]))); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    adminApi.userStats().then(result => { if (active) setStats(result.data); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);

  const goPage = next => { setLoading(true); setPage(next); };
  const toggleDeleted = () => { setLoading(true); setPage(1); setFilter('all'); setShowDeleted(current => !current); };
  const edit = user => { setSelected(user); setStatus(user.status); setSelectedRoles(user.roles.filter(role => roles.includes(role))); setOrganizerSport(user.organizerSport ?? 'badminton'); setReason(''); setMessage(''); setError(''); setStaffStatus(assignments.get(String(user._id))?.status ?? ''); };
  const submit = async () => {
    setBusy(true);
    try {
      await adminApi.updateUser(selected._id, {
        status, roles: selectedRoles, reason,
        ...(selectedRoles.includes('tournament_organizer') ? { organizerSport } : {}),
      });
      if (assignment && staffStatus !== assignment.status) await staffApi.update(assignment._id, { status: staffStatus });
      await refresh('Account changes saved and recorded in audit history.');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };
  const refresh = async text => {
    const result = await adminApi.users(page, 10, showDeleted);
    setUsers(result.data);
    setMeta(result.meta);
    setSelected(null);
    setError('');
    setMessage(text);
    adminApi.userStats().then(summary => setStats(summary.data)).catch(() => setStats(null));
    loadAssignments().catch(() => {});
  };
  const remove = async () => {
    setBusy(true);
    try {
      await adminApi.deleteUser(selected._id, { reason });
      await refresh('Account deleted and recorded in audit history.');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };
  const confirmDelete = () => {
    if (reason.trim().length < 5) setError('Enter a reason of at least 5 characters before deleting.');
    else { setError(''); setVerifying('delete'); }
  };

  const save = async event => {
    event.preventDefault();
    if (selectedRoles.includes('superadmin') || needsStaffAssignment) setVerifying(true);
    else await submit();
  };

  return <Page>
    <PageHeader title="Users" description="Review platform accounts and record every access change." />
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {!stats && !error ? [["Total users", Users], ["Owners", Shield], ["Players", Volleyball], ["Staff", UserRound], ["Tournament organizers", CalendarDays]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
      <StatCard title="Total users" value={stats?.total.toLocaleString() ?? '—'} icon={Users} accent="green" />
      <StatCard title="Owners" value={stats?.owners.toLocaleString() ?? '—'} icon={Shield} accent="amber" />
      <StatCard title="Players" value={stats?.players.toLocaleString() ?? '—'} icon={Volleyball} accent="blue" />
      <StatCard title="Staff" value={stats?.staff.toLocaleString() ?? '—'} icon={UserRound} accent="teal" />
      <StatCard title="Tournament organizers" value={stats?.organizers.toLocaleString() ?? '—'} icon={CalendarDays} accent="purple" />
      </>}
    </div>
    {error && !selected && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {message && <p role="status" className="rounded-xl border border-brand-accent/20 bg-brand-accent/5 p-3 text-sm">{message}</p>}
    <Card>
      <CardHeader>
        <CardTitle>{showDeleted ? 'Deleted accounts' : 'Account directory'}</CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">{showDeleted ? 'Anonymized accounts kept for booking, payment and audit history.' : 'Manage status and roles for every account.'} <Badge variant="secondary" className="tabular-nums">{meta.total.toLocaleString()} accounts</Badge></CardDescription>
        <CardAction><Pager page={page - 1} pageCount={pageTotal} label={`Page ${page} of ${pageTotal}`} name="accounts page" onPrev={() => goPage(page - 1)} onNext={() => goPage(page + 1)} /></CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput label="Search accounts on this page" placeholder="Search name, email, or role" type="search" value={query} onChange={event => setQuery(event.target.value)} className="flex-1 basis-48 sm:max-w-xs" />
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {!showDeleted && <div className="w-36"><FormSelect label="Filter accounts on this page by status" value={filter} onValueChange={setFilter} options={[{ value: 'all', label: 'All statuses' }, ...statusOptions.filter(option => option.value !== 'deleted')]} /></div>}
            <div className="w-44"><FormSelect label="Filter accounts on this page by role" value={roleFilter} onValueChange={setRoleFilter} options={[{ value: 'all', label: 'All roles' }, ...roles.map(role => ({ value: role, label: role.replaceAll('_', ' ') }))]} /></div>
            <Button variant="outline" size="sm" aria-pressed={showDeleted} onClick={toggleDeleted}>{showDeleted ? 'Back to accounts' : `Deleted accounts${stats ? ` (${stats.deleted.toLocaleString()})` : ''}`}</Button>
          </div>
        </div>
        <DataTable headers={['User', 'Roles', 'Status', 'Joined', { label: 'Action', align: 'right' }]} minWidth={720}>
          {loading ? Array.from({ length: 5 }, (_, index) => <TableRow key={index} aria-hidden="true" className="hover:bg-transparent">
            <TableCell className="px-3"><div className="flex items-center gap-3"><Skeleton className="size-9 rounded-full" /><div className="space-y-1.5"><Skeleton className="h-4 w-32" /><Skeleton className="h-3 w-44" /></div></div></TableCell>
            <TableCell className="px-3"><Skeleton className="h-3 w-24" /></TableCell><TableCell className="px-3"><Skeleton className="h-6 w-16 rounded-full" /></TableCell><TableCell className="px-3"><Skeleton className="h-3 w-20" /></TableCell><TableCell className="px-3"><Skeleton className="ml-auto h-8 w-20 rounded-full" /></TableCell>
          </TableRow>) : visibleUsers.map(user => {
            const fullName = playerName(user.profile);
            return <TableRow key={user._id} className="hover:bg-brand-accent/5">
              <TableCell className="px-3"><div className="flex items-center gap-3">
                <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-accent/10 text-xs font-semibold uppercase text-brand-accent">{(fullName || user.email).slice(0, 2)}</span>
                <div className="min-w-0"><p className="text-sm font-semibold text-card-foreground">{fullName || 'Unnamed account'}</p><p className="break-all text-xs text-muted-foreground">{user.email}</p></div>
              </div></TableCell>
              <TableCell className="px-3 whitespace-normal"><div className="flex flex-wrap gap-1">{user.roles.map(role => <Badge key={role} variant="outline" className="capitalize">{role.replaceAll('_', ' ')}{role === 'staff' && assignments.get(String(user._id)) ? ` · ${assignments.get(String(user._id)).status}` : ''}</Badge>)}</div></TableCell>
              <TableCell className="px-3"><StatusPill tone={user.status === 'active' ? 'success' : 'warning'}>{user.status}</StatusPill></TableCell>
              <TableCell className="px-3 text-sm tabular-nums text-muted-foreground">{new Date(user.createdAt).toLocaleDateString()}</TableCell>
              <TableCell className="px-3 text-right"><Button variant="outline" size="sm" className="hover:border-brand-accent/60 hover:text-brand-accent" disabled={user.roles.includes('superadmin')} onClick={() => edit(user)}>Manage<span className="sr-only"> {user.email}</span></Button></TableCell>
            </TableRow>;
          })}
        </DataTable>
        {!loading && visibleUsers.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{users.length === 0 ? (showDeleted ? 'No deleted accounts.' : 'No accounts found.') : 'No accounts match filters on this page.'}</p>}
      </CardContent>
    </Card>
    <Dialog open={Boolean(selected)} onOpenChange={open => { if (!open && !busy && !verifying) setSelected(null); }}>
      <DialogContent className="max-w-3xl">
        {selected && <form onSubmit={save}>
          <DialogHeader>
            <DialogTitle className="break-all">Manage {selected.email}</DialogTitle>
            <DialogDescription>Update status or roles. Changes require a reason and are recorded.</DialogDescription>
          </DialogHeader>
          <DialogBody className="md:grid-cols-2">
            <div className="md:col-span-2"><EditLockNotice lock={lock} /></div>
            {error && <p role="alert" className="text-sm text-destructive md:col-span-2">{error}</p>}
            <div className="grid content-start gap-4">
              <div className="grid gap-2"><Label>Account status</Label><FormSelect label="Account status" value={status} onValueChange={setStatus} options={statusOptions} /></div>
              <fieldset className="grid gap-1 rounded-xl border border-border p-3">
                <legend className="px-1 text-sm font-medium">Roles</legend>
                {roles.map(role => <Label key={role} className="cursor-pointer gap-3 rounded-lg px-2 py-2 font-normal capitalize transition-colors hover:bg-muted/60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50"><Checkbox checked={selectedRoles.includes(role)} onCheckedChange={checked => setSelectedRoles(roleSelection(role, checked))} className="size-5 rounded-md" />{role.replaceAll('_', ' ')}</Label>)}
                {selectedRoles.includes('superadmin') && <p className="px-2 pt-1 text-xs text-amber-700">Superadmin has full platform access. Saving requires an email code and the admin PIN.</p>}
              </fieldset>
              {selectedRoles.includes('tournament_organizer') && <div className="grid gap-2"><Label>Organizer sport</Label><FormSelect label="Organizer sport" value={organizerSport} onValueChange={setOrganizerSport} options={SPORT_OPTIONS} /><p className="text-xs text-muted-foreground">The organizer can only create tournaments for this sport.</p></div>}
            </div>
            <div className="grid content-start gap-4">
              {assignment && <div className="grid gap-2"><Label>Staff status</Label><FormSelect label="Staff status" value={staffStatus} onValueChange={setStaffStatus} options={assignment.userId ? staffStatusOptions : staffStatusOptions.filter(option => option.value !== 'active')} /></div>}
              {needsStaffAssignment && <p className="text-xs text-muted-foreground">Granting staff gives arena access right away. Saving requires an email code and the admin PIN.</p>}
              <div className="grid gap-2"><Label htmlFor="account-reason">Reason for change</Label><Textarea id="account-reason" required minLength={5} maxLength={1000} rows={needsStaffAssignment ? 5 : 10} className="resize-none" value={reason} onChange={event => setReason(event.target.value)} placeholder="Why is this account changing?" /></div>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="destructive" className="sm:mr-auto" disabled={busy || !lock.canEdit || selected.status === 'deleted'} onClick={confirmDelete}>Delete account</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setSelected(null)}>Cancel</Button>
            <Button type="submit" disabled={busy || !lock.canEdit || selectedRoles.length === 0}>{busy ? 'Saving…' : 'Save changes'}</Button>
          </DialogFooter>
        </form>}
        {selected && verifying === 'delete' && <SecondFactorDialog purpose="account_deletion" title={`Delete ${selected.email}? This cannot be undone.`} onClose={() => setVerifying(false)} onVerified={remove} />}
        {selected && verifying === true && (selectedRoles.includes('superadmin')
          ? <SecondFactorDialog purpose="grant_superadmin" title={`Grant superadmin to ${selected.email}?`} onClose={() => setVerifying(false)} onVerified={submit} />
          : <SecondFactorDialog purpose="grant_staff" title={`Grant staff access to ${selected.email}?`} onClose={() => setVerifying(false)} onVerified={submit} />)}
      </DialogContent>
    </Dialog>
  </Page>;
}
