import { useEffect, useState } from 'react';
import { CalendarDays, Trophy, UserRound } from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import SearchInput from '../../components/shared/SearchInput';
import { Skeleton } from '../../components/ui/skeleton';
import StatCard from '../../components/dashboard/StatCard';
import StatSkeleton from '../../components/dashboard/StatSkeleton';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { adminApi } from '../../lib/api';
import { SPORT_OPTIONS, sportOf } from '../../lib/sports';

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
  const [sport, setSport] = useState('badminton');
  const sportCount = value => tournaments.filter(item => sportOf(item) === value).length;
  const visibleTournaments = tournaments.filter(item => sportOf(item) === sport && `${item.name} ${item.organizerId} ${item.status}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <Page>
    <PageHeader title="Tournaments" description="View registered platform tournaments." />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {loading ? <StatSkeleton title="Total tournaments" icon={Trophy} /> : <StatCard title="Total tournaments" value={total.toLocaleString()} icon={Trophy} accent="green" />}
    <Card>
      <CardHeader>
        <CardTitle>Tournament directory</CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-2">Every tournament registered on the platform. <Badge variant="secondary" className="tabular-nums">{total.toLocaleString()} tournaments</Badge></CardDescription>
        <CardAction className="col-start-1 row-start-auto w-full sm:col-start-2 sm:row-start-1 sm:w-auto"><SearchInput label="Search tournaments on this page" placeholder="Search tournaments" type="search" value={query} onChange={event => setQuery(event.target.value)} className="sm:w-64" /></CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Same segmented switch as staff Check-in & Schedules: the green block slides under the active sport. */}
        <div className="relative grid w-full grid-cols-2 rounded-lg border border-border bg-muted p-1 sm:w-[320px]" role="tablist" aria-label="Tournament sport">
          <span aria-hidden="true" className="absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-[4px] bg-brand-accent transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none"
            style={{ transform: sport === 'pickleball' ? 'translateX(100%)' : 'translateX(0)' }} />
          {SPORT_OPTIONS.map(({ value, label }) => (
            <button key={value} type="button" role="tab" aria-selected={sport === value} onClick={() => setSport(value)}
              className={`relative z-[1] inline-flex h-9 items-center justify-center gap-2 rounded-[4px] text-xs font-medium uppercase tracking-[.04em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${sport === value ? 'text-white' : 'text-muted-foreground hover:text-foreground'}`}>
              {label}{!loading && <span className="tabular-nums opacity-80">{sportCount(value)}</span>}
            </button>
          ))}
        </div>
        {loading ? <div role="status" aria-label="Loading tournaments" className="grid gap-3 sm:grid-cols-2">{Array.from({ length: 4 }, (_, index) => <Card key={index} size="sm" aria-hidden="true"><CardContent className="space-y-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></CardContent></Card>)}</div>
          : visibleTournaments.length > 0 && <div className="grid gap-3 sm:grid-cols-2">{visibleTournaments.map(item => <Card key={item._id} size="sm" className="min-w-0 transition-shadow hover:ring-brand-accent/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-accent/10 text-brand-accent"><Trophy size={15} aria-hidden="true" /></span><span className="truncate">{item.name}</span></CardTitle>
              <CardAction><StatusPill tone={item.status === 'completed' ? 'success' : 'info'}>{item.status.replaceAll('_', ' ')}</StatusPill></CardAction>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex min-w-0 items-center gap-1.5"><UserRound size={13} aria-hidden="true" /><span className="truncate">Organizer {item.organizerId}</span></span>
              {item.startsAt && <span className="inline-flex items-center gap-1.5"><CalendarDays size={13} aria-hidden="true" />{new Date(item.startsAt).toLocaleDateString()}</span>}
            </CardContent>
          </Card>)}</div>}
        {!loading && visibleTournaments.length === 0 && !error && <p className="py-8 text-center text-sm text-muted-foreground">{tournaments.length === 0 ? 'No tournaments found.' : query.trim() ? 'No tournaments match this search.' : 'No tournaments for this sport yet.'}</p>}
      </CardContent>
    </Card>
  </Page>;
}
