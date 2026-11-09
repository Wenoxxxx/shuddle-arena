import { useEffect, useState } from 'react';
import { Search, Trophy } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { adminApi } from '../../lib/api';

export default function TournamentsPage() {
  const [tournaments, setTournaments] = useState([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    adminApi.tournaments().then(result => { setTournaments(result.data); setTotal(result.meta.total); }).catch(failure => setError(failure.message));
  }, []);
  const visibleTournaments = tournaments.filter(item => `${item.name} ${item.organizerId} ${item.status}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <Page>
    <PageHeader eyebrow="Competition hub" title="Tournaments" description="View registered platform tournaments." />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <StatCard title="Total tournaments" value={total.toLocaleString()} icon={Trophy} />
    <Card><CardHeader><CardTitle>Tournament directory</CardTitle><p className="text-sm text-muted-foreground">Browse tournaments on this page.</p></CardHeader><CardContent>
      <label className="relative mb-5 block max-w-md"><span className="sr-only">Search tournaments on this page</span><Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search tournaments" className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-3 text-sm" /></label>
      {visibleTournaments.length > 0 && <div className="divide-y divide-border rounded-lg border border-border">
        {visibleTournaments.map(item => <div key={item._id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <div><p className="font-semibold">{item.name}</p><p className="text-muted-foreground">Organizer ID: {item.organizerId}{item.startsAt && ` · ${new Date(item.startsAt).toLocaleDateString()}`}</p></div>
          <StatusPill tone={item.status === 'completed' ? 'success' : 'info'}>{item.status.replaceAll('_', ' ')}</StatusPill>
        </div>)}
      </div>}
      {visibleTournaments.length === 0 && !error && <p className="py-8 text-center text-sm text-muted-foreground">{tournaments.length === 0 ? 'No tournaments found.' : 'No tournaments match this search.'}</p>}
    </CardContent></Card>
  </Page>;
}
