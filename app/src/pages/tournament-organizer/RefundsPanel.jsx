import { Banknote, CheckCircle2, RefreshCw, Wallet, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/skeleton';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Textarea } from '../../components/ui/textarea';
import { FormSelect } from '../../components/ui/FormSelect';
import { Input } from '../../components/ui/input';
import StatCard from '../../components/dashboard/StatCard';
import DataTable from '../../components/shared/DataTable';
import Pager from '../../components/shared/Pager';
import SearchInput from '../../components/shared/SearchInput';
import StatusPill from '../../components/shared/StatusPill';
import { refundApi } from '../../lib/api';
import { useCurrentTournament } from '../../app/current-tournament';
import { useEditLock } from '../../hooks/use-edit-lock';
import EditLockNotice from '../../components/shared/EditLockNotice';
import { useConfirm } from '../../hooks/use-confirm';

const PAGE_SIZE = 20;
const money = value => `₱${Number(value ?? 0).toLocaleString('en-PH')}`;
const manila = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
const STATUS_LABELS = { pending: 'Refund pending', refunded: 'Refunded', denied: 'Refund denied' };
const STATUS_TONES = { pending: 'warning', refunded: 'success', denied: 'danger' };

function DecisionForm({ refund, onDone }) {
  const [decision, setDecision] = useState('refunded');
  const [requestConfirm, confirmDialog] = useConfirm();
  const [amount, setAmount] = useState(String(refund.amount ?? ''));
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const lock = useEditLock('tournament_refund', refund.id);

  async function submit(event) {
    event.preventDefault();
    if (decision === 'refunded' && (!Number(amount) || Number(amount) <= 0 || !reference.trim())) {
      toast.error('Enter the refunded amount and transfer reference');
      return;
    }
    if (decision === 'denied' && !note.trim()) {
      toast.error('Enter the reason for denying');
      return;
    }
    const label = decision === 'refunded' ? `Record a refund of ${money(amount)}?` : 'Deny this refund?';
    if (!await requestConfirm({ title: decision === 'refunded' ? 'Record refund?' : 'Deny refund?', message: `${label} This decision is final and cannot be edited.`, confirmLabel: decision === 'refunded' ? 'Record refund' : 'Deny refund', tone: 'danger' })) return;
    const form = new FormData();
    form.append('decision', decision);
    if (decision === 'refunded') {
      form.append('amount', amount);
      form.append('reference', reference);
    }
    if (note) form.append('note', note);
    if (file && decision === 'refunded') form.append('proof', file);
    setBusy(true);
    try {
      await refundApi.decide(refund.id, form);
      toast.success(decision === 'refunded' ? 'Refund recorded. The players were notified.' : 'Refund denied. The players were notified.');
      onDone();
    } catch (error) {
      toast.error(error.message);
      if (error.status === 409) onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3" noValidate>
      {confirmDialog}
      <EditLockNotice lock={lock} />
      <FormSelect label="Decision" value={decision} onValueChange={setDecision}
        options={[{ value: 'refunded', label: 'Record refund' }, { value: 'denied', label: 'Deny refund' }]} />
      {decision === 'refunded' && <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1.5 text-sm font-medium">Amount refunded (PHP)
          <Input type="number" min="1" max={refund.amount} step="0.01" required value={amount} onChange={event => setAmount(event.target.value)} />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-medium">Transfer reference
          <Input required maxLength={120} value={reference} onChange={event => setReference(event.target.value)} placeholder="GCash or bank reference" />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-medium sm:col-span-2">Proof (optional, image or PDF)
          <input type="file" accept="image/*,application/pdf" className="min-w-0 text-sm" onChange={event => setFile(event.target.files?.[0] ?? null)} />
        </label>
      </div>}
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">{decision === 'denied' ? 'Reason (required)' : 'Note (optional)'}
        <Textarea className="min-h-20 min-w-0" maxLength={1000}
          required={decision === 'denied'} value={note} onChange={event => setNote(event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || !lock.canEdit}>{busy ? 'Saving…' : 'Save decision'}</Button>
      </div>
    </form>
  );
}

function RefundDetail({ refund, onClose, onDone }) {
  const [opening, setOpening] = useState(false);
  async function openProof() {
    const popup = window.open('', '_blank');
    setOpening(true);
    try {
      const { data } = await refundApi.proofUrl(refund.id);
      if (popup) popup.location = data.url;
      else window.location = data.url;
    } catch (failure) {
      popup?.close();
      toast.error(failure.message);
    } finally {
      setOpening(false);
    }
  }
  return (
    <Card className="border-brand-accent/30">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="truncate" title={refund.names}>{refund.names}</CardTitle>
            <CardDescription className="break-words">{refund.entryCode} · {refund.category} · {refund.tournament}</CardDescription>
          </div>
          <Button size="icon-xs" variant="ghost" aria-label="Close refund" onClick={onClose}><X size={14} /></Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-xs uppercase text-muted-foreground">Entry fee</dt><dd>{money(refund.amount)}</dd></div>
          <div><dt className="text-xs uppercase text-muted-foreground">Source</dt><dd className="break-words">{refund.sourceLabel}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs uppercase text-muted-foreground">Reason</dt><dd className="break-words">{refund.reasonText || '—'}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs uppercase text-muted-foreground">Refund policy</dt>
            <dd className="whitespace-pre-wrap break-words text-muted-foreground">{refund.refundPolicyText || 'No refund policy text was set for this tournament.'}</dd></div>
        </dl>
        {refund.status === 'pending'
          ? <DecisionForm refund={refund} onDone={onDone} />
          : <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
            <p className="flex items-center gap-2 font-medium"><CheckCircle2 size={16} /> {STATUS_LABELS[refund.status]} · read-only</p>
            {refund.status === 'refunded' && <p>{money(refund.refundedAmount)} · ref. <span className="break-all">{refund.reference}</span></p>}
            {refund.note && <p className="break-words text-muted-foreground">{refund.note}</p>}
            <p className="text-xs text-muted-foreground">By {refund.decidedBy ?? '—'} · {manila(refund.decidedAt)} (Manila)</p>
            {refund.hasProof && <Button size="sm" variant="outline" disabled={opening} onClick={openProof}>{opening ? 'Opening…' : 'View proof'}</Button>}
          </div>}
      </CardContent>
    </Card>
  );
}

/** Payments → Refunds sub-tab: manual refund queue for the tournaments this manager runs. */
export default function RefundsPanel() {
  const current = useCurrentTournament();
  const tournamentId = current?.tournament?.id ?? '';
  const [status, setStatus] = useState('pending');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState(null);
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(query.trim()); setPage(0); }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    if (!tournamentId) return;
    let active = true;
    refundApi.list({
      page: page + 1, limit: PAGE_SIZE,
      ...(tournamentId ? { tournamentId } : {}), ...(status ? { status } : {}), ...(search ? { q: search } : {}),
    }).then(result => {
      if (!active) return;
      setRows(result?.data ?? []);
      setMeta(result?.meta ?? null);
      setError('');
    }).catch(failure => { if (active) { setRows([]); setError(failure.message); } });
    return () => { active = false; };
  }, [tournamentId, status, search, page, reloadKey]);

  const totals = meta?.totals;
  const pageCount = Math.max(1, Math.ceil((meta?.total ?? 0) / PAGE_SIZE));
  const reload = () => { setRows(null); setReloadKey(key => key + 1); };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard title="To refund" value={money(totals?.toRefund)} icon={Banknote} trendLabel={`${totals?.pending ?? 0} pending`} />
        <StatCard title="Refunded" value={money(totals?.refunded)} icon={Wallet} trendLabel={`${totals?.refundedCount ?? 0} refunded`} />
        <StatCard title="Denied" value={String(totals?.denied ?? 0)} icon={X} trendLabel="refunds denied" />
      </div>
      {selected && <RefundDetail key={selected.id} refund={selected} onClose={() => setSelected(null)}
        onDone={async () => {
          try { setSelected((await refundApi.get(selected.id))?.data ?? null); } catch { setSelected(null); }
          reload();
        }} />}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>Refund queue</CardTitle>
            <SearchInput placeholder="Search entry code" value={query} onChange={event => setQuery(event.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormSelect label="Status" value={status} onValueChange={value => { setStatus(value); setPage(0); }}
              options={[{ value: '', label: 'All' }, { value: 'pending', label: 'Pending' }, { value: 'refunded', label: 'Refunded' }, { value: 'denied', label: 'Denied' }]} />
            <p className="self-end pb-3 text-sm text-muted-foreground">{current?.tournament?.name ?? 'No current tournament'}</p>
          </div>
          <CardDescription>{rows === null ? 'Loading refunds…' : `Page ${page + 1} of ${pageCount} · ${meta?.total ?? 0} refunds`}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-6 text-sm">
              <p className="text-destructive">{error}</p>
              <Button size="sm" variant="outline" onClick={reload}><RefreshCw size={14} /> Retry</Button>
            </div>
          ) : rows === null ? <Skeleton role="status" aria-label="Loading refunds" className="h-32 w-full" />
            : rows.length === 0 ? <p className="py-6 text-sm text-muted-foreground">No refunds match these filters.</p>
              : (
                <DataTable headers={['Entry', 'Source', 'Amount', 'Status', 'Requested', { label: 'Actions', align: 'right' }]}>
                  {rows.map(row => (
                    <tr key={row.id} className="align-middle">
                      <td className="max-w-[16rem] px-3 py-3.5">
                        <p className="font-mono text-xs text-muted-foreground">{row.entryCode || '—'}</p>
                        <p className="truncate font-semibold text-foreground" title={row.names}>{row.names}</p>
                        <p className="truncate text-xs text-muted-foreground" title={`${row.category} · ${row.tournament}`}>{row.category} · {row.tournament}</p>
                      </td>
                      <td className="max-w-[12rem] px-3 py-3.5 text-muted-foreground break-words">{row.sourceLabel}</td>
                      <td className="whitespace-nowrap px-3 py-3.5">{row.status === 'refunded' ? money(row.refundedAmount) : money(row.amount)}</td>
                      <td className="whitespace-nowrap px-3 py-3.5"><StatusPill tone={STATUS_TONES[row.status]}>{STATUS_LABELS[row.status]}</StatusPill></td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-muted-foreground">{manila(row.createdAt)}</td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-right">
                        <Button size="sm" variant="outline" onClick={() => { setSelected(row); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                          {row.status === 'pending' ? 'Record decision' : 'View'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
          {meta && meta.total > PAGE_SIZE && (
            <div className="flex justify-end">
              <Pager page={page} pageCount={pageCount} label={`Page ${page + 1} of ${pageCount}`}
                onPrev={() => setPage(current => Math.max(0, current - 1))}
                onNext={() => setPage(current => Math.min(pageCount - 1, current + 1))} />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
