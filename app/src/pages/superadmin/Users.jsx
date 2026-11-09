import { useEffect, useState } from 'react';
import { CalendarDays, Search, Shield, UserRound, Users, Volleyball } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/checkbox';
import { FormSelect } from '../../components/ui/FormSelect';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import DataTable from '../../components/shared/DataTable';
import SecondFactorDialog from '../../components/shared/SecondFactorDialog';
import { adminApi } from '../../lib/api';

const roles = ['player', 'court_owner', 'staff', 'tournament_organizer', 'superadmin'];
const statusOptions = [{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }, { value: 'deleted', label: 'Deactivated' }];

export default function UsersPage() {
  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, total: 0 });
  const [stats, setStats] = useState(null);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState('active');
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [message, setMessage] = useState('');
  const [dialogNode, setDialogNode] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [facilities, setFacilities] = useState([]);
  const [staffFacility, setStaffFacility] = useState('');
  const [staffPermissions, setStaffPermissions] = useState(['bookings']);
  const needsStaffAssignment = selectedRoles.includes('staff') && !selected?.roles.includes('staff');

  useEffect(() => {
    const dialog = dialogNode;
    if (!dialog) return;
    if (selected && !dialog.open) dialog.showModal();
    if (!selected && dialog.open) dialog.close();
  }, [selected, dialogNode]);

  const visibleUsers = users.filter(user => {
    const matchesStatus = filter === 'all' || user.status === filter;
    const name = `${user.profile?.firstName ?? ''} ${user.profile?.lastName ?? ''}`;
    return matchesStatus && `${name} ${user.email} ${user.roles.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase());
  });

  useEffect(() => {
    let active = true;
    adminApi.users(page).then(result => { if (active) { setUsers(result.data); setMeta(result.meta); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [page]);

  useEffect(() => {
    let active = true;
    adminApi.facilities(1).then(result => { if (active) setFacilities(result.data.filter(facility => facility.status === 'active')); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    adminApi.userStats().then(result => { if (active) setStats(result.data); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);

  const edit = user => { setSelected(user); setStatus(user.status); setSelectedRoles(user.roles.filter(role => roles.includes(role))); setReason(''); setMessage(''); setError(''); setStaffFacility(''); setStaffPermissions(['bookings']); };
  const submit = async () => {
    setBusy(true);
    try {
      await adminApi.updateUser(selected._id, {
        status, roles: selectedRoles, reason,
        ...(needsStaffAssignment ? { staffAssignment: { facilityId: staffFacility, permissions: staffPermissions } } : {}),
      });
      const result = await adminApi.users(page);
      setUsers(result.data);
      setMeta(result.meta);
      setSelected(null);
      setError('');
      setMessage('Account changes saved and recorded in audit history.');
      adminApi.userStats().then(summary => setStats(summary.data)).catch(() => setStats(null));
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };

  const save = async event => {
    event.preventDefault();
    if (selectedRoles.includes('superadmin') || needsStaffAssignment) setVerifying(true);
    else await submit();
  };

  return <Page>
    <PageHeader eyebrow="Platform directory" title="Users" description="Review platform accounts and record every access change." />
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      <StatCard title="Total users" value={stats?.total.toLocaleString() ?? '—'} icon={Users} />
      <StatCard title="Owners" value={stats?.owners.toLocaleString() ?? '—'} icon={Shield} />
      <StatCard title="Players" value={stats?.players.toLocaleString() ?? '—'} icon={Volleyball} />
      <StatCard title="Staff" value={stats?.staff.toLocaleString() ?? '—'} icon={UserRound} />
      <StatCard title="Tournament organizers" value={stats?.organizers.toLocaleString() ?? '—'} icon={CalendarDays} />
    </div>
    {error && !selected && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {message && <p role="status" className="rounded-xl border border-brand-accent/20 bg-brand-accent/5 p-3 text-sm">{message}</p>}
    <Card ><CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between"><div><CardTitle >Account directory</CardTitle><p className="mt-1 text-sm text-muted-foreground">Browse accounts and manage platform access.</p></div><span className="text-xs text-muted-foreground">Page {page} · {users.length} loaded</span></CardHeader>
      <CardContent><div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <label className="relative min-w-0 flex-1"><span className="sr-only">Search accounts on this page</span><Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search this page by name, email, or role" className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-3 text-sm" /></label>
        <div className="sm:w-44"><FormSelect label="Filter accounts on this page by status" value={filter} onValueChange={setFilter} options={[{ value: 'all', label: 'All statuses' }, ...statusOptions]} /></div>
      </div><DataTable headers={['User', 'Roles', 'Status', 'Joined', 'Action']} minWidth={720}>
        {visibleUsers.map(user => <tr key={user._id} className="hover:bg-muted/30">
          <td className="px-3 py-4 align-middle"><p className="font-semibold text-card-foreground">{`${user.profile?.firstName ?? ''} ${user.profile?.lastName ?? ''}`.trim() || 'Unnamed account'}</p><p className="break-all text-xs text-muted-foreground">{user.email}</p></td>
          <td className="px-3 py-4 align-middle text-muted-foreground">{user.roles.map(role => role.replaceAll('_', ' ')).join(', ')}</td>
          <td className="px-3 py-4 align-middle"><StatusPill tone={user.status === 'active' ? 'success' : 'warning'}>{user.status}</StatusPill></td>
          <td className="px-3 py-4 align-middle whitespace-nowrap text-muted-foreground">{new Date(user.createdAt).toLocaleDateString()}</td>
          <td className="px-3 py-4 align-middle"><Button variant="outline" size="sm" disabled={user.roles.includes('superadmin')} onClick={() => edit(user)}>Manage<span className="sr-only"> {user.email}</span></Button></td>
        </tr>)}
      </DataTable>
      {visibleUsers.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{users.length === 0 ? 'No accounts found.' : 'No accounts match filters on this page.'}</p>}
       <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"><span className="text-xs text-muted-foreground">{meta.total.toLocaleString()} accounts · Page {page}</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><Button variant="outline" size="sm" disabled={page * 50 >= meta.total} onClick={() => setPage(page + 1)}>Next</Button></div></div>
      </CardContent></Card>
     <dialog ref={setDialogNode} aria-labelledby="manage-account-title" onClose={() => setSelected(null)} onCancel={event => { if (busy || verifying) event.preventDefault(); }} className="m-auto w-[calc(100%-2rem)] max-w-xl overflow-visible rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-background/70 backdrop-blur-sm">
      {selected && <div className="max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl"><div className="border-b border-border px-6 py-5"><h2 id="manage-account-title" className="break-all font-display text-xl font-semibold">Manage {selected.email}</h2><p className="mt-1 text-sm text-muted-foreground">Update status or roles. Changes require a reason and are recorded.</p></div><div className="px-6 py-5">
       {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
       <form onSubmit={save} className="grid max-w-xl gap-4">
         <div className="grid gap-2 text-sm font-medium"><span>Account status</span><FormSelect label="Account status" value={status} onValueChange={setStatus} options={statusOptions} portalContainer={dialogNode} /></div>
         <fieldset className="grid gap-2 rounded-xl border border-border p-4"><legend className="px-1 text-sm font-medium">Roles</legend>{roles.map(role => <label key={role} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-muted/60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50"><Checkbox checked={selectedRoles.includes(role)} onCheckedChange={checked => setSelectedRoles(current => checked ? [...current, role] : current.filter(item => item !== role))} className="size-5 rounded-md" />{role.replaceAll('_', ' ')}</label>)}
          {selectedRoles.includes('superadmin') && <p className="px-3 text-xs text-amber-700">Superadmin has full platform access. Saving requires the admin PIN and an email code.</p>}</fieldset>
        {needsStaffAssignment && <fieldset className="grid gap-3 rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-medium">Staff assignment</legend>
          <p className="text-xs text-muted-foreground">Access applies right away. Saving requires the admin PIN.</p>
          <div className="grid gap-2 text-sm font-medium"><span>Facility</span>
            <FormSelect label="Staff facility" value={staffFacility} onValueChange={setStaffFacility} options={facilities.map(facility => ({ value: facility._id, label: facility.name }))} portalContainer={dialogNode} />
          </div>
          {facilities.length === 0 && <p className="text-xs text-muted-foreground">No active facilities yet. A court owner's facility must be approved first.</p>}
          <div className="grid gap-1 text-sm font-medium"><span>Permissions</span>
            {[['bookings', 'Bookings'], ['check_ins', 'Check-ins'], ['reports', 'Reports'], ['issues', 'Issues'], ['refunds', 'Refunds']].map(([value, label]) => <label key={value} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm font-normal transition-colors hover:bg-muted/60">
              <Checkbox checked={staffPermissions.includes(value)} onCheckedChange={checked => setStaffPermissions(current => checked ? [...current, value] : current.filter(item => item !== value))} className="size-5 rounded-md" />{label}
            </label>)}
          </div>
        </fieldset>}
        <label className="grid gap-1 text-sm">Reason for change<textarea required minLength={5} maxLength={1000} className="rounded-lg border border-border bg-background p-2" value={reason} onChange={event => setReason(event.target.value)} /></label>
         <div className="flex flex-wrap items-center gap-2 pt-1"><Button type="button" variant="outline" disabled={busy} onClick={() => setSelected(null)}>Cancel</Button><Button type="submit" disabled={busy || selectedRoles.length === 0 || (needsStaffAssignment && (!staffFacility || staffPermissions.length === 0))}>{busy ? 'Saving…' : 'Save changes'}</Button></div>
       </form>
        {verifying && (selectedRoles.includes('superadmin')
          ? <SecondFactorDialog title={`Grant superadmin to ${selected.email}?`} onClose={() => setVerifying(false)} onVerified={submit} />
          : <SecondFactorDialog title={`Grant staff access to ${selected.email}?`} pinOnly confirmPin={adminApi.confirmRolePin} onClose={() => setVerifying(false)} onVerified={submit} />)}
      </div></div>}
     </dialog>
  </Page>;
}
