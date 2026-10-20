import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import DataTable from '../../components/shared/DataTable';
import { adminApi } from '../../lib/api';

const roles = ['player', 'court_owner', 'staff', 'tournament_organizer'];

export default function UsersPage() {
  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ page: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState('active');
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    adminApi.users(page).then(result => { if (active) { setUsers(result.data); setMeta(result.meta); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [page]);

  const edit = user => { setSelected(user); setStatus(user.status); setSelectedRoles(user.roles.filter(role => roles.includes(role))); setReason(''); };
  const save = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      await adminApi.updateUser(selected._id, { status, roles: selectedRoles, reason });
      const result = await adminApi.users(page);
      setUsers(result.data);
      setMeta(result.meta);
      setSelected(null);
      setError('');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };

  return <Page>
    <PageHeader eyebrow="Platform directory" title="Users" description="Review platform accounts and record every access change." />
    <StatCard title="Total accounts" value={meta.total.toLocaleString()} icon={Users} trendLabel="across the platform" />
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <Card className="border-0 bg-card shadow-sm"><CardHeader><CardTitle className="font-display text-xl">All users</CardTitle></CardHeader>
      <CardContent><DataTable headers={['User', 'Roles', 'Status', 'Joined', 'Action']} minWidth={720}>
        {users.map(user => <tr key={user._id} className="border-b border-border/70 last:border-0">
          <td className="py-4"><p className="font-semibold">{user.profile?.firstName} {user.profile?.lastName}</p><p className="text-xs text-muted-foreground">{user.email}</p></td>
          <td>{user.roles.join(', ')}</td><td><StatusPill tone={user.status === 'active' ? 'success' : 'warning'}>{user.status}</StatusPill></td>
          <td>{new Date(user.createdAt).toLocaleDateString()}</td>
          <td><Button variant="outline" size="sm" disabled={user.roles.includes('superadmin')} onClick={() => edit(user)}>Manage</Button></td>
        </tr>)}
      </DataTable>
      {users.length === 0 && <p className="py-6 text-sm text-muted-foreground">No accounts found.</p>}
       <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"><span className="text-xs text-muted-foreground">{meta.total.toLocaleString()} accounts · Page {page}</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><Button variant="outline" size="sm" disabled={page * 50 >= meta.total} onClick={() => setPage(page + 1)}>Next</Button></div></div>
      </CardContent></Card>
    {selected && <Card className="border-0 bg-card shadow-sm"><CardHeader><CardTitle>Manage {selected.email}</CardTitle></CardHeader><CardContent>
      <form onSubmit={save} className="grid max-w-xl gap-4">
        <label className="grid gap-1 text-sm">Account status<select className="rounded-lg border border-border bg-background p-2" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="active">Active</option><option value="suspended">Suspended</option><option value="deleted">Deactivated</option>
        </select></label>
        <fieldset className="grid gap-2"><legend className="text-sm font-medium">Roles</legend>{roles.map(role => <label key={role} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selectedRoles.includes(role)} onChange={event => setSelectedRoles(current => event.target.checked ? [...current, role] : current.filter(item => item !== role))} />{role.replaceAll('_', ' ')}</label>)}</fieldset>
        <label className="grid gap-1 text-sm">Reason for change<textarea required minLength={5} maxLength={1000} className="rounded-lg border border-border bg-background p-2" value={reason} onChange={event => setReason(event.target.value)} /></label>
        <div className="flex gap-2"><Button type="submit" disabled={busy || selectedRoles.length === 0}>Save changes</Button><Button type="button" variant="outline" onClick={() => setSelected(null)}>Cancel</Button></div>
      </form>
    </CardContent></Card>}
  </Page>;
}
