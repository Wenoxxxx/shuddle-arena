import StageFormats from './StageFormats';
import { initialFormats } from '../../lib/category-formats';
import { formatOptionsFor, initialFormatsFor, isEliminationOnly, sportLabel, sportOf } from '../../lib/sports';
import { useAuth } from '../../app/auth';
import { ArrowLeft, CalendarDays, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import { Input } from '../../components/ui/input';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import StatusPill from '../../components/shared/StatusPill';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import FilterChips from '../../components/shared/FilterChips';
import { registrationApi, tournamentApi } from '../../lib/api';
import { useCurrentTournament } from '../../app/current-tournament';
import { useEditLock } from '../../hooks/use-edit-lock';
import EditLockNotice from '../../components/shared/EditLockNotice';
import OrganizerSportPicker from '../../components/shared/OrganizerSportPicker';
import SchedulingSettings from './SchedulingSettings';
import ResultsPanel from './ResultsPanel';
import TournamentStatusActions from './TournamentStatusActions';
import TournamentAudit from './TournamentAudit';
import TournamentEditionPicker from './TournamentEditionPicker';
import { manilaDateInput, manilaDateTimeInput, manilaDateTimeToIso, manilaDateToIso } from '../../lib/manila-time';
import {
  CONFIRMED_STATUSES, ENTRY_STATUS_TONES, PAYMENT_TONES,
  categoryLabel, entryName, statusLabel,
} from '../../lib/registrations';

// ── helpers ──────────────────────────────────────────────────────────────────

const STATUS_TONES = {
  draft: 'neutral', open: 'warning', closed: 'info',
  ongoing: 'success', completed: 'brand', postponed: 'neutral', cancelled: 'danger',
};

const PUBLISH_REQUIRED = ['name', 'venue', 'startsAt', 'endsAt', 'registrationOpensAt', 'registrationClosesAt'];
const ENTRIES_PAGE_SIZE = 10;
const LIST_PAGE_SIZE = 10;

function fmt(iso) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));
}

function canPublish(t) {
  return t.status === 'draft' && PUBLISH_REQUIRED.every(f => t[f]);
}

// ── empty form state ──────────────────────────────────────────────────────────

/** ISO timestamp to the value a datetime-local input expects in Asia/Manila. */
function toLocalInput(iso) {
  return manilaDateTimeInput(iso);
}

function emptyForm(sport = 'badminton') {
  return {
    name: '', venue: '', description: '', rules: '',
    sport, rallyScoring: false, timeoutsPerGame: '2',
    startsAtDate: '', startsAtTime: '',
    endsAtDate: '', endsAtTime: '',
    registrationOpensAtDate: '', registrationOpensAtTime: '',
    registrationClosesAtDate: '', registrationClosesAtTime: '',
    perPlayerCategoryLimit: '', jerseyOption: false, posterUrl: '',
    contactPersonName: '', contactPersonPhone: '', contactPersonEmail: '',
    paymentGcashQrUrl: '', paymentBankDetails: '', paymentRefundPolicyText: '',
    paymentPaymentDeadlineDate: '', paymentReminderLeadHours: '',
  };
}

function tournamentToForm(t) {
  const toDate = manilaDateInput;
  const toTime = iso => iso ? manilaDateTimeInput(iso).slice(11, 16) : '';
  return {
    name: t.name ?? '',
    sport: sportOf(t),
    rallyScoring: t.pickleballRules?.rallyScoring ?? false,
    timeoutsPerGame: String(t.pickleballRules?.timeoutsPerGame ?? 2),
    venue: t.venue ?? '',
    description: t.description ?? '',
    rules: t.rules ?? '',
    startsAtDate: toDate(t.startsAt),
    startsAtTime: toTime(t.startsAt),
    endsAtDate: toDate(t.endsAt),
    endsAtTime: toTime(t.endsAt),
    registrationOpensAtDate: toDate(t.registrationOpensAt),
    registrationOpensAtTime: toTime(t.registrationOpensAt),
    registrationClosesAtDate: toDate(t.registrationClosesAt),
    registrationClosesAtTime: toTime(t.registrationClosesAt),
    perPlayerCategoryLimit: t.perPlayerCategoryLimit ?? '',
    jerseyOption: t.jerseyOption ?? false,
    posterUrl: t.posterUrl ?? '',
    contactPersonName: t.contactPerson?.name ?? '',
    contactPersonPhone: t.contactPerson?.phone ?? '',
    contactPersonEmail: t.contactPerson?.email ?? '',
    paymentGcashQrUrl: t.payment?.gcashQrUrl ?? '',
    paymentBankDetails: t.payment?.bankDetails ?? '',
    paymentRefundPolicyText: t.payment?.refundPolicyText ?? '',
    paymentPaymentDeadlineDate: toDate(t.payment?.paymentDeadline),
    paymentReminderLeadHours: t.payment?.reminderLeadHours ? String(t.payment.reminderLeadHours) : '',
  };
}

function formToBody(f) {
  const toIso = (d, t) => d ? manilaDateTimeToIso(`${d}T${t || '00:00'}`) : undefined;
  const contactPerson = {
    name: f.contactPersonName || undefined,
    phone: f.contactPersonPhone || undefined,
    email: f.contactPersonEmail || undefined,
  };
  const payment = {
    gcashQrUrl: f.paymentGcashQrUrl || undefined,
    bankDetails: f.paymentBankDetails || undefined,
    refundPolicyText: f.paymentRefundPolicyText || undefined,
    paymentDeadline: manilaDateToIso(f.paymentPaymentDeadlineDate),
    reminderLeadHours: f.paymentReminderLeadHours ? Number(f.paymentReminderLeadHours) : undefined,
  };
  return {
    name: f.name || undefined,
    ...(f.sport === 'pickleball' ? { pickleballRules: { rallyScoring: f.rallyScoring, timeoutsPerGame: Number(f.timeoutsPerGame) } } : {}),
    venue: f.venue || undefined,
    description: f.description || undefined,
    rules: f.rules || undefined,
    startsAt: toIso(f.startsAtDate, f.startsAtTime),
    endsAt: toIso(f.endsAtDate, f.endsAtTime),
    registrationOpensAt: toIso(f.registrationOpensAtDate, f.registrationOpensAtTime),
    registrationClosesAt: toIso(f.registrationClosesAtDate, f.registrationClosesAtTime),
    perPlayerCategoryLimit: f.perPlayerCategoryLimit ? Number(f.perPlayerCategoryLimit) : undefined,
    jerseyOption: f.jerseyOption,
    posterUrl: f.posterUrl || undefined,
    ...(Object.values(contactPerson).some(Boolean) ? { contactPerson } : {}),
    ...(Object.values(payment).some(Boolean) ? { payment } : {}),
  };
}

// ── empty category form ───────────────────────────────────────────────────────

function emptyCatForm(sport) {
  return {
    stageFormats: initialFormatsFor(sport),
    type: 'singles', gender: 'mens', entryFee: '', slotLimit: '',
    format: 'single_elimination', numGroups: '', groupSize: '',
    qualifyPerGroup: '1', knockoutStartAt: 'quarterfinals',
    ageGroup: '', levelLabel: '', requiresBirthCert: false, citySeparation: false,
  };
}

function catToForm(c) {
  return {
    stageFormats: c.stageFormats, scoringLockReason:c.scoringLockReason, drawStatus:c.drawStatus,
    type: c.type ?? 'singles',
    gender: c.gender ?? 'mens',
    entryFee: c.entryFee ?? '',
    slotLimit: c.slotLimit ?? '',
    format: c.format ?? 'single_elimination',
    numGroups: c.numGroups ?? '',
    groupSize: c.groupSize ?? '',
    qualifyPerGroup: String(c.qualifyPerGroup ?? '1'),
    knockoutStartAt: c.knockoutStartAt ?? 'quarterfinals',
    ageGroup: c.ageGroup ?? '',
    levelLabel: c.levelLabel ?? '',
    requiresBirthCert: c.requiresBirthCert ?? false,
    citySeparation: c.citySeparation ?? false,
  };
}

function catFormToBody(f) {
  const body = {
    stageFormats: f.stageFormats ?? initialFormats,
    type: f.type,
    gender: f.gender,
    entryFee: Number(f.entryFee),
    slotLimit: Number(f.slotLimit),
    format: f.format,
    ageGroup: f.ageGroup || undefined,
    levelLabel: f.levelLabel || undefined,
    requiresBirthCert: f.requiresBirthCert,
    citySeparation: f.citySeparation,
  };
  if (f.format === 'group_then_knockout') {
    body.numGroups = f.numGroups ? Number(f.numGroups) : undefined;
    body.groupSize = f.groupSize ? Number(f.groupSize) : undefined;
    body.qualifyPerGroup = Number(f.qualifyPerGroup);
    body.knockoutStartAt = f.knockoutStartAt;
  }
  return body;
}

function catLabel(c) {
  const g = { mens: "Men's", womens: "Women's", mixed: 'Mixed' }[c.gender] ?? c.gender;
  const t = c.type === 'singles' ? 'Singles' : 'Doubles';
  return `${g} ${t}`;
}

// ── sub-components ────────────────────────────────────────────────────────────

function Field({ label, children }) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium text-foreground">{label}</label>
      {children}
    </div>
  );
}

function SectionTitle({ children }) {
  return <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{children}</p>;
}

// ── category form ─────────────────────────────────────────────────────────────

function CategoryForm({ tournamentId, categoryId, initial, onSave, onCancel, saving, lock, note, sport }) {
  const [f, setF] = useState(initial ?? emptyCatForm(sport));
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-muted/20 p-4">
      <EditLockNotice lock={lock} />
      <StageFormats tournamentId={tournamentId} categoryId={categoryId} value={f.stageFormats} reason={initial?.scoringLockReason} sport={sport} change={v => set("stageFormats",v)} />
      {note && <p className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-muted-foreground">{note}</p>}
      <fieldset disabled={initial?.drawStatus === "locked"} className="grid gap-3 sm:grid-cols-2">
        <Field label="Type">
          <FormSelect value={f.type} onValueChange={v => set('type', v)}
            options={[{ value: 'singles', label: 'Singles' }, { value: 'doubles', label: 'Doubles' }]} />
        </Field>
        <Field label="Gender">
          <FormSelect value={f.gender} onValueChange={v => set('gender', v)}
            options={[{ value: 'mens', label: "Men's" }, { value: 'womens', label: "Women's" }, { value: 'mixed', label: 'Mixed' }]} />
        </Field>
        <Field label="Entry fee (₱)">
          <Input type="number" min="0" value={f.entryFee} onChange={e => set('entryFee', e.target.value)} placeholder="500" />
        </Field>
        <Field label="Slot limit">
          <Input type="number" min="2" value={f.slotLimit} onChange={e => set('slotLimit', e.target.value)} placeholder="32" />
        </Field>
        <Field label="Format">
          <FormSelect value={f.format} onValueChange={v => set('format', v)}
            options={formatOptionsFor(sport)} />
        </Field>
        {!isEliminationOnly(f.format) && (<>
          {f.format === 'group_then_knockout' && (<>
            <Field label="No. of brackets">
              <Input type="number" min="2" value={f.numGroups} onChange={e => set('numGroups', e.target.value)} placeholder="4" />
            </Field>
            <Field label="Bracket size">
              <Input type="number" min="2" value={f.groupSize} onChange={e => set('groupSize', e.target.value)} placeholder="4" />
            </Field>
            <Field label="Qualify per bracket">
              <FormSelect value={f.qualifyPerGroup} onValueChange={v => set('qualifyPerGroup', v)}
                options={[{ value: '1', label: 'Top 1' }, { value: '2', label: 'Top 2' }]} />
            </Field>
            <Field label="Knockout starts at">
              <FormSelect value={f.knockoutStartAt} onValueChange={v => set('knockoutStartAt', v)}
                options={[
                  { value: 'round_of_16', label: 'Round of 16' },
                  { value: 'quarterfinals', label: 'Quarterfinals' },
                  { value: 'semis', label: 'Semifinals' },
                  { value: 'final', label: 'Final' },
                ]} />
            </Field>
          </>)}
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" checked={f.citySeparation} onChange={e => set('citySeparation', e.target.checked)} />
            Prefer different cities in brackets
          </label>
        </>)}
        <Field label="Age group (optional)">
          <Input value={f.ageGroup} onChange={e => set('ageGroup', e.target.value)} placeholder="U-18, 35+…" />
        </Field>
        <Field label="Level (optional)">
          <Input value={f.levelLabel} onChange={e => set('levelLabel', e.target.value)} placeholder="Open, Intermediate…" />
        </Field>
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" disabled={initial?.drawStatus === "locked"} checked={f.requiresBirthCert} onChange={e => set('requiresBirthCert', e.target.checked)} />
        Requires birth certificate
      </label>
      <div className="flex gap-2">
        <Button size="sm" className="bg-brand-accent text-white hover:bg-[#094d12]" disabled={saving || lock?.canEdit === false}
          onClick={() => onSave(catFormToBody(f))}>
          {saving ? 'Saving…' : 'Save category'}
        </Button>
        <Button size="sm" variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

// ── categories panel ──────────────────────────────────────────────────────────

// Mirrors the server: published tournaments can still edit categories until play starts.
const CATEGORY_EDITABLE_STATUSES = ['draft', 'open', 'closed', 'postponed'];

function CategoriesPanel({ tournamentId, isDraft, canEdit, sport }) {
  const [cats, setCats] = useState(null);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const categoryLock = useEditLock('category', editingId);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await tournamentApi.categories(tournamentId);
      setCats(res?.data ?? []);
    } catch (e) {
      toast.error(e.message);
    }
  }, [tournamentId]);

  useEffect(() => {
    let active = true;
    tournamentApi.categories(tournamentId)
      .then(res => { if (active) setCats(res?.data ?? []); })
      .catch(e => { if (active) toast.error(e.message); });
    return () => { active = false; };
  }, [tournamentId]);

  async function handleAdd(body) {
    setSaving(true);
    try {
      await tournamentApi.addCategory(tournamentId, body);
      toast.success('Category added');
      setAdding(false);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally { setSaving(false); }
  }

  async function handleEdit(catId, body) {
    setSaving(true);
    try {
      const res = await tournamentApi.updateCategory(tournamentId, catId, body);
      if (res?.meta?.regenerateDraw) toast.warning('Category updated. Regenerate its draft draw so the bracket uses the new settings.');
      else toast.success('Category updated');
      setEditingId(null);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally { setSaving(false); }
  }

  async function handleDelete(catId) {
    if (!window.confirm('Remove this category?')) return;
    try {
      await tournamentApi.deleteCategory(tournamentId, catId);
      toast.success('Category removed');
      load();
    } catch (e) {
      toast.error(e.message);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <SectionTitle>Categories</SectionTitle>
        {isDraft && !adding && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            <Plus size={14} /> Add category
          </Button>
        )}
      </div>
      {adding && <CategoryForm sport={sport} onSave={handleAdd} onCancel={() => setAdding(false)} saving={saving} />}
      {cats === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : cats.length === 0 ? (
        <p className="text-sm text-muted-foreground">No categories yet.</p>
      ) : (
        <div className="space-y-2">
          {cats.map(c => (
            editingId === c._id ? (
              <CategoryForm tournamentId={tournamentId} categoryId={c._id} key={c._id} initial={catToForm(c)} sport={sport}
                onSave={body => handleEdit(c._id, c.drawStatus === 'locked' ? { stageFormats:body.stageFormats } : body)}
                onCancel={() => setEditingId(null)} saving={saving} lock={categoryLock}
                note={isDraft ? null : 'This tournament is published. Type, gender, age group and the birth-certificate rule cannot change once players have entered. The slot limit cannot go below the slots already taken. A new entry fee applies only to new entries.'} />
            ) : (
              <div key={c._id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/10 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-foreground">{catLabel(c)}</p>
                  <p className="text-xs text-muted-foreground">
                    ₱{c.entryFee?.toLocaleString()} · {c.slotLimit} slots · {c.format?.replace(/_/g, ' ')}
                    {c.ageGroup && ` · ${c.ageGroup}`}
                    {c.levelLabel && ` · ${c.levelLabel}`}
                  </p>
                </div>
                {c.drawStatus === 'locked' ? (
                  c.scoringLockReason ? <span className="text-xs">{c.scoringLockReason}</span> : <Button variant="link" onClick={() => setEditingId(c._id)}>Edit scoring</Button>
                ) : canEdit && (
                  <div className="flex gap-2 shrink-0">
                    <Button size="sm" variant="link" className="h-auto p-0 text-brand-accent"
                      onClick={() => setEditingId(c._id)}>Edit</Button>
                    {isDraft && (
                      <Button size="sm" variant="link" className="h-auto p-0 text-destructive"
                        onClick={() => handleDelete(c._id)}>Remove</Button>
                    )}
                  </div>
                )}
              </div>
            )
          ))}
        </div>
      )}
    </div>
  );
}

// ── registered players panel ──────────────────────────────────────────────────

function EntriesPanel({ tournamentId }) {
  const navigate = useNavigate();
  const [entries, setEntries] = useState(null);
  const [categories, setCategories] = useState([]);
  const [categoryIndex, setCategoryIndex] = useState(0);
  const [confirmedOnly, setConfirmedOnly] = useState(false);
  const [page, setPage] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([
      registrationApi.organizer({ tournamentId, limit: 100 }),
      tournamentApi.categories(tournamentId),
    ])
      .then(([entriesRes, categoriesRes]) => {
        if (!active) return;
        setEntries(entriesRes?.data ?? []);
        setCategories(categoriesRes?.data ?? []);
      })
      .catch(e => {
        if (!active) return;
        setEntries([]);
        toast.error(e.message);
      });
    return () => { active = false; };
  }, [tournamentId]);

  const categoryOptions = useMemo(() => {
    const byId = new Map();
    for (const category of categories) byId.set(String(category._id), category);
    for (const entry of entries ?? []) {
      if (entry.category) byId.set(String(entry.category._id), entry.category);
    }
    return [...byId.values()];
  }, [categories, entries]);

  const confirmedCount = (entries ?? []).filter(entry => CONFIRMED_STATUSES.includes(entry.status)).length;
  const selectedCategory = categoryIndex > 0 ? categoryOptions[categoryIndex - 1] : null;
  const visible = (entries ?? []).filter((entry) => {
    if (selectedCategory && String(entry.category?._id) !== String(selectedCategory._id)) return false;
    if (confirmedOnly && !CONFIRMED_STATUSES.includes(entry.status)) return false;
    return true;
  });
  const pageCount = Math.max(1, Math.ceil(visible.length / ENTRIES_PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageEntries = visible.slice(safePage * ENTRIES_PAGE_SIZE, safePage * ENTRIES_PAGE_SIZE + ENTRIES_PAGE_SIZE);

  function changeFilter(fn) {
    fn();
    setPage(0);
  }

  async function hideCancelledEntry(entry) {
    if (!window.confirm('Remove this cancelled entry from the organizer list? Its record and history will remain.')) return;
    try {
      await registrationApi.archive(entry._id);
      setEntries(current => current?.filter(item => String(item._id) !== String(entry._id)) ?? []);
      toast.success('Cancelled entry hidden. Its record and history remain.');
    } catch (failure) {
      toast.error(failure.message);
    }
  }

  return (
    <div className="space-y-3">
      <SectionTitle>Registered players</SectionTitle>
      {entries === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">No registrations yet.</p>
      ) : (
        <>
          <FilterChips
            options={['All categories', ...categoryOptions.map(category => categoryLabel(category))]}
            active={Math.min(categoryIndex, categoryOptions.length)}
            onChange={index => changeFilter(() => setCategoryIndex(index))}
          />
          <FilterChips
            options={['All entries', `Confirmed (${confirmedCount})`]}
            active={confirmedOnly ? 1 : 0}
            onChange={index => changeFilter(() => setConfirmedOnly(index === 1))}
          />
          <p className="text-xs text-muted-foreground">
            {visible.length} {visible.length === 1 ? 'entry' : 'entries'}{visible.length > ENTRIES_PAGE_SIZE ? ` · page ${safePage + 1} of ${pageCount}` : ''}
          </p>
          {visible.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {confirmedOnly ? 'No confirmed entries in this category yet.' : 'No entries in this category yet.'}
            </p>
          ) : (
            <div className="space-y-2">
              {pageEntries.map(entry => (
                <div key={entry._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/10 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="break-words font-medium text-foreground">{entryName(entry)}</p>
                    <p className="break-words text-xs text-muted-foreground">
                      {categoryLabel(entry.category)}{entry.teamName ? ` · ${entry.teamName}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone={ENTRY_STATUS_TONES[entry.status] ?? 'neutral'} className="capitalize">
                      {statusLabel(entry.status)}
                    </StatusPill>
                    <StatusPill tone={PAYMENT_TONES[entry.paymentStatus] ?? 'neutral'} className="capitalize">
                      {entry.paymentStatus ?? 'unpaid'}
                    </StatusPill>
                    <Button
                      size="sm"
                      variant="link"
                      className="h-auto p-0 text-brand-accent"
                      onClick={() => navigate(`/organizer/registrations/${entry._id}`)}
                    >
                      Review
                    </Button>
                    {entry.status === 'cancelled' && <Button
                      size="sm"
                      variant="link"
                      className="h-auto p-0 text-muted-foreground"
                      onClick={() => hideCancelledEntry(entry)}
                    >
                      Remove
                    </Button>}
                  </div>
                </div>
              ))}
            </div>
          )}
          {visible.length > ENTRIES_PAGE_SIZE && (
            <div className="flex justify-end">
              <Pager
                page={safePage}
                pageCount={pageCount}
                label={`Page ${safePage + 1} of ${pageCount}`}
                onPrev={() => setPage(current => Math.max(0, current - 1))}
                onNext={() => setPage(current => Math.min(pageCount - 1, current + 1))}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── co-managers panel ─────────────────────────────────────────────────────────

function CoManagersPanel({ tournamentId }) {
  const [organizers, setOrganizers] = useState(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [adding, setAdding] = useState(false);
  const debounceRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await tournamentApi.organizers(tournamentId);
      setOrganizers(res?.data ?? []);
    } catch (e) {
      toast.error(e.message);
    }
  }, [tournamentId]);

  useEffect(() => {
    let active = true;
    tournamentApi.organizers(tournamentId)
      .then(res => { if (active) setOrganizers(res?.data ?? []); })
      .catch(e => { if (active) toast.error(e.message); });
    return () => { active = false; };
  }, [tournamentId]);

  function handleSearch(q) {
    setQuery(q);
    clearTimeout(debounceRef.current);
    if (!q.trim()) { setResults([]); return; }
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await tournamentApi.searchUsers(q);
        setResults(res?.data ?? []);
      } catch { setResults([]); }
    }, 400);
  }

  async function handleAdd(userId) {
    setAdding(true);
    try {
      await tournamentApi.addCoManager(tournamentId, userId);
      toast.success('Co-manager added');
      setQuery(''); setResults([]);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally { setAdding(false); }
  }

  async function handleRevoke(userId) {
    if (!window.confirm('Remove this co-manager?')) return;
    try {
      await tournamentApi.revokeOrganizer(tournamentId, userId);
      toast.success('Co-manager removed');
      load();
    } catch (e) {
      toast.error(e.message);
    }
  }

  return (
    <div className="space-y-3">
      <SectionTitle>Co-managers</SectionTitle>
      <div className="space-y-2">
        <Input placeholder="Search player by name or email…" value={query}
          onChange={e => handleSearch(e.target.value)} />
        {results.length > 0 && (
          <div className="rounded-xl border border-border bg-background shadow-sm">
            {results.map(u => (
              <div key={u._id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm border-b border-border last:border-0">
                <div className="min-w-0">
                  <p className="break-words font-medium text-foreground">{u.name}</p>
                  <p className="break-words text-xs text-muted-foreground">{u.email}</p>
                </div>
                <Button size="sm" className="bg-brand-accent text-white hover:bg-[#094d12]" disabled={adding}
                  onClick={() => handleAdd(u._id)}>Add</Button>
              </div>
            ))}
          </div>
        )}
      </div>
      {organizers === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : organizers.length === 0 ? (
        <p className="text-sm text-muted-foreground">No co-managers yet.</p>
      ) : (
        <div className="space-y-2">
          {organizers.map(o => (
            <div key={o.userId?._id ?? o._id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/10 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="break-words font-medium text-foreground">{o.userId?.name ?? '—'}</p>
                <p className="text-xs capitalize text-muted-foreground">{o.role}</p>
              </div>
              {o.role !== 'main' && (
                <Button size="sm" variant="link" className="h-auto p-0 text-destructive"
                  onClick={() => handleRevoke(o.userId?._id)}>Remove</Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── tournament form ───────────────────────────────────────────────────────────

// The sport comes from the organizer account and is never edited here, so badminton
// organizers never see pickleball fields and categories keep matching their sport.
function TournamentForm({ initial, sport = 'badminton', onSave, onCancel, saving, lock }) {
  const [f, setF] = useState(initial ?? emptyForm(sport));
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));

  return (
    <form className="space-y-6" onSubmit={e => { e.preventDefault(); onSave(formToBody(f)); }}>
      <EditLockNotice lock={lock} />

      <div className="space-y-3">
        <SectionTitle>Basic info</SectionTitle>
        <Field label="Tournament name *">
          <Input value={f.name} onChange={e => set('name', e.target.value)} placeholder="Metro Open 2026" required />
        </Field>
        {f.sport === 'pickleball' && (
          <div className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-2">
            <p className="text-sm font-semibold sm:col-span-2">Pickleball scoring</p>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={f.rallyScoring} onChange={e => set('rallyScoring', e.target.checked)} />
              Rally scoring (every rally scores)
            </label>
            <Field label="Timeouts per team per game">
              <Input type="number" min="0" max="5" value={f.timeoutsPerGame} onChange={e => set('timeoutsPerGame', e.target.value)} />
            </Field>
            <p className="text-xs text-muted-foreground sm:col-span-2">Side-out scoring is the default: only the serving side scores, doubles start at 0-0-2. Point targets (11, 15 or 21) are set per category.</p>
          </div>
        )}
        <Field label="Venue">
          <Input value={f.venue} onChange={e => set('venue', e.target.value)} placeholder="Eastwood Sports Complex, Quezon City" />
        </Field>
        <Field label="Poster image URL">
          <Input value={f.posterUrl} onChange={e => set('posterUrl', e.target.value)} placeholder="https://…" />
        </Field>
        <Field label="Description">
          <textarea rows={3} value={f.description} onChange={e => set('description', e.target.value)}
            placeholder="About this tournament…"
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
        </Field>
        <Field label="Rules">
          <textarea rows={4} value={f.rules} onChange={e => set('rules', e.target.value)}
            placeholder="Tournament rules…"
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.jerseyOption} onChange={e => set('jerseyOption', e.target.checked)} />
          Jersey option available
        </label>
        <Field label="Per-player category limit">
          <Input type="number" min="1" value={f.perPlayerCategoryLimit}
            onChange={e => set('perPlayerCategoryLimit', e.target.value)} placeholder="2" />
        </Field>
      </div>

      <div className="space-y-3">
        <SectionTitle>Dates &amp; times</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Start date">
            <Input type="date" value={f.startsAtDate} onChange={e => set('startsAtDate', e.target.value)} />
          </Field>
          <Field label="Start time">
            <Input type="time" value={f.startsAtTime} onChange={e => set('startsAtTime', e.target.value)} />
          </Field>
          <Field label="End date">
            <Input type="date" value={f.endsAtDate} onChange={e => set('endsAtDate', e.target.value)} />
          </Field>
          <Field label="End time">
            <Input type="time" value={f.endsAtTime} onChange={e => set('endsAtTime', e.target.value)} />
          </Field>
        </div>
      </div>

      <div className="space-y-3">
        <SectionTitle>Registration</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Opens date">
            <Input type="date" value={f.registrationOpensAtDate} onChange={e => set('registrationOpensAtDate', e.target.value)} />
          </Field>
          <Field label="Opens time">
            <Input type="time" value={f.registrationOpensAtTime} onChange={e => set('registrationOpensAtTime', e.target.value)} />
          </Field>
          <Field label="Closes date">
            <Input type="date" value={f.registrationClosesAtDate} onChange={e => set('registrationClosesAtDate', e.target.value)} />
          </Field>
          <Field label="Closes time">
            <Input type="time" value={f.registrationClosesAtTime} onChange={e => set('registrationClosesAtTime', e.target.value)} />
          </Field>
        </div>
      </div>

      <div className="space-y-3">
        <SectionTitle>Payment details</SectionTitle>
        <Field label="GCash QR image URL">
          <Input value={f.paymentGcashQrUrl} onChange={e => set('paymentGcashQrUrl', e.target.value)} placeholder="https://…" />
        </Field>
        <Field label="Bank details">
          <textarea rows={2} value={f.paymentBankDetails} onChange={e => set('paymentBankDetails', e.target.value)}
            placeholder="Bank name, account number…"
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
        </Field>
        <Field label="Payment deadline">
          <Input type="date" value={f.paymentPaymentDeadlineDate} onChange={e => set('paymentPaymentDeadlineDate', e.target.value)} />
        </Field>
        <Field label="Payment reminder (hours before deadline, default 24)">
          <Input type="number" min="1" max="168" value={f.paymentReminderLeadHours} onChange={e => set('paymentReminderLeadHours', e.target.value)} />
        </Field>
        <Field label="Refund policy">
          <textarea rows={2} value={f.paymentRefundPolicyText} onChange={e => set('paymentRefundPolicyText', e.target.value)}
            placeholder="Refund and withdrawal policy…"
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
        </Field>
      </div>

      <div className="space-y-3">
        <SectionTitle>Contact person</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Name">
            <Input value={f.contactPersonName} onChange={e => set('contactPersonName', e.target.value)} placeholder="Juan dela Cruz" />
          </Field>
          <Field label="Phone">
            <Input value={f.contactPersonPhone} onChange={e => set('contactPersonPhone', e.target.value)} placeholder="+63 9XX XXX XXXX" />
          </Field>
          <Field label="Email">
            <Input type="email" value={f.contactPersonEmail} onChange={e => set('contactPersonEmail', e.target.value)} placeholder="organizer@example.com" />
          </Field>
        </div>
      </div>

      <div className="flex gap-3">
        <Button type="submit" className="bg-brand-accent text-white hover:bg-[#094d12]" disabled={saving || lock?.canEdit === false}>
          {saving ? 'Saving…' : 'Save tournament'}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

// ── detail view ───────────────────────────────────────────────────────────────

/** When players may see the official players list (and the schedule and bracket later). */
function OfficialPlayersSetting({ tournament, onMutate }) {
  const [value, setValue] = useState(tournament.officialPlayersFrom ? toLocalInput(tournament.officialPlayersFrom) : '');
  const [saving, setSaving] = useState(false);

  async function save(next) {
    setSaving(true);
    try {
      await tournamentApi.update(tournament._id, { officialPlayersFrom: next });
      toast.success(next ? 'Official players visibility saved' : 'Official players hidden');
      onMutate();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <SectionTitle>Official players</SectionTitle>
      <p className="text-sm text-muted-foreground">
        Players can see the official players list from the time you set. It stays hidden until then.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="official-from">Visible from</label>
          <Input id="official-from" type="datetime-local" value={value} onChange={e => setValue(e.target.value)} className="w-64" />
        </div>
        <Button size="sm" disabled={saving || !value} onClick={() => save(manilaDateTimeToIso(value))}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
        {tournament.officialPlayersFrom && (
          <Button size="sm" variant="outline" disabled={saving} onClick={() => save(null)}>Hide list</Button>
        )}
      </div>
    </div>
  );
}

function TournamentDetail({ tournament, onBack, onMutate }) {
  const t = tournament;
  const isDraft = t.status === 'draft';
  const isOpen = t.status === 'open';
  const [editing, setEditing] = useState(false);
  const tournamentLock = useEditLock('tournament', editing ? tournament._id : null);
  const [saving, setSaving] = useState(false);
  const [acting, setActing] = useState(false);
  const [tab, setTab] = useTabParam('tab', 'details');
  const detailTabs = [
    { value: 'details', label: 'Details' },
    { value: 'categories', label: 'Categories' },
    { value: 'entries', label: 'Entries' },
    { value: 'co-managers', label: 'Co-managers' },
    ...(isDraft ? [] : [{ value: 'payment', label: 'Payment settings' }]),
    { value: 'scheduling', label: 'Courts' },
    ...(isDraft ? [] : [{ value: 'results', label: 'Results' }]),
    { value: 'audit', label: 'Audit' },
  ];
  const activeTab = detailTabs.some(item => item.value === tab) ? tab : 'details';

  async function handleEdit(body) {
    setSaving(true);
    try {
      await tournamentApi.update(t._id, body);
      toast.success('Tournament updated');
      setEditing(false);
      onMutate();
    } catch (e) {
      toast.error(e.message);
    } finally { setSaving(false); }
  }

  async function handlePublish() {
    setActing(true);
    try {
      await tournamentApi.publish(t._id);
      toast.success('Tournament published — now open for registration');
      onMutate();
    } catch (e) {
      toast.error(e.message);
    } finally { setActing(false); }
  }

  async function handleClose() {
    setActing(true);
    try {
      await tournamentApi.close(t._id);
      toast.success('Registration closed');
      onMutate();
    } catch (e) {
      toast.error(e.message);
    } finally { setActing(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent" onClick={onBack}>
          <ArrowLeft size={14} /> Back to list
        </Button>
        <div className="flex flex-wrap gap-2">
          {isDraft && (
            <Button size="sm" variant="outline" onClick={() => setEditing(e => !e)}>
              {editing ? 'Cancel edit' : 'Edit'}
            </Button>
          )}
          {isDraft && canPublish(t) && (
            <Button size="sm" className="bg-brand-accent text-white hover:bg-[#094d12]" disabled={acting} onClick={handlePublish}>
              {acting ? 'Publishing…' : 'Publish'}
            </Button>
          )}
          {isOpen && (
            <Button size="sm" variant="outline" disabled={acting} onClick={handleClose}>
              {acting ? 'Closing…' : 'Close registration'}
            </Button>
          )}
        </div>
      </div>

      {editing ? (
        <TournamentForm initial={tournamentToForm(t)} onSave={handleEdit} onCancel={() => setEditing(false)} saving={saving} lock={tournamentLock} />
      ) : (
        <div className="space-y-5">
          {t.posterUrl && (
            <img src={t.posterUrl} alt="Tournament poster" className="w-full max-h-56 rounded-2xl object-cover" />
          )}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="break-words font-display text-2xl font-bold text-foreground">{t.name}</h2>
              {t.venue && <p className="mt-1 break-words text-sm text-muted-foreground">{t.venue}</p>}
              <p className="mt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{sportLabel(sportOf(t))}</p>
            </div>
            <StatusPill tone={STATUS_TONES[t.status]} className="shrink-0 capitalize">{t.status}</StatusPill>
          </div>

          <TournamentStatusActions key={`${t._id}-${t.status}`} tournament={t} onMutate={onMutate} />
          {t.status === 'postponed' && t.postponement && (
            <p className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
              Postponed. New dates: {fmt(t.startsAt)} – {fmt(t.endsAt)}{t.postponement.reason ? ` · ${t.postponement.reason}` : ''}.
            </p>
          )}
          {t.status === 'cancelled' && (
            <p className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              Cancelled{t.cancellationReason ? `: ${t.cancellationReason}` : ''}. Record refunds under Payments → Refunds.
            </p>
          )}

          <SubTabs tabs={detailTabs} value={activeTab} onChange={setTab} label="Tournament sections" />

          {activeTab === 'details' && (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 text-sm">
                {t.startsAt && (
                  <div><p className="text-xs font-medium text-muted-foreground uppercase">Event dates</p>
                    <p className="text-foreground">{fmt(t.startsAt)} – {fmt(t.endsAt)}</p></div>
                )}
                {t.registrationOpensAt && (
                  <div><p className="text-xs font-medium text-muted-foreground uppercase">Registration</p>
                    <p className="text-foreground">{fmt(t.registrationOpensAt)} – {fmt(t.registrationClosesAt)}</p></div>
                )}
                {t.perPlayerCategoryLimit && (
                  <div><p className="text-xs font-medium text-muted-foreground uppercase">Category limit</p>
                    <p className="text-foreground">{t.perPlayerCategoryLimit} per player</p></div>
                )}
                {t.jerseyOption && (
                  <div><p className="text-xs font-medium text-muted-foreground uppercase">Jersey</p>
                    <p className="text-foreground">Available</p></div>
                )}
              </div>
              {t.description && (
                <div><p className="text-xs font-medium uppercase text-muted-foreground mb-1">Description</p>
                  <p className="text-sm text-foreground whitespace-pre-wrap">{t.description}</p></div>
              )}
              {t.rules && (
                <div><p className="text-xs font-medium uppercase text-muted-foreground mb-1">Rules</p>
                  <p className="text-sm text-foreground whitespace-pre-wrap">{t.rules}</p></div>
              )}
              <TournamentEditionPicker tournament={t} onMutate={onMutate} />
              {(t.contactPerson?.name || t.contactPerson?.phone || t.contactPerson?.email) && (
                <div><p className="text-xs font-medium uppercase text-muted-foreground mb-1">Contact</p>
                  <p className="text-sm text-foreground break-words">
                    {[t.contactPerson.name, t.contactPerson.phone, t.contactPerson.email].filter(Boolean).join(' · ')}
                  </p></div>
              )}
            </div>
          )}

          {activeTab === 'categories' && (
            <CategoriesPanel tournamentId={t._id} isDraft={isDraft} sport={sportOf(t)} canEdit={CATEGORY_EDITABLE_STATUSES.includes(t.status)} />
          )}
          {activeTab === 'entries' && <EntriesPanel tournamentId={t._id} />}
          {activeTab === 'co-managers' && <CoManagersPanel tournamentId={t._id} />}
          {activeTab === 'payment' && !isDraft && (
            <OfficialPlayersSetting
              key={String(t.officialPlayersFrom ?? '')}
              tournament={t}
              onMutate={onMutate}
            />
          )}
          {activeTab === 'scheduling' && <SchedulingSettings tournament={t} />}
          {activeTab === 'results' && !isDraft && <ResultsPanel tournament={t} onMutate={onMutate} />}
          {activeTab === 'audit' && <TournamentAudit tournamentId={t._id} />}
        </div>
      )}
    </div>
  );
}

// ── main page ─────────────────────────────────────────────────────────────────

export default function TournamentsPage() {
  const current = useCurrentTournament();
  const [tournaments, setTournaments] = useState(null);
  const [view, setView] = useState('list'); // 'list' | 'detail' | 'create'
  // The server sets the sport from the organizer account; this only picks the matching form.
  const { currentUser } = useAuth();
  const organizerSport = currentUser?.organizerSport ?? 'badminton';
  const [selectedId, setSelectedId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [acting, setActing] = useState({});
  const [page, setPage] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await tournamentApi.mine();
      setTournaments(res?.data ?? []);
    } catch (e) {
      toast.error(e.message);
    }
  }, []);

  useEffect(() => {
    let active = true;
    tournamentApi.mine()
      .then(res => { if (active) setTournaments(res?.data ?? []); })
      .catch(e => { if (active) toast.error(e.message); });
    return () => { active = false; };
  }, []);

  const selected = tournaments?.find(tournament => tournament._id === selectedId) ?? null;
  const listPageCount = Math.max(1, Math.ceil((tournaments?.length ?? 0) / LIST_PAGE_SIZE));
  const listPage = Math.min(page, listPageCount - 1);
  const pageTournaments = (tournaments ?? []).slice(listPage * LIST_PAGE_SIZE, listPage * LIST_PAGE_SIZE + LIST_PAGE_SIZE);

  async function handleCreate(body) {
    setSaving(true);
    try {
      const res = await tournamentApi.create(body);
      const created = res?.data;
      toast.success('Tournament created as draft');
      if (created) {
        setTournaments(prev => [created, ...(prev ?? [])]);
        setSelectedId(created._id);
        setView('detail');
        current?.setCurrent(created._id).catch(() => {});
      } else {
        setView('list');
        load();
      }
    } catch (e) {
      toast.error(e.message);
    } finally { setSaving(false); }
  }

  async function handlePublish(id) {
    setActing(a => ({ ...a, [id]: true }));
    try {
      await tournamentApi.publish(id);
      toast.success('Tournament published');
      load();
    } catch (e) {
      toast.error(e.message);
    } finally { setActing(a => ({ ...a, [id]: false })); }
  }

  async function handleClose(id) {
    setActing(a => ({ ...a, [id]: true }));
    try {
      await tournamentApi.close(id);
      toast.success('Registration closed');
      load();
    } catch (e) {
      toast.error(e.message);
    } finally { setActing(a => ({ ...a, [id]: false })); }
  }

  if (view === 'create') {
    return (
      <Page>
        <PageHeader eyebrow="Events" title={`Create ${sportLabel(organizerSport).toLowerCase()} tournament`}
          description={`Your organizer account is for ${sportLabel(organizerSport).toLowerCase()} tournaments. Fill in the details; you can publish later once everything is ready.`} />
        {/* Older accounts have no saved sport and default to badminton; offer the choice without blocking the badminton form. */}
        {currentUser?.organizerSportChosen === false && (
          <Card className="border-0 bg-card shadow-sm">
            <CardContent className="pt-6"><OrganizerSportPicker /></CardContent>
          </Card>
        )}
        <Card className="border-0 bg-card shadow-sm">
          <CardContent className="pt-6">
            <TournamentForm sport={organizerSport} onSave={handleCreate} onCancel={() => setView('list')} saving={saving} />
          </CardContent>
        </Card>
      </Page>
    );
  }

  if (view === 'detail' && selected) {
    return (
      <Page>
        <PageHeader eyebrow="Events" title="Manage tournament" />
        <Card className="border-0 bg-card shadow-sm">
          <CardContent className="pt-6">
            <TournamentDetail
              tournament={selected}
              onBack={() => { setView('list'); setSelectedId(null); }}
              onMutate={() => load()}
            />
          </CardContent>
        </Card>
      </Page>
    );
  }

  // ── list view ───────────────────────────────────────────────────────────────
  return (
    <Page>
      <PageHeader
        eyebrow="Events"
        title="Tournaments"
        description="Create events and manage them from draft to finals."
        actions={
          <Button className="w-fit bg-brand-accent text-white hover:bg-[#094d12]" onClick={() => setView('create')}>
            <Plus size={16} /> Create tournament
          </Button>
        }
      />

      {tournaments === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : tournaments.length === 0 ? (
        <Card className="border-0 bg-card shadow-sm">
          <CardContent className="py-12 text-center">
            <p className="text-sm text-muted-foreground">No tournaments yet. Create your first one above.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {pageTournaments.map(t => (
            <Card key={t._id} className="border-0 bg-card shadow-sm">
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <CardTitle className="min-w-0 break-words font-display text-lg text-foreground">{t.name}</CardTitle>
                  <StatusPill tone={STATUS_TONES[t.status]} className="shrink-0 capitalize">{t.status}</StatusPill>
                </div>
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-accent">{sportLabel(sportOf(t))}</p>
                {t.venue && <CardDescription className="break-words">{t.venue}</CardDescription>}
              </CardHeader>
              <CardContent className="space-y-3">
                {(t.startsAt || t.endsAt) && (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <CalendarDays size={15} />
                    {fmt(t.startsAt)}{t.endsAt ? ` – ${fmt(t.endsAt)}` : ''}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-sm">
                  <div className="flex flex-wrap gap-2">
                    <Button variant="link" size="sm" className="h-auto p-0 text-brand-accent"
                      onClick={() => { setSelectedId(t._id); setView('detail'); current?.setCurrent(t._id).catch(() => {}); }}>
                      Manage
                    </Button>
                    {t.status === 'draft' && canPublish(t) && (
                      <Button size="sm" className="bg-brand-accent text-white hover:bg-[#094d12]"
                        disabled={acting[t._id]} onClick={() => handlePublish(t._id)}>
                        {acting[t._id] ? '…' : 'Publish'}
                      </Button>
                    )}
                    {t.status === 'open' && (
                      <Button size="sm" variant="outline" disabled={acting[t._id]}
                        onClick={() => handleClose(t._id)}>
                        {acting[t._id] ? '…' : 'Close reg.'}
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {(tournaments?.length ?? 0) > LIST_PAGE_SIZE && (
        <div className="flex justify-end">
          <Pager
            page={listPage}
            pageCount={listPageCount}
            label={`Page ${listPage + 1} of ${listPageCount} · ${tournaments.length} tournaments`}
            onPrev={() => setPage(current => Math.max(0, current - 1))}
            onNext={() => setPage(current => Math.min(listPageCount - 1, current + 1))}
          />
        </div>
      )}
    </Page>
  );
}
