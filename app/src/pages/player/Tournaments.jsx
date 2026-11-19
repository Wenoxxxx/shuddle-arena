import InitialsAvatar from '../../components/profile/InitialsAvatar';
import { playerName } from '../../../../shared/player-name.mjs';
import { ArrowLeft, CalendarDays, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import StatusPill from '../../components/shared/StatusPill';
import { entryApi, profileApi, tournamentApi } from '../../lib/api';

// ── helpers ───────────────────────────────────────────────────────────────────

const STATUS_TONES = {
  draft: 'neutral', open: 'warning', closed: 'info',
  ongoing: 'success', completed: 'brand', postponed: 'neutral', cancelled: 'danger',
};

function fmt(iso) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));
}

function catLabel(c) {
  const g = { mens: "Men's", womens: "Women's", mixed: 'Mixed' }[c.gender] ?? c.gender;
  const t = c.type === 'singles' ? 'Singles' : 'Doubles';
  return `${g} ${t}`;
}

const PAGE_LIMIT = 20;

// ── Tournament detail page (named export) ─────────────────────────────────────

export function PlayerTournamentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [tournament, setTournament] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [entryCategory, setEntryCategory] = useState(null);
  const [teamName, setTeamName] = useState('');
  const [partnerQuery, setPartnerQuery] = useState('');
  const [partnerResults, setPartnerResults] = useState([]);
  const [partner, setPartner] = useState(null);
  const [managedPlayers, setManagedPlayers] = useState([]);
  const [registerAs, setRegisterAs] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let active = true;
    tournamentApi.get(id)
      .then(res => { if (active) { setTournament(res?.data ?? null); setLoading(false); } })
      .catch(e => { if (active) { setError(e.message); setLoading(false); } });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    let active = true;
    profileApi.managedPlayers()
      .then(({ data }) => { if (active) setManagedPlayers(data ?? []); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (entryCategory?.type !== 'doubles' || partnerQuery.trim().length < 2) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      entryApi.partnerSearch(partnerQuery.trim())
        .then(({ data }) => { if (active) setPartnerResults(data ?? []); })
        .catch(failure => { if (active) toast.error(failure.message); });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [entryCategory, partnerQuery]);

  if (loading) return <Page><p className="text-sm text-muted-foreground">Loading…</p></Page>;
  if (error) return <Page><p className="text-sm text-destructive">{error}</p></Page>;
  if (!tournament) return <Page><p className="text-sm text-muted-foreground">Tournament not found.</p></Page>;

  const t = tournament;
  const categories = t.categories ?? [];

  const startEntry = category => {
    setEntryCategory(category);
    setTeamName('');
    setPartner(null);
    setPartnerQuery('');
    setPartnerResults([]);
    setRegisterAs('');
    setFormError('');
  };

  const closeEntry = () => {
    setEntryCategory(null);
    setFormError('');
  };

  const submitEntry = async event => {
    event.preventDefault();
    setFormError('');
    if (entryCategory.type === 'doubles' && !partner) {
      setFormError('Select a partner account for doubles.');
      return;
    }
    if (entryCategory.type === 'doubles' && partner?.managed && partner?.ownedByMe
      && !window.confirm(`Register your managed player ${partner.name} as your doubles partner? No invite is needed.`)) return;
    setSubmitting(true);
    try {
      await entryApi.create(t._id, {
        categoryId: entryCategory._id,
        ...(registerAs ? { playerId: registerAs } : {}),
        ...(teamName.trim() ? { teamName: teamName.trim() } : {}),
        ...(entryCategory.type === 'doubles' ? { partnerId: partner.id } : {}),
      });
      const noInvite = entryCategory.type === 'doubles' && partner?.managed && partner?.ownedByMe;
      toast.success(entryCategory.type === 'doubles' && !noInvite ? 'Invite sent to your partner' : 'Entry submitted for review');
      navigate('/player/entries');
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Page>
      <PageHeader eyebrow="Compete" title="Tournament details" />

      <Button variant="link" size="sm" className="w-fit h-auto p-0 text-brand-accent" onClick={() => navigate(-1)}>
        <ArrowLeft size={14} /> Back
      </Button>

      <Card className="border-0 bg-card shadow-sm">
        <CardContent className="pt-6 space-y-5">
          {t.posterUrl && (
            <img src={t.posterUrl} alt="Tournament poster"
              className="w-full max-h-56 rounded-2xl object-cover" />
          )}

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="break-words font-display text-2xl font-bold text-foreground">{t.name}</h2>
              {t.venue && <p className="mt-1 break-words text-sm text-muted-foreground">{t.venue}</p>}
            </div>
            <StatusPill tone={STATUS_TONES[t.status]} className="shrink-0 capitalize">{t.status}</StatusPill>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 text-sm">
            {t.startsAt && (
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Event dates</p>
                <p className="text-foreground">{fmt(t.startsAt)} – {fmt(t.endsAt)}</p>
              </div>
            )}
            {t.registrationClosesAt && (
              <div>
                <p className="text-xs font-medium uppercase text-muted-foreground">Registration deadline</p>
                <p className="text-foreground">{fmt(t.registrationClosesAt)}</p>
              </div>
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
              <div>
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

          <div>
            <Link to={`/player/tournaments/${t._id}/players`} className="text-sm font-medium text-brand-accent underline-offset-4 hover:underline">
              Official players →
            </Link>
            {t.schedulePublishedAt && <Link to={`/player/tournaments/${t._id}/schedule`} className="ml-4 text-sm font-medium text-brand-accent underline-offset-4 hover:underline">
              Tournament schedule →
            </Link>}
          </div>

          {categories.length > 0 && (
            <div>
              <p className="text-xs font-medium uppercase text-muted-foreground mb-2">Categories</p>
              <div className="overflow-x-auto">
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
                      const remaining = c.slotsRemaining ?? c.slotLimit;
                      const canEnter = t.registrationOpen && remaining > 0;
                      return (
                        <tr key={c._id} className="border-b border-border last:border-0">
                          <td className="py-2 pr-4 capitalize text-foreground">{c.type}</td>
                          <td className="py-2 pr-4 text-foreground">{catLabel(c)}</td>
                          <td className="py-2 pr-4 text-muted-foreground">{c.ageGroup || '—'}</td>
                          <td className="py-2 pr-4 text-muted-foreground">{c.levelLabel || '—'}</td>
                          <td className="py-2 pr-4 text-right text-foreground">₱{c.entryFee?.toLocaleString()}</td>
                          <td className="py-2 pr-4 text-right text-muted-foreground">{remaining} / {c.slotLimit}</td>
                          <td className="py-2 pr-4 text-right">
                            {c.drawStatus === 'locked'
                              ? <Link to={`/player/tournaments/${t._id}/draw?categoryId=${encodeURIComponent(c._id)}`} className="text-sm font-medium text-brand-accent hover:underline">Standings &amp; bracket</Link>
                              : <span className="text-xs text-muted-foreground">Not published</span>}
                          </td>
                          <td className="py-2 text-right">
                            {canEnter
                              ? <Button size="xs" className="bg-brand-accent text-white hover:bg-[#094d12]" onClick={() => startEntry(c)}>Enter</Button>
                              : <span className="text-xs text-muted-foreground">{!t.registrationOpen ? 'Closed' : 'Full'}</span>}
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
        <Card className="border-brand-accent/30 bg-card shadow-sm">
          <CardHeader>
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle className="font-display text-lg text-foreground">Enter {catLabel(entryCategory)}</CardTitle>
                <CardDescription>Your profile, eligibility, and required documents are checked before submission.</CardDescription>
              </div>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Close entry form" onClick={closeEntry}><X size={16} /></Button>
            </div>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={submitEntry}>
              {managedPlayers.length > 0 && (
                <Label className="grid gap-1.5 text-sm font-medium text-foreground">
                  Register as
                  <select className="h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm"
                    value={registerAs} onChange={event => { setRegisterAs(event.target.value); setPartner(null); }}>
                    <option value="">Me</option>
                    {managedPlayers.map(player => (
                      <option key={player.id} value={player.id}>
                        {playerName(player.profile)} ({player.relationship})
                      </option>
                    ))}
                  </select>
                </Label>
              )}
              <Label className="grid gap-1.5 text-sm font-medium text-foreground">
                Team or club (optional)
                <Input value={teamName} onChange={event => setTeamName(event.target.value)} placeholder="Defaults to your profile team" maxLength={120} />
              </Label>

              {entryCategory.type === 'doubles' && (
                <div className="space-y-2">
                  <Label className="grid gap-1.5 text-sm font-medium text-foreground">
                    Partner
                    {partner ? (
                      <span className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 p-3 text-sm font-normal">
                        <span className="flex items-center gap-2"><InitialsAvatar name={partner.name} profile={partner} /> {partner.name}</span>
                        <Button type="button" variant="ghost" size="xs" onClick={() => { setPartner(null); setPartnerQuery(''); }}>Change</Button>
                      </span>
                    ) : (
                      <span className="relative">
                        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
                        <Input className="pl-10" value={partnerQuery} onChange={event => setPartnerQuery(event.target.value)} placeholder="Search a player by name" />
                      </span>
                    )}
                  </Label>
                  {!partner && partnerQuery.trim().length >= 2 && (
                    <div className="overflow-hidden rounded-lg border border-border">
                      {partnerResults.length === 0
                        ? <p className="p-3 text-sm text-muted-foreground">No player accounts found.</p>
                        : partnerResults.map(player => (
                          <button key={player.id} type="button" className="flex w-full items-center justify-between gap-3 border-b border-border p-3 text-left text-sm last:border-0 hover:bg-muted/40" onClick={() => { setPartner(player); setPartnerResults([]); }}>
                            <span className="flex min-w-0 items-center gap-2"><InitialsAvatar name={player.name} profile={player} /> <span className="truncate">{player.name}</span></span>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {player.managed
                                ? `${player.ownedByMe ? 'Your managed player' : 'Managed player'}${player.age != null ? ` · ${player.age}` : ''}`
                                : `ID ${player.idStatus}`}
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {partner?.managed && partner?.ownedByMe
                      ? 'This is your managed player. No invite is needed; confirm and continue.'
                      : 'Your partner must accept the invite from My entries before the entry goes to review.'}
                  </p>
                </div>
              )}

              {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}

              <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                <Button type="submit" size="sm" className="bg-brand-accent text-white hover:bg-[#094d12]" disabled={submitting}>
                  {submitting ? 'Submitting…' : entryCategory.type === 'doubles' && !(partner?.managed && partner?.ownedByMe) ? 'Send partner invite' : 'Submit entry'}
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={submitting} onClick={closeEntry}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </Page>
  );
}

// ── Tournament list page (default export) ─────────────────────────────────────

export default function TournamentsPage() {
  const [tournaments, setTournaments] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [venueSearch, setVenueSearch] = useState('');
  const [venueQuery, setVenueQuery] = useState('');
  const [page, setPage] = useState(1);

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
        eyebrow="Compete"
        title="Tournaments"
        description="Browse badminton events and find your next competition."
      />

      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {statusChips.map(c => (
            <span key={c.value} onClick={() => { setStatusFilter(c.value); setPage(1); }}
              className={`shrink-0 cursor-pointer whitespace-nowrap inline-flex min-h-9 items-center rounded-full px-3 py-2 text-xs font-semibold transition-colors ${
                statusFilter === c.value ? 'bg-brand-accent text-white' : 'bg-muted text-muted-foreground hover:bg-muted/70'
              }`}>{c.label}</span>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {typeChips.map(c => (
            <span key={c.value} onClick={() => { setTypeFilter(c.value); setPage(1); }}
              className={`shrink-0 cursor-pointer whitespace-nowrap inline-flex min-h-9 items-center rounded-full px-3 py-2 text-xs font-semibold transition-colors ${
                typeFilter === c.value ? 'bg-brand-accent text-white' : 'bg-muted text-muted-foreground hover:bg-muted/70'
              }`}>{c.label}</span>
          ))}
        </div>
        <Input
          placeholder="Search by venue…"
          value={venueSearch}
          onChange={e => handleVenueChange(e.target.value)}
          className="max-w-sm"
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
            return (
              <Card key={t._id} className="border-0 bg-card shadow-sm">
                {t.posterUrl && (
                  <img src={t.posterUrl} alt="" className="w-full h-32 object-cover rounded-t-2xl" />
                )}
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <CardTitle className="min-w-0 break-words font-display text-lg text-foreground">{t.name}</CardTitle>
                    <StatusPill tone={STATUS_TONES[t.status]} className="shrink-0 capitalize">{t.status}</StatusPill>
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
                    <Link to={`/player/tournaments/${t._id}`}>
                      <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent">
                        View details →
                      </Button>
                    </Link>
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
