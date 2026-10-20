import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { adminApi } from '../../lib/api';

export default function DisputesPage() {
  const [cases, setCases] = useState([]);
  const [selected, setSelected] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const load = () => adminApi.disputes().then(({ data }) => { setCases(data); setError(''); }).catch(failure => setError(failure.message));
  useEffect(() => { load(); }, []);
  const decide = async status => {
    try {
      await adminApi.decideDispute(selected.kind, selected._id, { status, reason });
      setSelected(null); setReason(''); await load();
    } catch (failure) { setError(failure.message); }
  };
  return <Page><PageHeader eyebrow="Resolution" title="Disputes" description="Review facility issues and refund requests, then record decisions." />
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <div className="grid gap-4 lg:grid-cols-2">{cases.map(item => <Card key={`${item.kind}-${item._id}`}>
       <CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><CardTitle className="text-lg">{item.kind === 'refund' ? 'Refund request' : item.title}</CardTitle><StatusPill tone={['resolved', 'approved', 'processed'].includes(item.status) ? 'success' : 'warning'}>{item.status.replaceAll('_', ' ')}</StatusPill></div></CardHeader>
       <CardContent className="flex flex-1 flex-col gap-4 text-sm"><p className="leading-relaxed">{item.reason ?? item.description}</p><p className="break-words text-xs text-muted-foreground">{item.kind === 'refund' ? `Booking: ${item.bookingId} · Amount: PHP ${item.amount}` : `Facility: ${item.facilityId} · Priority: ${item.priority}`}</p>
         {['pending', 'open', 'in_progress'].includes(item.status) && <Button variant="outline" className="mt-auto w-fit" onClick={() => { setSelected(item); setReason(''); }}>Review case</Button>}
       </CardContent></Card>)}</div>
     {cases.length === 0 && !error && <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No reported issues or refund requests.</CardContent></Card>}
    {selected && <Card><CardHeader><CardTitle>Decide {selected.kind} case</CardTitle></CardHeader><CardContent className="grid gap-3">
      <label className="grid gap-1 text-sm">Decision and reason (sent to requester)<textarea required minLength={5} maxLength={1000} className="rounded-lg border border-border bg-background p-2" value={reason} onChange={event => setReason(event.target.value)} /></label>
      <div className="flex flex-wrap gap-2">{(selected.kind === 'refund' ? ['approved', 'rejected'] : ['in_progress', 'resolved', 'closed']).map(status => <Button key={status} type="button" variant="outline" disabled={reason.trim().length < 5} onClick={() => decide(status)}>{status.replaceAll('_', ' ')}</Button>)}<Button variant="ghost" onClick={() => setSelected(null)}>Cancel</Button></div>
    </CardContent></Card>}
  </Page>;
}
