import { ArrowLeft, CalendarDays, ChevronDown, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { tournamentBadgeStatus } from '../../../../shared/tournament-status.mjs';
import { useBack } from '../../hooks/use-back';
import { useUrlParams } from '../../hooks/use-url-params';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { pageErrorMessage } from '../../lib/api';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import StatusPill from '../../components/shared/StatusPill';
import EntryForm from '../../components/entry/EntryForm';
import { tournamentApi, verificationApi } from '../../lib/api';
import { availableSlots, availableSlotsLabel } from '../../lib/slots';
import VerificationStatus from '../../components/verification/VerificationStatus';

// ── helpers ───────────────────────────────────────────────────────────────────

const STATUS_TONES = {
  draft: 'neutral', open: 'warning', closed: 'info',
  ongoing: 'success', completed: 'brand', postponed: 'neutral', cancelled: 'danger',
};

function fmt(iso, { includeTime = false } = {}) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric',
    ...(includeTime && { hour: 'numeric', minute: '2-digit', hour12: true }),
  }).format(new Date(iso));
}

function catLabel(c) {
  const g = { mens: "Men's", womens: "Women's", mixed: 'Mixed' }[c.gender] ?? c.gender;
  const t = c.type === 'singles' ? 'Singles' : 'Doubles';
  return `${g} ${t}`;
}

const PAGE_LIMIT = 20;
const LIST_PARAMS = { status: '', type: '', venue: '', page: 1 };

// ── Tournament detail page (named export) ─────────────────────────────────────

export function PlayerTournamentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const goBack = useBack('/player/tournaments');
  const [tournament, setTournament] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [entryCategory, setEntryCategory] = useState(null);
  const [verification, setVerification] = useState(null);
  const entryRef = useRef(null);

  useEffect(() => {
    if (entryCategory) entryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [entryCategory]);

  useEffect(() => {
    let active = true;
    verificationApi.status().then(({ data }) => { if (active) setVerification(data ?? null); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    tournamentApi.get(id)
      .then(res => { if (active) { setTournament(res?.data ?? null); setLoading(false); } })
      .catch(e => { if (active) { setError(pageErrorMessage(e)); setLoading(false); } });
    return () => { active = false; };
  }, [id]);

  if (loading) return <Page><p className="text-sm text-muted-foreground">Loading…</p></Page>;
  if (error) return <Page><p className="text-sm text-destructive">{error}</p></Page>;
  if (!tournament) return <Page><p className="text-sm text-muted-foreground">Tournament not found.</p></Page>;

  const t = tournament;
  const badgeStatus = tournamentBadgeStatus(t);
  const categories = t.categories ?? [];

  const startEntry = category => {
    setEntryCategory(category);
  };

  const closeEntry = () => {
    setEntryCategory(null);
  };

  return (
    <Page>
      <PageHeader title="Tournament details" />

      <Button variant="link" size="sm" className="w-fit h-auto p-0 text-brand-accent" onClick={goBack}>
        <ArrowLeft size={14} /> Back
      </Button>

      <Card className="border-0 bg-card shadow-sm">
        <CardContent className="space-y-5 sm:pt-6">
          {t.posterUrl && (
            <img src={t.posterUrl} alt="Tournament poster"
              className="w-full max-h-56 rounded-2xl object-cover" />
          )}

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="break-words font-display text-xl font-bold sm:text-2xl text-foreground">{t.name}</h2>
              {t.venue && <p className="mt-1 break-words text-sm text-muted-foreground">{t.venue}</p>}
            </div>
            <StatusPill tone={STATUS_TONES[badgeStatus]} className="shrink-0 capitalize">{badgeStatus}</StatusPill>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm [&_p]:break-words">
            {t.startsAt && (
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Event dates</p>
                <p className="text-foreground">
                  <time dateTime={t.startsAt}>{fmt(t.startsAt, { includeTime: true })}</time>
                  {t.endsAt && <> – <time dateTime={t.endsAt}>{fmt(t.endsAt, { includeTime: true })}</time></>}
                </p>
              </div>
            )}
            {t.registrationClosesAt && (
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Registration deadline</p>
                <p className="text-foreground"><time dateTime={t.registrationClosesAt}>{fmt(t.registrationClosesAt, { includeTime: true })}</time></p>
              </div>
            )}
            {(t.startsAt || t.registrationClosesAt) && (
              <p className="col-span-2 text-xs text-muted-foreground">All times in Manila</p>
            )}
            {t.perPlayerCategoryLimit && (
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Category limit</p>
                <p className="text-foreground">{t.perPlayerCategoryLimit} per player</p>
              </div>
            )}
            {t.jerseyOption && (
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Jersey option</p>
                <p className="text-foreground">Available</p>
              </div>
            )}
            {t.contactPerson?.name && (
              <div className="max-sm:col-span-2">
                <p className="text-xs font-medium uppercase text-muted-foreground">Contact</p>
                <p className="text-foreground">
                  {t.contactPerson.name}
                  {t.contactPerson.phone && ` · ${t.contactPerson.phone}`}
                  {t.contactPerson.email && ` · ${t.contactPerson.email}`}
                </p>
              </div>
            )}
          </div>

          {t.description && (
            <div>
              <p className="text-xs font-medium uppercase text-muted-foreground mb-1">About</p>
              <p className="text-sm text-foreground whitespace-pre-wrap">{t.description}</p>
            </div>
          )}

          {t.rules && (
            <div>
              <p className="text-xs font-medium uppercase text-muted-foreground mb-1">Rules</p>
              <p className="text-sm text-foreground whitespace-pre-wrap">{t.rules}</p>
            </div>
          )}

          <div className="flex flex-col divide-y divide-border rounded-lg border border-border sm:flex-row sm:flex-wrap sm:gap-4 sm:divide-y-0 sm:border-0 max-sm:[&>a]:flex max-sm:[&>a]:min-h-11 max-sm:[&>a]:items-center max-sm:[&>a]:justify-between max-sm:[&>a]:px-3">
            <Link to={`/player/tournaments/${t._id}/players`} className="text-sm font-medium text-brand-accent underline-offset-4 hover:underline">
              Official players <span aria-hidden="true">→</span>
            </Link>
            {t.schedulePublishedAt && <Link to={`/player/matches?tournament=${t._id}`} className="text-sm font-medium text-brand-accent underline-offset-4 hover:underline">
              Tournament schedule <span aria-hidden="true">→</span>
            </Link>}
            {t.sport === 'pickleball' && <Link to="/player/pickleball-rules" className="text-sm font-medium text-brand-accent underline-offset-4 hover:underline">
              Pickleball rules <span aria-hidden="true">→</span>
            </Link>}
          </div>

          {categories.length > 0 && (
            <div>
              <p className="text-xs font-medium uppercase text-muted-foreground mb-2">Categories</p>
              <ul className="grid gap-2 md:hidden">
                {categories.map(c => {
                  const remaining = c.slotsRemaining ?? c.slotLimit;
                  return (
                    <li key={c._id}>
                      <details className="group rounded-lg border border-border">
                        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg p-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                          <span className="min-w-0 flex-1">
                            <span className="block break-words font-medium text-foreground">{catLabel(c)}</span>
                            <span className="block break-words text-xs text-muted-foreground">{[c.ageGroup, c.levelLabel].filter(Boolean).join(' · ')}</span>
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="block font-semibold tabular-nums text-foreground">₱{c.entryFee?.toLocaleString()}</span>
                            <span className="block text-xs tabular-nums text-muted-foreground">{remaining} of {c.slotLimit} slots left</span>
                          </span>
                          <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                        </summary>
                        <div className="space-y-2.5 px-3 pb-3">
                          {c.drawStatus === 'locked'
                            ? <Link to={`/player/tournaments/${t._id}/draw?categoryId=${encodeURIComponent(c._id)}`} className="flex min-h-10 items-center text-sm font-medium text-brand-accent">Standings &amp; bracket</Link>
                            : <p className="text-xs text-muted-foreground">Draw not published</p>}
                          {c.status === 'cancelled'
                            ? <p className="rounded-lg bg-muted px-3 py-2 text-center text-xs font-medium text-muted-foreground">Cancelled</p>
                            : t.registrationOpen && remaining > 0
                              ? <Button className="w-full" onClick={() => startEntry(c)}>Enter</Button>
                              : <p className="rounded-lg bg-muted px-3 py-2 text-center text-xs font-medium text-muted-foreground">{remaining <= 0 ? 'Full' : 'Closed'}</p>}
                        </div>
                      </details>
                    </li>
                  );
                })}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[720px] text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="pb-2 pr-4 font-medium">Type</th>
                      <th className="pb-2 pr-4 font-medium">Gender</th>
                      <th className="pb-2 pr-4 font-medium">Age group</th>
                      <th className="pb-2 pr-4 font-medium">Level</th>
                      <th className="pb-2 pr-4 font-medium text-right">Entry fee</th>
                      <th className="pb-2 pr-4 font-medium text-right">Slots</th>
                      <th className="pb-2 pr-4 font-medium text-right">Draw</th>
                      <th className="pb-2 font-medium text-right">Entry</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categories.map(c => {
                      const remaining = availableSlots(c);
                      const canEnter = c.status !== 'cancelled' && t.registrationOpen && remaining > 0;
                      return (
                        <tr key={c._id} className="border-b border-border last:border-0">
                          <td className="py-2 pr-4 capitalize text-foreground">{c.type}</td>
                          <td className="py-2 pr-4 text-foreground">{catLabel(c)}</td>
                          <td className="py-2 pr-4 text-muted-foreground">{c.ageGroup || '—'}</td>
                          <td className="py-2 pr-4 text-muted-foreground">{c.levelLabel || '—'}</td>
                          <td className="py-2 pr-4 text-right text-foreground">₱{c.entryFee?.toLocaleString()}</td>
                          <td className="py-2 pr-4 text-right text-muted-foreground">{availableSlotsLabel(remaining)}</td>
                          <td className="py-2 pr-4 text-right">
                            {c.drawStatus === 'locked'
                              ? <Link to={`/player/tournaments/${t._id}/draw?categoryId=${encodeURIComponent(c._id)}`} className="text-sm font-medium text-brand-accent hover:underline">Standings &amp; bracket</Link>
                              : <span className="text-xs text-muted-foreground">Not published</span>}
                          </td>
                          <td className="py-2 text-right">
                            {c.status === 'cancelled'
                              ? <span className="text-xs text-muted-foreground">Cancelled</span>
                              : canEnter
                                ? <Button size="xs" className="bg-brand-accent text-white hover:bg-[#094d12]" onClick={() => startEntry(c)}>Enter</Button>
                                : <span className="text-xs text-muted-foreground">{remaining <= 0 ? 'Full' : 'Closed'}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {entryCategory && (
        <div ref={entryRef} className="scroll-mt-20">
        {verification && verification.status !== 'verified' ? (
          <Card className="border-brand-accent/30 bg-card shadow-sm">
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle className="font-display text-lg text-foreground">Enter {catLabel(entryCategory)}</CardTitle>
                </div>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Close entry form" onClick={closeEntry}><X size={16} /></Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <VerificationStatus status={verification.status} tournamentPlayerId={verification.tournamentPlayerId} />
                <p className="text-sm text-muted-foreground">
                  {verification.status === 'pending'
                    ? 'Your Tournament Player verification is pending review. The entry form is blocked until it is decided (usually within 24 hours).'
                    : verification.status === 'rejected'
                      ? `Your verification was rejected${verification.reasonLabel ? `: ${verification.reasonLabel}` : ''}. Complete your tournament profile again to resubmit.`
                      : 'Complete Tournament Player verification before entering tournaments.'}
                </p>
                <Button type="button" size="sm" variant="outline" onClick={() => navigate('/player/profile')}>Open tournament profile</Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <EntryForm
            key={entryCategory._id}
            tournament={tournament}
            category={entryCategory}
            onClose={closeEntry}
            onSubmitted={() => { closeEntry(); navigate('/player/entries'); }}
          />
        )
        }
        </div>
      )}
    </Page>
  );
}

// ── Tournament list page (default export) ─────────────────────────────────────

export default function TournamentsPage() {
  const [tournaments, setTournaments] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);

  // Filters live in the URL so Back from a tournament returns to the same list; the setters keep their names.
  const [{ status: statusFilter, type: typeFilter, venue: venueQuery, page }, setParams] = useUrlParams(LIST_PARAMS);
  const setStatusFilter = status => setParams({ status });
  const setTypeFilter = type => setParams({ type });
  const setVenueQuery = venue => setParams({ venue });
  const setPage = next => setParams(current => ({ page: typeof next === 'function' ? next(current.page) : next }));
  const [venueSearch, setVenueSearch] = useState(venueQuery);

  const debounceRef = useRef(null);

  function handleVenueChange(val) {
    setVenueSearch(val);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => { setVenueQuery(val); setPage(1); }, 400);
  }

  useEffect(() => {
    let active = true;
    const params = { page, limit: PAGE_LIMIT };
    if (statusFilter) params.status = statusFilter;
    if (typeFilter) params.type = typeFilter;
    if (venueQuery) params.venue = venueQuery;

    tournamentApi.list(params)
      .then(res => {
        if (!active) return;
        setTournaments(res?.data ?? []);
        setMeta(res?.meta ?? null);
        setLoading(false);
      })
      .catch(e => {
        if (!active) return;
        toast.error(e.message);
        setLoading(false);
      });
    return () => { active = false; };
  }, [statusFilter, typeFilter, venueQuery, page]);

  const totalPages = meta?.total ? Math.ceil(meta.total / PAGE_LIMIT) : 1;

  const statusChips = [
    { label: 'All', value: '' },
    { label: 'Open', value: 'open' },
    { label: 'Closed', value: 'closed' },
    { label: 'Ongoing', value: 'ongoing' },
    { label: 'Completed', value: 'completed' },
  ];

  const typeChips = [
    { label: 'All types', value: '' },
    { label: 'Singles', value: 'singles' },
    { label: 'Doubles', value: 'doubles' },
  ];

  return (
    <Page>
      <PageHeader
        title="Tournaments"
        description="Browse badminton events and find your next competition."
      />

      <div className="space-y-3">
        <div className="-mx-1 flex gap-2 overflow-x-auto p-1 [scrollbar-width:none] sm:flex-wrap">
          {statusChips.map(c => (
            <button type="button" key={c.value} aria-pressed={statusFilter === c.value} onClick={() => { setStatusFilter(c.value); setPage(1); }}
              className={`shrink-0 cursor-pointer whitespace-nowrap inline-flex min-h-10 items-center rounded-full sm:min-h-9 px-3 py-2 text-xs font-semibold transition-colors ${
                statusFilter === c.value ? 'bg-brand-accent text-white' : 'bg-muted text-muted-foreground hover:bg-muted/70'
              }`}>{c.label}</button>
          ))}
        </div>
        <div className="-mx-1 flex gap-2 overflow-x-auto p-1 [scrollbar-width:none] sm:flex-wrap">
          {typeChips.map(c => (
            <button type="button" key={c.value} aria-pressed={typeFilter === c.value} onClick={() => { setTypeFilter(c.value); setPage(1); }}
              className={`shrink-0 cursor-pointer whitespace-nowrap inline-flex min-h-10 items-center rounded-full sm:min-h-9 px-3 py-2 text-xs font-semibold transition-colors ${
                typeFilter === c.value ? 'bg-brand-accent text-white' : 'bg-muted text-muted-foreground hover:bg-muted/70'
              }`}>{c.label}</button>
          ))}
        </div>
        <Input
          placeholder="Search by venue…"
          value={venueSearch}
          onChange={e => handleVenueChange(e.target.value)}
          className="sm:max-w-sm"
        />
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : tournaments.length === 0 ? (
        <Card className="border-0 bg-card shadow-sm">
          <CardContent className="py-12 text-center">
            <p className="text-sm text-muted-foreground">No tournaments found.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {tournaments.map(t => {
            const cats = t.categories ?? [];
            const badgeStatus = tournamentBadgeStatus(t);
            return (
              <Card key={t._id} className="border-0 bg-card shadow-sm">
                {t.posterUrl && (
                  <img src={t.posterUrl} alt="" className="w-full h-32 object-cover rounded-t-2xl" />
                )}
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <CardTitle className="min-w-0 break-words font-display text-lg text-foreground">{t.name}</CardTitle>
                    <StatusPill tone={STATUS_TONES[badgeStatus]} className="shrink-0 capitalize">{badgeStatus}</StatusPill>
                  </div>
                  {t.venue && <CardDescription className="break-words">{t.venue}</CardDescription>}
                </CardHeader>
                <CardContent className="space-y-3">
                  {t.startsAt && (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      <CalendarDays size={15} />
                      {fmt(t.startsAt)}{t.endsAt ? ` – ${fmt(t.endsAt)}` : ''}
                    </p>
                  )}
                  {cats.length > 0 && (
                    <p className="break-words text-xs text-muted-foreground">
                      {cats.map(c => `${catLabel(c)} · ₱${c.entryFee?.toLocaleString()}`).join(' | ')}
                    </p>
                  )}
                  {t.registrationClosesAt && (
                    <p className="text-xs text-muted-foreground">
                      Reg. closes {fmt(t.registrationClosesAt)}
                    </p>
                  )}
                  <div className="border-t border-border pt-3">
                    <Button variant="link" size="sm" nativeButton={false} render={<Link to={`/player/tournaments/${t._id}`} />}
                      className="h-auto p-0 text-brand-accent max-sm:min-h-10 max-sm:w-full max-sm:justify-between">
                      View details →
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <Pager
          page={page - 1}
          pageCount={totalPages}
          label={`Page ${page} of ${totalPages}`}
          onPrev={() => setPage(p => Math.max(1, p - 1))}
          onNext={() => setPage(p => Math.min(totalPages, p + 1))}
        />
      )}
    </Page>
  );
}
