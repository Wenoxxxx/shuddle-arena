import { ArrowLeft, CalendarDays } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import StatusPill from '../../components/shared/StatusPill';
import { tournamentApi } from '../../lib/api';

// ── helpers ───────────────────────────────────────────────────────────────────

const STATUS_TONES = {
  draft: 'neutral', open: 'warning', closed: 'info',
  ongoing: 'success', completed: 'brand', postponed: 'neutral', cancelled: 'danger',
};

function fmt(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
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

  useEffect(() => {
    setLoading(true);
    tournamentApi.get(id)
      .then(res => { setTournament(res?.data ?? null); setLoading(false); })
      .catch(e => { setError(e.message); setLoading(false); });
  }, [id]);

  if (loading) return <Page><p className="text-sm text-muted-foreground">Loading…</p></Page>;
  if (error) return <Page><p className="text-sm text-destructive">{error}</p></Page>;
  if (!tournament) return <Page><p className="text-sm text-muted-foreground">Tournament not found.</p></Page>;

  const t = tournament;
  const categories = t.categories ?? [];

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
            <div>
              <h2 className="font-display text-2xl font-bold text-foreground">{t.name}</h2>
              {t.venue && <p className="mt-1 text-sm text-muted-foreground">{t.venue}</p>}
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

          {categories.length > 0 && (
            <div>
              <p className="text-xs font-medium uppercase text-muted-foreground mb-2">Categories</p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="pb-2 pr-4 font-medium">Type</th>
                      <th className="pb-2 pr-4 font-medium">Gender</th>
                      <th className="pb-2 pr-4 font-medium">Age group</th>
                      <th className="pb-2 pr-4 font-medium">Level</th>
                      <th className="pb-2 pr-4 font-medium text-right">Entry fee</th>
                      <th className="pb-2 font-medium text-right">Slots</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categories.map(c => (
                      <tr key={c._id} className="border-b border-border last:border-0">
                        <td className="py-2 pr-4 capitalize text-foreground">{c.type}</td>
                        <td className="py-2 pr-4 text-foreground">{catLabel(c)}</td>
                        <td className="py-2 pr-4 text-muted-foreground">{c.ageGroup || '—'}</td>
                        <td className="py-2 pr-4 text-muted-foreground">{c.levelLabel || '—'}</td>
                        <td className="py-2 pr-4 text-right text-foreground">₱{c.entryFee?.toLocaleString()}</td>
                        <td className="py-2 text-right text-muted-foreground">{c.slotLimit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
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
    setLoading(true);
    const params = { page, limit: PAGE_LIMIT };
    if (statusFilter) params.status = statusFilter;
    if (typeFilter) params.type = typeFilter;
    if (venueQuery) params.venue = venueQuery;

    tournamentApi.list(params)
      .then(res => {
        setTournaments(res?.data ?? []);
        setMeta(res?.meta ?? null);
        setLoading(false);
      })
      .catch(e => {
        toast.error(e.message);
        setLoading(false);
      });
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
                    <CardTitle className="font-display text-lg text-foreground">{t.name}</CardTitle>
                    <StatusPill tone={STATUS_TONES[t.status]} className="shrink-0 capitalize">{t.status}</StatusPill>
                  </div>
                  {t.venue && <CardDescription>{t.venue}</CardDescription>}
                </CardHeader>
                <CardContent className="space-y-3">
                  {t.startsAt && (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      <CalendarDays size={15} />
                      {fmt(t.startsAt)}{t.endsAt ? ` – ${fmt(t.endsAt)}` : ''}
                    </p>
                  )}
                  {cats.length > 0 && (
                    <p className="text-xs text-muted-foreground">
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
          onPrev={() => setPage(p => Math.max(1, p - 1))}
          onNext={() => setPage(p => Math.min(totalPages, p + 1))}
        />
      )}
    </Page>
  );
}
