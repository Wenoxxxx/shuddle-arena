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
import { adminRecoveryApi } from '../../lib/api';

const REASONS = [
  { value: 'identity_mismatch', label: 'Name and birthdate do not match any verified account' },
  { value: 'id_unclear', label: 'ID photo unclear or does not match the name' },
  { value: 'insufficient_evidence', label: 'Insufficient evidence to transfer the account' },
  { value: 'duplicate_request', label: 'Duplicate of an earlier request' },
  { value: 'other', label: 'Other' },
];

function DocButton({ label, onOpen, viewing }) {
  return <Button type="button" variant="outline" size="xs" disabled={viewing} onClick={onOpen}>{viewing ? 'Opening…' : label}</Button>;
}

export default function RecoveryPage() {
  const [tab, setTab] = useState('pending');
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [viewing, setViewing] = useState('');
  const [decision, setDecision] = useState('approve');
  const [reason, setReason] = useState('identity_mismatch');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => {
    adminRecoveryApi.queue({ status: tab, page, limit: 20 })
      .then(result => { setRows(result.data ?? []); setMeta(result.meta ?? { page, total: 0 }); setError(''); })
      .catch(failure => setError(failure.message))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    let active = true;
    adminRecoveryApi.queue({ status: tab, page, limit: 20 })
      .then(result => { if (!active) return; setRows(result.data ?? []); setMeta(result.meta ?? { page, total: 0 }); setError(''); })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tab, page]);

  const openNewId = async item => {
    setViewing(`new-${item.id}`);
    try {
      const { data } = await adminRecoveryApi.idUrl(item.id);
      window.open(data.url, '_blank', 'noopener');
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setViewing('');
    }
  };

  const openOldDoc = async (item, kind) => {
    setViewing(`old-${item.id}-${kind}`);
    try {
      const { data } = await adminRecoveryApi.oldDocUrl(item.id, kind);
      window.open(data.url, '_blank', 'noopener');
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setViewing('');
    }
  };

  const decide = async () => {
    if (selected?.status !== 'pending') { setSelected(null); return; }
    setBusy(selected.id);
    try {
      await adminRecoveryApi.decide(selected.id, decision === 'approve'
        ? { action: 'approve', ...(note.trim() ? { note: note.trim() } : {}) }
        : { action: 'decline', reason, ...(note.trim() ? { note: note.trim() } : {}) });
      toast.success(decision === 'approve' ? 'Recovery approved with a 48-hour hold. The old address was notified.' : 'Recovery declined.');
      setSelected(null);
      setNote('');
      load();
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <Page>
      <PageHeader eyebrow="Superadmin" title="Account recovery" description="Compare the new ID against the old account's stored documents. Approvals transfer after a 48-hour hold." />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Tabs value={tab} onValueChange={value => { setLoading(true); setTab(value); setPage(1); }}>
        <TabsList variant="line">
          {['pending', 'approved_hold', 'applied', 'declined', 'objected', 'all'].map(value => <TabsTrigger key={value} value={value} className="capitalize">{value.replaceAll('_', ' ')}</TabsTrigger>)}
        </TabsList>
        <TabsContent value={tab}>
          <Card>
            <CardHeader className="border-b">
              <CardTitle className="capitalize">{tab.replaceAll('_', ' ')} requests ({meta.total ?? 0})</CardTitle>
              <CardDescription>Oldest first. Never reveal old-account data to the requester.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 pt-4">
              {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
              {!loading && rows.length === 0 && <p className="text-sm text-muted-foreground">No requests.</p>}
              {rows.map(item => (
                <div key={item.id} className="rounded-xl border border-border p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{item.firstName} {item.lastName} · {item.birthdate ? new Date(item.birthdate).toLocaleDateString() : '—'}</p>
                    {item.flagged && <Badge variant="destructive">Flagged</Badge>}
                    <Badge variant="outline" className="capitalize">{item.status.replaceAll('_', ' ')}</Badge>
                    {item.holdUntil && item.status === 'approved_hold' && <span className="text-xs text-muted-foreground">Transfer after {new Date(item.holdUntil).toLocaleString()}</span>}
                  </div>
                  <p className="mt-1 text-muted-foreground">New email: {item.requesterEmail} · Note: {item.note || '—'}</p>
                  {item.oldAccount ? (
                    <p className="mt-1">Old account: {item.oldAccount.name} · {item.oldAccount.email} · {item.oldAccount.birthdate ? new Date(item.oldAccount.birthdate).toLocaleDateString() : '—'} · {item.oldAccount.team}</p>
                  ) : (
                    <p className="mt-1 text-amber-700 dark:text-amber-400">No verified account matches this name and birthdate.</p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <DocButton label="View new ID" viewing={viewing === `new-${item.id}`} onOpen={() => openNewId(item)} />
                    {(item.oldDocuments ?? []).map(doc => (
                      <DocButton key={doc.kind} label={`Old ${doc.kind.replaceAll('_', ' ')}`} viewing={viewing === `old-${item.id}-${doc.kind}`} onOpen={() => openOldDoc(item, doc.kind)} />
                    ))}
                    {item.status === 'pending' && <Button size="xs" onClick={() => { setSelected(item); setDecision('approve'); }}>Decide</Button>}
                  </div>
                  {item.reasonLabel && <p className="mt-1 text-xs">Reason: {item.reasonLabel}{item.decisionNote ? ` — ${item.decisionNote}` : ''}</p>}
                </div>
              ))}
              <Pager page={(meta.page ?? page) - 1} pageCount={Math.max(1, Math.ceil((meta.total ?? 0) / 20))} label={`Page ${meta.page ?? page} of ${Math.max(1, Math.ceil((meta.total ?? 0) / 20))}`} name="recovery page" onPrev={() => setPage(current => Math.max(1, current - 1))} onNext={() => setPage(current => current + 1)} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      <Dialog open={Boolean(selected)} onOpenChange={open => { if (!open) setSelected(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Decide recovery request</DialogTitle></DialogHeader>
          <DialogBody className="space-y-3">
            {selected?.oldAccount
              ? <p className="text-sm text-muted-foreground">Approval transfers {selected.oldAccount.email} to the new verified email after 48 hours and notifies the old address with a one-time objection link.</p>
              : <p className="text-sm text-amber-700 dark:text-amber-400">No matching verified account — approve is blocked. Decline with a reason.</p>}
            <div className="grid gap-1.5">
              <Label>Decision</Label>
              <FormSelect label="Decision" value={decision} onValueChange={setDecision} options={[{ value: 'approve', label: 'Approve (48-hour hold)' }, { value: 'decline', label: 'Decline' }]} />
            </div>
            {decision === 'decline' && (
              <div className="grid gap-1.5">
                <Label>Reason</Label>
                <FormSelect label="Reason" value={reason} onValueChange={setReason} options={REASONS} />
              </div>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="recovery-note">Note</Label>
              <Input id="recovery-note" value={note} onChange={event => setNote(event.target.value)} placeholder="Optional note" maxLength={1000} />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setSelected(null)}>Cancel</Button>
            <Button size="sm" disabled={Boolean(busy)} onClick={decide}>{busy ? 'Saving…' : 'Save decision'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
