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
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import PageHeader from '../../components/shared/PageHeader';
import EditLockNotice from '../../components/shared/EditLockNotice';
import { useEditLock } from '../../hooks/use-edit-lock';
import StatusPill from '../../components/shared/StatusPill';
import { adminApi } from '../../lib/api';

const statusOptions = [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }];
const statusTone = { active: 'success', inactive: 'neutral' };
const canManage = item => ['active', 'inactive'].includes(item.status);

const VIEWS = {
  owners: {
    tab: 'Owners', noun: 'owner', article: 'a court owner', title: 'Court owners', hint: 'Court owner accounts and their access.',
    stats: ['Owners shown', 'Active owners shown'], none: 'No court owners found.', noMatch: 'No court owners match this search.', fallback: 'Unnamed owner',
    list: () => adminApi.owners(), invite: body => adminApi.inviteOwner(body), setStatus: (id, body) => adminApi.setOwnerStatus(id, body),
    lock: 'user', effect: 'An inactive owner is signed out and cannot sign in until set to active again.',
  },
  staff: {
    tab: 'Staff', noun: 'staff', article: 'a staff', title: 'Staff assignments', hint: 'Arena staff and their access.',
    stats: ['Assignments shown', 'Active assignments shown'], none: 'No staff assignments found.', noMatch: 'No staff assignments match this search.', fallback: 'Unassigned staff',
    list: () => adminApi.staff(), invite: body => adminApi.inviteStaff(body), setStatus: (id, body) => adminApi.setStaffStatus(id, body),
    lock: 'staff', effect: 'Inactive staff lose staff access until set to active again.',
  },
};

/** Court owner and staff accounts, one sub-page each. */
export default function OversightPage() {
  const [tab, setTab] = useTabParam('tab', 'owners');
  const key = Object.hasOwn(VIEWS, tab) ? tab : 'owners';
  return <Page>
    <PageHeader title="Owner & staff oversight" description="Invite court owners and staff, review their accounts, and set them active or inactive." />
    <SubTabs tabs={Object.entries(VIEWS).map(([value, view]) => ({ value, label: view.tab }))} value={key} onChange={setTab} label="Oversight sections" />
    <PeoplePanel key={key} view={VIEWS[key]} />
  </Page>;
}

function PeoplePanel({ view }) {
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const lock = useEditLock(view.lock, selected?._id);
  const [status, setStatus] = useState('active');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteError, setInviteError] = useState('');

  useEffect(() => {
    let active = true;
    view.list().then(({ data }) => { if (active) setPeople(data); })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [view]);

  const visible = people.filter(item => {
    const name = playerName(item.user?.profile);
    return `${name} ${item.user?.email ?? ''} ${item.facility?.name ?? ''}`.toLowerCase().includes(query.trim().toLowerCase());
  });

  const openManage = item => {
    setSelected(item);
    setStatus(item.status);
    setReason('');
    setError('');
  };

  const save = async event => {
    event.preventDefault();
    if (reason.trim().length < 5) { setError('Enter findings of at least 5 characters.'); return; }
    setBusy(true);
    try {
      const { data } = await view.setStatus(selected._id, { status, reason });
      setPeople(current => current.map(item => item._id === data._id ? { ...item, ...data } : item));
      setSelected(null);
      setError('');
      toast.success(`Account set to ${status}.`);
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
      const { data } = await view.invite({ email: inviteEmail.trim() });
      setPeople(current => [data, ...current.filter(item => item._id !== data._id)]);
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
      await view.invite({ email: item.user.email });
      toast.success(`A new invitation link was sent to ${item.user.email}.`);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };

  return <>
    <div className="grid gap-4 sm:grid-cols-2">
      {loading ? [[view.stats[0], Users], [view.stats[1], ShieldCheck]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
      <StatCard title={view.stats[0]} value={people.length} icon={Users} accent="green" />
      <StatCard title={view.stats[1]} value={people.filter(item => item.status === 'active').length} icon={ShieldCheck} accent="teal" />
      </>}
    </div>
    {error && !selected && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Card>
      <CardHeader className="max-sm:!grid-cols-1">
        <CardTitle>{view.title}</CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">{view.hint} <Badge variant="secondary" className="tabular-nums">{visible.length} of {people.length} shown</Badge></CardDescription>
        <CardAction className="col-start-1 row-start-auto flex w-full flex-wrap gap-2 justify-self-start sm:col-start-2 sm:row-start-1 sm:w-auto sm:justify-self-end"><SearchInput label={`Search loaded ${view.tab.toLowerCase()}`} placeholder={`Search ${view.tab.toLowerCase()}`} type="search" value={query} onChange={event => setQuery(event.target.value)} className="sm:w-64" /><Button onClick={openInvite}><UserPlus />Invite {view.noun}</Button></CardAction>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 md:grid-cols-2">{loading ? <div role="status" aria-label={`Loading ${view.title.toLowerCase()}`} className="contents">{Array.from({ length: 4 }, (_, index) => <Card key={index} size="sm" aria-hidden="true"><CardContent className="space-y-3"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /><Skeleton className="h-3 w-full" /><Skeleton className="h-9 w-32" /></CardContent></Card>)}</div> : visible.map(item => {
          const name = playerName(item.user?.profile) || view.fallback;
          const email = item.user?.email;
          return <Card key={item._id} size="sm" className="min-w-0">
            <CardHeader>
              <CardTitle>{name}</CardTitle>
              <CardDescription className="break-all text-xs">{email}</CardDescription>
              <CardAction><StatusPill tone={statusTone[item.status] ?? 'warning'} className="capitalize">{item.status}</StatusPill></CardAction>
            </CardHeader>
            <CardContent className="flex-1">
              <dl className="grid gap-2 text-sm">
                <div className="flex flex-wrap justify-between gap-x-3"><dt className="text-muted-foreground">Account status</dt><dd className="font-medium capitalize text-foreground">{item.user?.status ?? 'Not accepted'}</dd></div>
              </dl>
            </CardContent>
            <CardFooter className="min-h-12 flex-wrap gap-2 py-2"><Button variant="outline" size="sm" className="hover:border-brand-accent/60 hover:text-brand-accent" disabled={!canManage(item)} title={canManage(item) ? undefined : 'Waiting for the account to be set up'} aria-label={`Manage ${email ?? name}`} onClick={() => openManage(item)}>Manage</Button>{item.awaitingSetup && item.status === 'active' && <Button variant="ghost" size="sm" disabled={busy} onClick={() => resend(item)}>Resend invite<span className="sr-only"> to {email}</span></Button>}</CardFooter>
          </Card>;
        })}</div>
        {!loading && visible.length === 0 && !error && <p className="py-8 text-center text-sm text-muted-foreground">{people.length === 0 ? view.none : view.noMatch}</p>}
      </CardContent>
    </Card>
    <Dialog open={Boolean(selected)} onOpenChange={open => { if (!open && !busy) setSelected(null); }}>
      <DialogContent className="max-w-xl">
        {selected && <form onSubmit={save} noValidate>
          <DialogHeader>
            <DialogTitle>Manage {view.noun} account</DialogTitle>
            <DialogDescription className="break-all">{selected.user?.email ?? view.fallback}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <EditLockNotice lock={lock} />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="grid gap-2"><Label>Status</Label><FormSelect label="Account status" value={status} onValueChange={setStatus} options={statusOptions} /><p className="text-xs text-muted-foreground">{view.effect}</p></div>
            <div className="grid gap-2"><Label htmlFor="oversight-reason">Reason</Label><Textarea id="oversight-reason" required minLength={5} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} placeholder="Why this status is changing; kept in the audit history" /></div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setSelected(null)}>Cancel</Button>
            <Button type="submit" disabled={busy || !lock.canEdit || status === selected.status}>{busy ? 'Saving…' : 'Save changes'}</Button>
          </DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
    <Dialog open={inviting} onOpenChange={open => { if (!open && !busy) setInviting(false); }}>
      <DialogContent className="max-w-xl">
        <form onSubmit={invite} noValidate>
          <DialogHeader>
            <DialogTitle>Invite {view.noun}</DialogTitle>
            <DialogDescription>They will get an email with a link to create {view.article} account. The link expires in 24 hours.</DialogDescription>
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
  </>;
}
