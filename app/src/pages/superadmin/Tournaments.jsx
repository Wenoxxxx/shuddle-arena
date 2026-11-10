import { useEffect, useState } from 'react';
import { Search, Trophy } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { adminApi } from '../../lib/api';

export default function TournamentsPage() {
  const [tournaments, setTournaments] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    let active = true;
    adminApi.tournaments().then(result => { if (active) { setTournaments(result.data); setTotal(result.meta.total); } }).catch(failure => { if (active) setError(failure.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const visibleTournaments = tournaments.filter(item => `${item.name} ${item.organizerId} ${item.status}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <Page>
    <PageHeader eyebrow="Competition hub" title="Tournaments" description="View registered platform tournaments." />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {loading ? <StatSkeleton title="Total tournaments" icon={Trophy} /> : <StatCard title="Total tournaments" value={total.toLocaleString()} icon={Trophy} />}
    <Card><CardHeader><CardTitle>Tournament directory</CardTitle><p className="text-sm text-muted-foreground">Browse tournaments on this page.</p></CardHeader><CardContent>
      <label className="relative mb-5 block max-w-md"><span className="sr-only">Search tournaments on this page</span><Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search tournaments" className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-3 text-sm" /></label>
      {loading ? <div role="status" aria-label="Loading tournaments" className="divide-y divide-border rounded-lg border border-border">{Array.from({ length: 4 }, (_, index) => <div key={index} className="flex items-center justify-between gap-3 p-4"><div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><Skeleton className="h-6 w-20 rounded-full" /></div>)}</div> : visibleTournaments.length > 0 && <div className="divide-y divide-border rounded-lg border border-border">
        {visibleTournaments.map(item => <div key={item._id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <div><p className="font-semibold">{item.name}</p><p className="text-muted-foreground">Organizer ID: {item.organizerId}{item.startsAt && ` · ${new Date(item.startsAt).toLocaleDateString()}`}</p></div>
          <StatusPill tone={item.status === 'completed' ? 'success' : 'info'}>{item.status.replaceAll('_', ' ')}</StatusPill>
        </div>)}
      </div>}
      {!loading && visibleTournaments.length === 0 && !error && <p className="py-8 text-center text-sm text-muted-foreground">{tournaments.length === 0 ? 'No tournaments found.' : 'No tournaments match this search.'}</p>}
    </CardContent></Card>
  </Page>;
}
