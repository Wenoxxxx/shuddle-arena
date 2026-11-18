import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/card';
import { schedulingApi } from '../../lib/api';

const PAGE_SIZE = 20;
function manilaDateTime(value) {
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
  }).format(new Date(value));
}

export default function MyMatchesPage() {
  const [section, setSection] = useTabParam('matchesTab', 'upcoming');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [nextMatch, setNextMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    schedulingApi.mine({ page, limit: PAGE_SIZE, section }).then(result => {
      if (!active) return;
      setData(result?.data ?? null);
      setNextMatch(result?.data?.nextMatch ?? null);
      setError('');
    }).catch(failure => {
      if (!active) return;
      setError(failure.message);
      setData(null);
      toast.error(failure.message);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [section, page, retry]);

  const matches = data?.data ?? [];
  const pages = Math.max(1, Math.ceil((data?.meta?.total ?? 0) / PAGE_SIZE));
  const tabs = [
    { value: 'upcoming', label: 'Upcoming' },
    { value: 'past', label: 'Past' },
  ];

  return <Page>
    <PageHeader eyebrow="Play" title="My matches" description="Your published tournament matches." />
    <SubTabs tabs={tabs} value={section} onChange={value => { setLoading(true); setSection(value); setPage(1); }} label="Match sections" />
    {loading ? <p className="text-sm text-muted-foreground" role="status">Loading matches…</p>
      : error ? <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
        {error}<Button size="sm" variant="outline" onClick={() => { setLoading(true); setRetry(value => value + 1); }}>Retry</Button>
      </p>
        : <>
          {section === 'upcoming' && nextMatch && <Card className="border-brand-accent/40 bg-brand-accent/5">
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-accent">Next match</p>
              <p className="mt-1 break-words font-semibold text-foreground">{nextMatch.tournament} · vs {nextMatch.opponent.join(' / ')}</p>
              <p className="mt-1 break-words text-sm text-muted-foreground">Your team: {nextMatch.team} · Opponent team: {nextMatch.opponentTeam}</p>
              <p className="mt-1 break-words text-sm text-muted-foreground">{nextMatch.court} · {manilaDateTime(nextMatch.scheduledAt)} (Manila)</p>
            </CardContent>
          </Card>}
          {matches.length === 0 ? <p className="text-sm text-muted-foreground">No {section} matches.</p> : (
            <div className="space-y-2">
              {matches.map(match => <Card key={match.id}>
                <CardContent className="flex min-w-0 flex-col gap-1 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-foreground">{match.tournament} · vs {match.opponent.join(' / ') || 'TBD'}</p>
                    <p className="break-words text-sm text-muted-foreground">Your team: {match.team} · Opponent team: {match.opponentTeam}</p>
                  </div>
                  <p className="break-words text-sm text-muted-foreground">{match.scheduledAt ? `${match.court} · ${manilaDateTime(match.scheduledAt)} (Manila)` : 'Time to be announced'}</p>
                </CardContent>
              </Card>)}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>Page {page} of {pages} · {data?.meta?.total ?? 0} matches</span>
            <Pager page={page - 1} pageCount={pages} label={`Page ${page} of ${pages}`}
              onPrev={() => { setLoading(true); setPage(value => Math.max(1, value - 1)); }}
              onNext={() => { setLoading(true); setPage(value => Math.min(pages, value + 1)); }} />
          </div>
        </>}
  </Page>;
}
