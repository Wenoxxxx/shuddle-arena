import { useEffect, useState } from 'react';
import { Building2, MapPin } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { adminApi } from '../../lib/api';

export default function CourtsPage() {
  const [facilities, setFacilities] = useState([]);
  const [total, setTotal] = useState(0);
  const [pending, setPending] = useState(0);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [review, setReview] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => adminApi.facilities(page).then(result => { setFacilities(result.data); setTotal(result.meta.total); setError(''); }).catch(failure => setError(failure.message));
  useEffect(() => { load(); }, [page]);
  useEffect(() => { adminApi.overview().then(({ data }) => setPending(data.pendingFacilities)).catch(failure => setError(failure.message)); }, []);
  const decide = async (facility, decision) => {
    setBusy(true);
    try {
      await adminApi.reviewFacility(facility._id, { decision, reason });
      setReview(null); setReason(''); setPending(current => current - (facility.status === 'pending_review' ? 1 : 0)); await load();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };
  return <Page>
    <PageHeader eyebrow="Facility verification" title="Courts" description="Review registered venues and record verification decisions." />
    <div className="grid gap-4 sm:grid-cols-2"><StatCard title="Registered facilities" value={total.toLocaleString()} icon={Building2} /><StatCard title="Awaiting review" value={String(pending)} icon={Building2} /></div>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <div className="grid gap-4 lg:grid-cols-3">{facilities.map(facility => <Card key={facility._id} className="border-0 bg-card shadow-sm">
      <CardHeader><div className="flex items-start justify-between gap-3"><CardTitle className="font-display text-lg">{facility.name}</CardTitle><StatusPill tone={facility.status === 'active' ? 'success' : 'warning'}>{facility.status.replaceAll('_', ' ')}</StatusPill></div></CardHeader>
       <CardContent className="flex flex-1 flex-col gap-3 text-sm"><p className="break-all text-xs text-muted-foreground">Owner ID: {facility.ownerId}</p><p className="flex items-start gap-2 text-muted-foreground"><MapPin size={15} className="mt-0.5 shrink-0" />{facility.location?.address}, {facility.location?.city}</p>
         {facility.description && <p>{facility.description}</p>}
         {['pending_review', 'corrections_requested', 'rejected'].includes(facility.status) && <Button variant="outline" className="mt-auto w-fit" onClick={() => { setReview(facility); setReason(''); }}>Review application</Button>}
      </CardContent></Card>)}
    </div>
    <div className="flex items-center gap-3"><Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><span>Page {page}</span><Button variant="outline" disabled={page * 100 >= total} onClick={() => setPage(page + 1)}>Next</Button></div>
    {facilities.length === 0 && <p className="text-sm text-muted-foreground">No facilities found.</p>}
    {review && <Card><CardHeader><CardTitle>Review {review.name}</CardTitle></CardHeader><CardContent className="grid gap-3">
      <p className="text-sm">{review.location?.address}, {review.location?.city} · Owner ID: {review.ownerId}</p>
      <label className="grid gap-1 text-sm">Reason (shared with applicant)<textarea required minLength={5} maxLength={1000} className="rounded-lg border border-border bg-background p-2" value={reason} onChange={event => setReason(event.target.value)} /></label>
      <div className="flex flex-wrap gap-2">{[['approved', 'Approve'], ['corrections_requested', 'Request corrections'], ['rejected', 'Reject']].map(([value, label]) => <Button key={value} type="button" variant={value === 'approved' ? 'default' : 'outline'} disabled={busy || reason.trim().length < 5} onClick={() => decide(review, value)}>{label}</Button>)}<Button variant="ghost" onClick={() => setReview(null)}>Cancel</Button></div>
    </CardContent></Card>}
  </Page>;
}
