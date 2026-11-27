import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { tournamentBadgeStatus } from '../../../../shared/tournament-status.mjs';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import {
  BracketSection, Placements, ResultsState, StandingsTables, useCategoryResults,
} from '../../components/tournament/CategoryResults';
import { useApiQuery } from '../../hooks/use-api-query';
import { publicApi } from '../../lib/api';
import { statusLabel } from '../../lib/registrations';
import { WATCH_SPORTS } from './watch-sports';

const day = value => value ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' }).format(new Date(value)) : null;

function TournamentList({ sport, label }) {
  const { data: tournaments, error, loading, reload } = useApiQuery(`/public/tournaments?sport=${encodeURIComponent(sport)}`);
  return (
    <>
      <h1>{label} tournaments</h1>
      <p>Pick a tournament to see its standings, brackets and results. No account needed.</p>
      <div className="mt-8">
        <ResultsState loading={loading} error={error} onRetry={reload}>
          {tournaments.length
            ? <ul className="arena-guest-list">
              {tournaments.map(item => (
                <li key={item.id}>
                  <Link to={`/tournaments/${sport}/${item.id}`} className="arena-guest-item">
                    <span className="arena-guest-status">{statusLabel(tournamentBadgeStatus(item))}</span>
                    <strong>{item.name}</strong>
                    <span className="arena-guest-meta">{[item.venue, [day(item.startsAt), day(item.endsAt)].filter(Boolean).join(' – ')].filter(Boolean).join(' · ')}</span>
                    <ArrowRight size={18} aria-hidden="true" className="arena-guest-arrow" />
                  </Link>
                </li>
              ))}
            </ul>
            : <p>No {label.toLowerCase()} tournaments to show yet.</p>}
        </ResultsState>
      </div>
    </>
  );
}

function TournamentView({ sport, id }) {
  const [search, setSearch] = useSearchParams();
  const [tab, setTab] = useTabParam('tab', 'standings');
  const summary = useApiQuery(`/public/tournaments/${encodeURIComponent(id)}/results`);
  const categories = summary.data?.categories ?? [];
  const categoryId = search.get('categoryId') ?? categories[0]?.id ?? '';
  const { data, error, loading, reload } = useCategoryResults(id, categoryId, { source: publicApi.category });

  const tabs = [
    ...(data?.brackets.length || !data ? [{ value: 'standings', label: 'Standings' }] : []),
    ...(data?.knockout.rounds.length || !data ? [{ value: 'bracket', label: 'Bracket' }] : []),
    { value: 'results', label: 'Results' },
  ];
  const activeTab = tabs.some(item => item.value === tab) ? tab : tabs[0].value;

  return (
    <>
      <Link to={`/tournaments/${sport}`} className="arena-guest-back">All {WATCH_SPORTS[sport].toLowerCase()} tournaments</Link>
      <h1>{summary.data?.tournament?.name ?? 'Tournament'}</h1>
      <div className="mt-8 grid gap-4">
        <ResultsState loading={summary.loading} error={summary.error} onRetry={summary.reload}>
          {!categories.length
            ? <p>The draw for this tournament is not out yet. Check back once it is locked.</p>
            : <>
              {categories.length > 1 && (
                <label className="grid max-w-sm gap-1 text-sm font-medium">Category
                  <select className="h-10 rounded-lg border border-border bg-background px-3 text-sm" value={categoryId}
                    onChange={event => setSearch(previous => {
                      const next = new URLSearchParams(previous);
                      next.set('categoryId', event.target.value);
                      return next;
                    }, { replace: true })}>
                    {categories.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
                  </select>
                </label>
              )}
              <SubTabs tabs={tabs} value={activeTab} onChange={setTab} label="Category sections" />
              <ResultsState loading={loading && !data} error={!data ? error : ''} onRetry={reload}>
                {activeTab === 'standings' && <StandingsTables brackets={data?.brackets} qualifyPerGroup={data?.category.qualifyPerGroup} showQualify={data?.category.format === 'group_then_knockout'} />}
                {activeTab === 'bracket' && <BracketSection data={data} />}
                {activeTab === 'results' && <Placements placements={data?.placements} format={data?.category.format} />}
              </ResultsState>
            </>}
        </ResultsState>
      </div>
    </>
  );
}

/** Signed-out, read-only tournament pages: a sport's tournament list, then one tournament's standings and brackets. */
export default function GuestTournaments() {
  const { sport, id } = useParams();
  const label = WATCH_SPORTS[sport];
  if (!label) return <Navigate to="/" replace />;

  return (
    <section className="arena-guest">
      <div className="arena-container">
        <p className="arena-guest-tag">Guest view</p>
        {id ? <TournamentView sport={sport} id={id} /> : <TournamentList sport={sport} label={label} />}
        {!id && <a href="/#tournaments" className="arena-guest-back">Back to home</a>}
      </div>
    </section>
  );
}
