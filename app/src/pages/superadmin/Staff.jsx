import { playerName } from '../../../../shared/player-name.mjs';
import { toast } from 'sonner';
import { useEffect, useState } from 'react';
import { ShieldCheck, UserPlus, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../../components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import SearchInput from '../../components/shared/SearchInput';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import { FormSelect } from '../../components/ui/FormSelect';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { adminApi } from '../../lib/api';

const actions = [
  { value: 'investigated', label: 'Investigated' },
  { value: 'warning_issued', label: 'Warning issued' },
  { value: 'referred', label: 'Referred' },
];

export default function StaffPage() {
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [action, setAction] = useState('investigated');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteError, setInviteError] = useState('');

  useEffect(() => {
    let active = true;
    adminApi.staff().then(({ data }) => { if (active) setStaff(data); })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const visibleStaff = staff.filter(item => {
    const name = playerName(item.user?.profile);
    return `${name} ${item.user?.email ?? ''} ${item.facility?.name ?? ''}`.toLowerCase().includes(query.trim().toLowerCase());
  });

  const openOversight = item => {
    setSelected(item);
    setAction('investigated');
    setReason('');
    setError('');
  };

  const record = async event => {
    event.preventDefault();
    if (reason.trim().length < 5) { setError('Enter findings of at least 5 characters.'); return; }
    setBusy(true);
    try {
      await adminApi.oversight(selected._id, { action, reason });
      setSelected(null);
      setReason('');
      setError('');
      toast.success('Oversight action recorded in audit history.');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };

  const openInvite = () => {
    setInviting(true);
    setInviteEmail('');
    setInviteError('');
  };

  const invite = async event => {
    event.preventDefault();
    if (!inviteEmail.trim()) { setInviteError('Enter an email address.'); return; }
    setBusy(true);
    try {
      const { data } = await adminApi.inviteStaff({ email: inviteEmail.trim() });
      setStaff(current => [data, ...current.filter(item => item._id !== data._id)]);
      setInviting(false);
      toast.success(`Invitation sent to ${inviteEmail}. They will receive a link to set their password.`);
    } catch (failure) { setInviteError(failure.message); }
    finally { setBusy(false); }
  };

  // Inviting the same email again replaces an unused link, so an expired invite is never a dead end.
  const resend = async item => {
    setBusy(true);
    setError('');
    try {
      await adminApi.inviteStaff({ email: item.user.email });
      toast.success(`A new invitation link was sent to ${item.user.email}.`);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };

  return <Page>
    <PageHeader title="Staff" description="Review arena staff assignments and record oversight actions." actions={<Button onClick={openInvite}><UserPlus />Invite staff</Button>} />
    <div className="grid gap-4 sm:grid-cols-2">
      {loading ? [["Assignments shown", Users], ["Active assignments shown", ShieldCheck]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
      <StatCard title="Assignments shown" value={staff.length} icon={Users} accent="green" />
      <StatCard title="Active assignments shown" value={staff.filter(item => item.status === 'active').length} icon={ShieldCheck} accent="teal" />
      </>}
    </div>
    {error && !selected && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Card>
      <CardHeader>
        <CardTitle>Staff assignments</CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">Arena staff, their access, and oversight actions. <Badge variant="secondary" className="tabular-nums">{visibleStaff.length} of {staff.length} shown</Badge></CardDescription>
        <CardAction className="col-start-1 row-start-auto w-full sm:col-start-2 sm:row-start-1 sm:w-auto"><SearchInput label="Search loaded staff" placeholder="Search staff" type="search" value={query} onChange={event => setQuery(event.target.value)} className="sm:w-64" /></CardAction>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 md:grid-cols-2">{loading ? <div role="status" aria-label="Loading staff assignments" className="contents">{Array.from({ length: 4 }, (_, index) => <Card key={index} size="sm" aria-hidden="true"><CardContent className="space-y-3"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /><Skeleton className="h-3 w-full" /><Skeleton className="h-9 w-32" /></CardContent></Card>)}</div> : visibleStaff.map(item => {
          const name = playerName(item.user?.profile) || 'Unassigned staff';
          const email = item.user?.email;
          return <Card key={item._id} size="sm" className="min-w-0 transition-shadow hover:ring-brand-accent/40">
            <CardHeader>
              <CardTitle>{name}</CardTitle>
              <CardDescription className="break-all text-xs">{email}</CardDescription>
              <CardAction><StatusPill tone={item.status === 'active' ? 'success' : 'warning'}>{item.status}</StatusPill></CardAction>
            </CardHeader>
            <CardContent className="flex-1">
              <dl className="grid gap-2 text-sm">
                <div className="flex flex-wrap justify-between gap-x-3"><dt className="text-muted-foreground">Account status</dt><dd className="font-medium capitalize text-foreground">{item.user?.status ?? 'Not accepted'}</dd></div>
              </dl>
            </CardContent>
            <CardFooter className="min-h-12 flex-wrap gap-2 py-2"><Button variant="outline" size="sm" className="hover:border-brand-accent/60 hover:text-brand-accent" onClick={() => openOversight(item)}>Record oversight<span className="sr-only"> for {email ?? name}</span></Button>{item.awaitingSetup && <Button variant="ghost" size="sm" disabled={busy} onClick={() => resend(item)}>Resend invite<span className="sr-only"> to {email}</span></Button>}</CardFooter>
          </Card>;
        })}</div>
        {!loading && visibleStaff.length === 0 && !error && <p className="py-8 text-center text-sm text-muted-foreground">{staff.length === 0 ? 'No staff assignments found.' : 'No staff assignments match this search.'}</p>}
      </CardContent>
    </Card>
    <Dialog open={Boolean(selected)} onOpenChange={open => { if (!open && !busy) setSelected(null); }}>
      <DialogContent className="max-w-xl">
        {selected && <form onSubmit={record} noValidate>
          <DialogHeader>
            <DialogTitle>Record staff oversight</DialogTitle>
            <DialogDescription className="break-all">{selected.user?.email ?? 'Unassigned staff'}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="grid gap-2"><Label>Action</Label><FormSelect label="Oversight action" value={action} onValueChange={setAction} options={actions} /></div>
            <div className="grid gap-2"><Label htmlFor="oversight-reason">Findings / reason</Label><Textarea id="oversight-reason" required minLength={5} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} placeholder="Describe findings and why this action is being recorded" /></div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setSelected(null)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Recording…' : 'Record action'}</Button>
          </DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
    <Dialog open={inviting} onOpenChange={open => { if (!open && !busy) setInviting(false); }}>
      <DialogContent className="max-w-xl">
        <form onSubmit={invite} noValidate>
          <DialogHeader>
            <DialogTitle>Invite staff</DialogTitle>
            <DialogDescription>They will get an email with a link to create their staff account. The link expires in 24 hours.</DialogDescription>
          </DialogHeader>
          <DialogBody>
            {inviteError && <p role="alert" className="text-sm text-destructive">{inviteError}</p>}
            <div className="grid gap-2"><Label htmlFor="invite-email">Email address</Label><Input id="invite-email" type="email" required autoComplete="off" maxLength={254} value={inviteEmail} onChange={event => setInviteEmail(event.target.value)} /></div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setInviting(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send invite'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </Page>;
}
