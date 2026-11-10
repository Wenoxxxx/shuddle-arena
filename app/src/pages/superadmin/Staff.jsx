import { useEffect, useState } from 'react';
import { Search, ShieldCheck, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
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
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogNode, setDialogNode] = useState(null);

  useEffect(() => {
    let active = true;
    adminApi.staff().then(({ data }) => { if (active) setStaff(data); })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!dialogNode) return;
    if (selected && !dialogNode.open) dialogNode.showModal();
    if (!selected && dialogNode.open) dialogNode.close();
  }, [selected, dialogNode]);

  const visibleStaff = staff.filter(item => {
    const name = `${item.user?.profile?.firstName ?? ''} ${item.user?.profile?.lastName ?? ''}`;
    return `${name} ${item.user?.email ?? item.inviteEmail ?? ''} ${item.facility?.name ?? ''}`.toLowerCase().includes(query.trim().toLowerCase());
  });

  const openOversight = item => {
    setSelected(item);
    setAction('investigated');
    setReason('');
    setError('');
    setMessage('');
  };

  const record = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      await adminApi.oversight(selected._id, { action, reason });
      setSelected(null);
      setReason('');
      setError('');
      setMessage('Oversight action recorded in audit history.');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };

  return <Page>
    <PageHeader title="Staff" description="Review venue assignments and record oversight actions." />
    <div className="grid gap-4 sm:grid-cols-2">
      {loading ? [["Assignments shown", Users], ["Active assignments shown", ShieldCheck]].map(([title, icon]) => <StatSkeleton key={title} title={title} icon={icon} />) : <>
      <StatCard title="Assignments shown" value={staff.length} icon={Users} accent="green" />
      <StatCard title="Active assignments shown" value={staff.filter(item => item.status === 'active').length} icon={ShieldCheck} accent="teal" />
      </>}
    </div>
    {error && !selected && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {message && <p role="status" className="rounded-xl border border-brand-accent/20 bg-brand-accent/5 p-3 text-sm">{message}</p>}
    <Card>
      <CardHeader className="flex-col items-stretch gap-3 pb-4"><div><CardTitle >Staff assignments</CardTitle><p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium tabular-nums text-muted-foreground"><span className="size-1.5 rounded-full bg-muted-foreground/50" aria-hidden="true" />{visibleStaff.length} of {staff.length} shown</p></div>
      <label className="relative block max-w-md"><span className="sr-only">Search loaded staff</span><Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search loaded staff or venues" className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-3 text-sm outline-none transition-shadow placeholder:text-muted-foreground/70 focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20" /></label></CardHeader>
      <CardContent>
        <div className="grid gap-4 md:grid-cols-2">{loading ? <div role="status" aria-label="Loading staff assignments" className="contents">{Array.from({ length: 4 }, (_, index) => <div key={index} aria-hidden="true" className="rounded-xl border border-border bg-background p-4 sm:p-5"><div className="flex items-start justify-between gap-3"><div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><Skeleton className="h-6 w-20 rounded-full" /></div><div className="my-5 space-y-2 border-y border-border/70 py-4"><Skeleton className="h-3 w-full" /><Skeleton className="h-3 w-4/5" /><Skeleton className="h-3 w-3/5" /></div><Skeleton className="h-9 w-32" /></div>)}</div> : visibleStaff.map(item => {
          const name = `${item.user?.profile?.firstName ?? ''} ${item.user?.profile?.lastName ?? ''}`.trim() || 'Unassigned staff';
          const email = item.user?.email ?? item.inviteEmail;
          return <div key={item._id} className="flex min-w-0 flex-col rounded-xl border border-border bg-background p-4 transition-colors hover:border-brand-accent/40 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-semibold text-foreground">{name}</h3><p className="mt-1 break-all text-xs text-muted-foreground">{email}</p></div><StatusPill tone={item.status === 'active' ? 'success' : 'warning'}>{item.status}</StatusPill></div>
            <dl className="my-5 grid gap-3 border-y border-border/70 py-4 text-sm"><div className="flex flex-wrap justify-between gap-x-3"><dt className="text-muted-foreground">Venue</dt><dd className="font-medium text-foreground">{item.facility?.name ?? String(item.facilityId)}</dd></div><div className="flex flex-wrap justify-between gap-x-3"><dt className="text-muted-foreground">Account status</dt><dd className="font-medium capitalize text-foreground">{item.user?.status ?? 'Not accepted'}</dd></div><div className="flex flex-wrap justify-between gap-x-3"><dt className="text-muted-foreground">Permissions</dt><dd className="font-medium text-foreground">{item.permissions?.map(permission => permission.replaceAll('_', ' ')).join(', ') || 'None'}</dd></div></dl>
            <Button variant="outline" size="sm" className="mt-auto w-fit hover:border-brand-accent/60 hover:text-brand-accent" onClick={() => openOversight(item)}>Record oversight<span className="sr-only"> for {email ?? name}</span></Button>
          </div>;
        })}</div>
        {!loading && visibleStaff.length === 0 && !error && <p className="py-8 text-center text-sm text-muted-foreground">{staff.length === 0 ? 'No staff assignments found.' : 'No staff assignments match this search.'}</p>}
      </CardContent>
    </Card>
    <dialog ref={setDialogNode} aria-labelledby="staff-oversight-title" onClose={() => setSelected(null)} onCancel={event => { if (busy) event.preventDefault(); }} className="m-auto w-[calc(100%-2rem)] max-w-xl overflow-visible rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-background/70 backdrop-blur-sm">
      {selected && <div className="max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl"><div className="border-b border-border px-6 py-5"><h2 id="staff-oversight-title" className="break-all font-display text-xl font-semibold">Record staff oversight</h2><p className="mt-1 break-all text-sm text-muted-foreground">{selected.user?.email ?? selected.inviteEmail ?? 'Unassigned staff'} · {selected.facility?.name ?? String(selected.facilityId)}</p></div><div className="px-6 py-5">
        {error && <p role="alert" className="mb-4 text-sm text-destructive">{error}</p>}
        <form onSubmit={record} className="grid gap-4">
          <div className="grid gap-2 text-sm font-medium"><span>Action</span><FormSelect label="Oversight action" value={action} onValueChange={setAction} options={actions} portalContainer={dialogNode} /></div>
          <label className="grid gap-2 text-sm font-medium">Findings / reason<textarea required minLength={5} maxLength={1000} className="rounded-lg border border-border bg-background p-3" value={reason} onChange={event => setReason(event.target.value)} placeholder="Describe findings and why this action is being recorded" /></label>
          <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy ? 'Recording…' : 'Record action'}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setSelected(null)}>Cancel</Button></div>
        </form>
      </div></div>}
    </dialog>
  </Page>;
}
