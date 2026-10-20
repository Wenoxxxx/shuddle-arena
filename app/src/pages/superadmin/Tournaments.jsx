import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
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
  useEffect(() => {
    adminApi.tournaments().then(result => { setTournaments(result.data); setTotal(result.meta.total); }).catch(failure => setError(failure.message));
  }, []);
  return <Page>
    <PageHeader eyebrow="Competition hub" title="Tournaments" description="View registered platform tournaments." />
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <StatCard title="Total tournaments" value={total.toLocaleString()} icon={Trophy} />
    <Card><CardHeader><CardTitle>Tournament directory</CardTitle></CardHeader><CardContent className="space-y-3">
      {tournaments.map(item => <div key={item._id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border p-4 text-sm">
        <div><p className="font-semibold">{item.name}</p><p className="text-muted-foreground">Organizer ID: {item.organizerId}{item.startsAt && ` · ${new Date(item.startsAt).toLocaleDateString()}`}</p></div>
        <StatusPill tone={item.status === 'completed' ? 'success' : 'info'}>{item.status.replaceAll('_', ' ')}</StatusPill>
      </div>)}
      {tournaments.length === 0 && !error && <p className="text-sm text-muted-foreground">No tournaments found.</p>}
    </CardContent></Card>
  </Page>;
}
