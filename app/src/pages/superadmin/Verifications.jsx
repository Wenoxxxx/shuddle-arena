import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { FormSelect } from '../../components/ui/FormSelect';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import { adminVerificationApi } from '../../lib/api';

const DECISION_REASONS = [
  { value: 'id_unclear', label: 'ID unclear or not matching the name' },
  { value: 'birth_certificate_issue', label: 'Birth certificate missing or not matching' },
  { value: 'guardian_id_missing', label: 'Guardian ID missing' },
  { value: 'incomplete_information', label: 'Incomplete information' },
  { value: 'possible_duplicate', label: 'Possible duplicate' },
  { value: 'duplicate_identity', label: 'Possible duplicate' },
  { value: 'other', label: 'Other' },
];

function DocLinks({ id, kinds }) {
  const [docs, setDocs] = useState([]);
  const [open, setOpen] = useState(false);

  const load = async () => {
    try {
      const { data } = await adminVerificationApi.documents(id);
      setDocs(data ?? []);
      setOpen(true);
    } catch (failure) {
      toast.error(failure.message);
    }
  };

  const view = async kind => {
    try {
      const { data } = await adminVerificationApi.documentUrl(id, kind);
      window.open(`/api${data.url.split('/api')[1]}`, '_blank', 'noopener');
    } catch (failure) {
      toast.error(failure.message);
    }
  };

  if (!open) return <Button type="button" variant="outline" size="xs" onClick={load}>View documents</Button>;
  return (
    <span className="flex flex-wrap gap-1">
      {(kinds?.length ? kinds : docs).map(kind => {
        const value = typeof kind === 'string' ? kind : kind.kind;
        return <Button key={value} type="button" variant="outline" size="xs" onClick={() => view(value)}>{value.replaceAll('_', ' ')}</Button>;
      })}
    </span>
  );
}

function DecisionDialog({ item, onClose, onDecided }) {
  const [action, setAction] = useState('approve');
  const [reason, setReason] = useState('possible_duplicate');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!item) return null;
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await onDecided(item, { action, reason: action === 'reject' ? reason : undefined, note });
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Decide request</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <p className="text-sm text-muted-foreground">{item.name} · {item.email}</p>
          <div className="grid gap-1.5">
            <Label>Decision</Label>
            <FormSelect label="Decision" value={action} onValueChange={setAction} options={[{ value: 'approve', label: 'Approve' }, { value: 'reject', label: 'Reject' }]} />
          </div>
          {action === 'reject' && (
            <div className="grid gap-1.5">
              <Label>Reason</Label>
              <FormSelect label="Reason" value={reason} onValueChange={setReason} options={DECISION_REASONS} />
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="decision-note">Note</Label>
            <Input id="decision-note" value={note} onChange={event => setNote(event.target.value)} placeholder="Preset reason plus a note" maxLength={1000} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button size="sm" disabled={busy} onClick={submit}>{busy ? 'Saving…' : 'Save decision'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function VerificationsPage() {
  const [tab, setTab] = useState('pending');
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [changeTab, setChangeTab] = useState('pending');
  const [changes, setChanges] = useState([]);
  const [changeMeta, setChangeMeta] = useState({ page: 1, total: 0 });
  const [changePage, setChangePage] = useState(1);
  const [selectedChange, setSelectedChange] = useState(null);

  const load = () => {
    adminVerificationApi.queue({ status: tab, page, limit: 20 })
      .then(result => { setRows(result.data ?? []); setMeta(result.meta ?? { page, total: 0 }); setError(''); })
      .catch(failure => setError(failure.message))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    let active = true;
    adminVerificationApi.queue({ status: tab, page, limit: 20 })
      .then(result => { if (!active) return; setRows(result.data ?? []); setMeta(result.meta ?? { page, total: 0 }); setError(''); })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tab, page]);

  useEffect(() => {
    adminVerificationApi.changeRequests({ status: changeTab, page: changePage, limit: 20 })
      .then(result => { setChanges(result.data ?? []); setChangeMeta(result.meta ?? { page: changePage, total: 0 }); })
      .catch(failure => setError(failure.message));
  }, [changeTab, changePage]);

  const decide = async (item, body) => {
    await adminVerificationApi.decide(item.id, body);
    toast.success('Decision saved');
    setLoading(true);
    load();
  };

  const decideChange = async (item, body) => {
    await adminVerificationApi.decideChange(item.id, body);
    toast.success('Change request decided');
    setChangePage(1);
    adminVerificationApi.changeRequests({ status: changeTab, page: 1, limit: 20 })
      .then(result => { setChanges(result.data ?? []); setChangeMeta(result.meta ?? { page: 1, total: 0 }); })
      .catch(failure => setError(failure.message));
  };

  return (
    <Page>
      <PageHeader eyebrow="Superadmin" title="Tournament verification" description="Oldest first. Target: usually confirmed within 24 hours." />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Tabs value={tab} onValueChange={value => { setLoading(true); setTab(value); setPage(1); }}>
        <TabsList variant="line">
          {['pending', 'verified', 'rejected', 'all'].map(value => <TabsTrigger key={value} value={value} className="capitalize">{value}</TabsTrigger>)}
        </TabsList>
        <TabsContent value={tab}>
          <Card>
            <CardHeader className="border-b">
              <CardTitle className="capitalize">{tab} requests {meta.overdueCount ? <Badge variant="destructive">Overdue {meta.overdueCount}</Badge> : null}</CardTitle>
              <CardDescription>{meta.total ?? 0} total · oldest first</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 pt-4">
              {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
              {!loading && rows.length === 0 && <p className="text-sm text-muted-foreground">No requests.</p>}
              {rows.map(item => (
                <div key={item.id} className="rounded-xl border border-border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{item.name}</p>
                    {item.overdue && <Badge variant="destructive">Overdue</Badge>}
                    {item.tournamentPlayerId && <Badge variant="secondary" className="font-mono">{item.tournamentPlayerId}</Badge>}
                    <span className="ml-auto text-xs text-muted-foreground">{item.submittedAt ? new Date(item.submittedAt).toLocaleString() : ''}</span>
                  </div>
                  <p className="mt-1 text-muted-foreground">{item.email} · {item.sex} · {item.phone} · {item.team} · {item.address}</p>
                  {item.pendingCollisions?.length > 0 && (
                    <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                      Possible duplicate: same name and birthdate as {item.pendingCollisions.map(entry => entry.name).join(', ')} (also pending).
                    </p>
                  )}
                  {item.reasonLabel && <p className="mt-1 text-xs">Reason: {item.reasonLabel}{item.note ? ` — ${item.note}` : ''}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <DocLinks id={item.id} kinds={['valid_id', 'birth_certificate', 'guardian_id']} />
                    {item.status === 'pending' && <Button size="xs" onClick={() => setSelected(item)}>Decide</Button>}
                  </div>
                </div>
              ))}
              <Pager page={(meta.page ?? page) - 1} pageCount={Math.max(1, Math.ceil((meta.total ?? 0) / 20))} label={`Page ${meta.page ?? page} of ${Math.max(1, Math.ceil((meta.total ?? 0) / 20))}`} name="verification page" onPrev={() => setPage(current => Math.max(1, current - 1))} onNext={() => setPage(current => current + 1)} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      <Card className="mt-4">
        <CardHeader className="border-b">
          <CardTitle>Name/sex change requests</CardTitle>
          <CardDescription>Current values side by side with requested values and all documents.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 pt-4">
          <Tabs value={changeTab} onValueChange={value => { setChangeTab(value); setChangePage(1); }}>
            <TabsList variant="line">
              {['pending', 'approved', 'rejected', 'all'].map(value => <TabsTrigger key={value} value={value} className="capitalize">{value}</TabsTrigger>)}
            </TabsList>
            <TabsContent value={changeTab}>
              {changes.length === 0 && <p className="text-sm text-muted-foreground">No requests.</p>}
              {changes.map(item => (
                <div key={item.id} className="rounded-xl border border-border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{item.current?.firstName} {item.current?.lastName} → {item.requestedFirstName} {item.requestedLastName}</p>
                    {item.overdue && <Badge variant="destructive">Overdue</Badge>}
                    <Badge variant="outline" className="capitalize">{item.status}</Badge>
                  </div>
                  <p className="mt-1 text-muted-foreground">{item.email} · {item.reason?.replaceAll('_', ' ')} · {item.explanation} · TP {item.current?.tournamentPlayerId}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <DocLinks id={item.userId} />
                    {item.status === 'pending' && <Button size="xs" onClick={() => setSelectedChange({ ...item, name: `${item.current?.firstName} ${item.current?.lastName}`, id: item.id })}>Decide</Button>}
                  </div>
                </div>
              ))}
              <Pager page={(changeMeta.page ?? changePage) - 1} pageCount={Math.max(1, Math.ceil((changeMeta.total ?? 0) / 20))} label={`Page ${changeMeta.page ?? changePage} of ${Math.max(1, Math.ceil((changeMeta.total ?? 0) / 20))}`} name="change request page" onPrev={() => setChangePage(current => Math.max(1, current - 1))} onNext={() => setChangePage(current => current + 1)} />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
      <DecisionDialog item={selected} onClose={() => setSelected(null)} onDecided={decide} />
      <DecisionDialog item={selectedChange} onClose={() => setSelectedChange(null)} onDecided={decideChange} />
    </Page>
  );
}
