import StageFormats from './StageFormats';
import { playerName } from '../../../../shared/player-name.mjs';
import { initialFormats } from '../../lib/category-formats';
import { formatOptionsFor, initialFormatsFor, isEliminationOnly, sportLabel, sportOf } from '../../lib/sports';
import { useAuth } from '../../app/auth';
import { ArrowLeft, CalendarDays, Check, Mail, MapPin, Pencil, Phone, Plus, Trophy, UserRound } from 'lucide-react';
import { cloneElement, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/skeleton';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../../components/ui/card';
import { Textarea } from '../../components/ui/textarea';
import { FormSelect } from '../../components/ui/FormSelect';
import { Checkbox } from '../../components/ui/checkbox';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import DatePicker from '../../components/shared/DatePicker';
import DateTimePicker from '../../components/shared/DateTimePicker';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import Pager from '../../components/shared/Pager';
import CollectionViewToggle from '../../components/shared/CollectionViewToggle';
import { useCollectionView } from '../../hooks/use-collection-view';
import { useLocation } from 'react-router-dom';
import { useUrlParams } from '../../hooks/use-url-params';
import { useUrlStep } from '../../hooks/use-url-step';
import StatusPill from '../../components/shared/StatusPill';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import FilterChips from '../../components/shared/FilterChips';
import { registrationApi, tournamentApi } from '../../lib/api';
import { useCurrentTournament } from '../../app/current-tournament';
import { tournamentBadgeStatus } from '../../../../shared/tournament-status.mjs';
import { useEditLock } from '../../hooks/use-edit-lock';
import EditLockNotice from '../../components/shared/EditLockNotice';
import PromptDialog from '../../components/shared/PromptDialog';
import OrganizerSportPicker from '../../components/shared/OrganizerSportPicker';
import { useConfirm } from '../../hooks/use-confirm';
import SchedulingSettings from './SchedulingSettings';
import ResultsPanel from './ResultsPanel';
import TournamentStatusActions from './TournamentStatusActions';
import TournamentAudit from './TournamentAudit';
import TournamentEditionPicker from './TournamentEditionPicker';
import { clock12 } from '../../lib/calendar-date';
import { manilaDateInput, manilaDateTimeInput, manilaDateTimeToIso } from '../../lib/manila-time';
import {
  CONFIRMED_STATUSES, ENTRY_STATUS_TONES, PAYMENT_TONES,
  categoryLabel, entryName, statusLabel,
} from '../../lib/registrations';

// ── helpers ──────────────────────────────────────────────────────────────────

const STATUS_TONES = {
  draft: 'neutral', open: 'warning', closed: 'info',
  ongoing: 'success', completed: 'brand', postponed: 'neutral', cancelled: 'danger',
};

function TournamentStatus({ tournament }) {
  const status = tournamentBadgeStatus(tournament);
  return <StatusPill tone={STATUS_TONES[status]} className="capitalize">{status}</StatusPill>;
}

const PUBLISH_REQUIRED = ['name', 'venue', 'description', 'rules', 'posterUrl', 'startsAt', 'endsAt', 'registrationOpensAt', 'registrationClosesAt'];
const PUBLISH_REQUIRED_CONTACT = ['name', 'phone', 'email'];
const PUBLISH_REQUIRED_PAYMENT = ['gcashQrUrl', 'bankDetails', 'paymentDeadline', 'refundPolicyText'];
const ENTRIES_PAGE_SIZE = 10;
const LIST_PAGE_SIZE = 10;

/** Closing registration takes effect at once, so it asks twice before calling the API. */
async function confirmCloseRegistration(requestConfirm, name) {
  const first = await requestConfirm({
    title: 'Close registration?',
    message: `${name} will stop taking new entries.`,
    confirmLabel: 'Continue',
  });
  if (!first) return false;
  return requestConfirm({
    title: 'Are you sure?',
    message: 'Players can no longer enter or send partner invites. You can reopen registration later, but only until a draw is locked or the schedule is published.',
    confirmLabel: 'Yes, close registration',
    tone: 'danger',
  });
}

function fmt(iso) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));
}

/** Mirrors the server publish gate: every tournament detail must be set before going live. */
function missingPublishFields(t) {
  const missing = PUBLISH_REQUIRED.filter(field => !t[field]);
  const contact = t.contactPerson ?? {};
  for (const field of PUBLISH_REQUIRED_CONTACT) {
    if (!contact[field]) missing.push(`contactPerson.${field}`);
  }
  const payment = t.payment ?? {};
  for (const field of PUBLISH_REQUIRED_PAYMENT) {
    if (payment[field] == null || payment[field] === '') missing.push(`payment.${field}`);
  }
  return missing;
}

function canPublish(t) {
  return t.status === 'draft' && missingPublishFields(t).length === 0;
}

// ── empty form state ──────────────────────────────────────────────────────────

/** ISO timestamp to the value a datetime-local input expects in Asia/Manila. */
function toLocalInput(iso) {
  return manilaDateTimeInput(iso);
}

function emptyForm(sport = 'badminton') {
  return {
    name: '', venue: '', description: '', rules: '',
    sport,
    startsAtDate: '', startsAtTime: '',
    endsAtDate: '', endsAtTime: '',
    registrationOpensAtDate: '', registrationOpensAtTime: '',
    registrationClosesAtDate: '', registrationClosesAtTime: '',
    perPlayerCategoryLimit: '', jerseyOption: false, posterUrl: '', posterFile: null,
    contactPersonName: '', contactPersonPhone: '', contactPersonEmail: '',
    paymentGcashQrUrl: '', paymentGcashQrFile: null, paymentBankDetails: '', paymentRefundPolicyText: '',
    paymentPaymentDeadlineDate: '', paymentPaymentDeadlineTime: '', paymentReminderLeadHours: '',
  };
}

function tournamentToForm(t) {
  const toDate = manilaDateInput;
  const toTime = iso => iso ? manilaDateTimeInput(iso).slice(11, 16) : '';
  return {
    name: t.name ?? '',
    sport: sportOf(t),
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
    posterFile: null,
    contactPersonName: t.contactPerson?.name ?? '',
    contactPersonPhone: t.contactPerson?.phone ?? '',
    contactPersonEmail: t.contactPerson?.email ?? '',
    paymentGcashQrUrl: t.payment?.gcashQrUrl ?? '',
    paymentGcashQrFile: null,
    paymentBankDetails: t.payment?.bankDetails ?? '',
    paymentRefundPolicyText: t.payment?.refundPolicyText ?? '',
    paymentPaymentDeadlineDate: toDate(t.payment?.paymentDeadline),
    paymentPaymentDeadlineTime: toTime(t.payment?.paymentDeadline),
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
    bankDetails: f.paymentBankDetails || undefined,
    refundPolicyText: f.paymentRefundPolicyText || undefined,
    paymentDeadline: toIso(f.paymentPaymentDeadlineDate, f.paymentPaymentDeadlineTime),
    reminderLeadHours: f.paymentReminderLeadHours ? Number(f.paymentReminderLeadHours) : undefined,
  };
  return {
    name: f.name || undefined,
    venue: f.venue || undefined,
    description: f.description || undefined,
    rules: f.rules || undefined,
    startsAt: toIso(f.startsAtDate, f.startsAtTime),
    endsAt: toIso(f.endsAtDate, f.endsAtTime),
    registrationOpensAt: toIso(f.registrationOpensAtDate, f.registrationOpensAtTime),
    registrationClosesAt: toIso(f.registrationClosesAtDate, f.registrationClosesAtTime),
    perPlayerCategoryLimit: f.perPlayerCategoryLimit ? Number(f.perPlayerCategoryLimit) : undefined,
    jerseyOption: f.jerseyOption,
    ...(Object.values(contactPerson).some(Boolean) ? { contactPerson } : {}),
    ...(Object.values(payment).some(Boolean) ? { payment } : {}),
  };
}

// ── empty category form ───────────────────────────────────────────────────────

function emptyCatForm(sport) {
  return {
    stageFormats: initialFormatsFor(sport),
    type: 'singles', gender: 'mens', entryFee: '', slotLimit: '',
    format: 'single_elimination', qualifyPerGroup: '1',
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
    qualifyPerGroup: String(c.qualifyPerGroup ?? '1'),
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
    body.qualifyPerGroup = Number(f.qualifyPerGroup);
  }
  return body;
}

function catLabel(c) {
  const g = { mens: "Men's", womens: "Women's", mixed: 'Mixed' }[c.gender] ?? c.gender;
  const t = c.type === 'singles' ? 'Singles' : 'Doubles';
  return `${g} ${t}`;
}

// ── sub-components ────────────────────────────────────────────────────────────

/** Labelled form control; ties the label to its single child so clicks and screen readers reach it. */
function Field({ label, hint, required = false, className = '', children }) {
  const fallbackId = useId();
  const firstChild = Array.isArray(children) ? children[0] : children;
  const id = firstChild?.props?.id ?? fallbackId;
  return (
    <div className={`grid content-start gap-1.5 ${className}`}>
      <Label htmlFor={id}>{label}{required && <span aria-hidden="true" className="text-destructive">*</span>}</Label>
      {cloneElement(children, { id })}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Checkbox with a title and optional explanation, styled like the superadmin role toggles. */
function CheckField({ label, hint, checked, onChange, className = '' }) {
  return (
    <Label className={`cursor-pointer items-start gap-3 rounded-lg border border-border px-3 py-2.5 font-normal transition-colors hover:bg-muted/60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50 ${className}`}>
      <Checkbox checked={checked} onCheckedChange={value => onChange(Boolean(value))} className="mt-0.5 size-5 rounded-md" />
      <span className="grid gap-0.5">
        <span className="text-sm font-medium text-foreground">{label}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </span>
    </Label>
  );
}

/** Settings-style form block: title and purpose on the left, fields on the right from lg up. */
function FormSection({ title, description, children }) {
  return (
    <section className="grid gap-4 py-6 first:pt-0 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-10">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {description && <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      <div className="grid min-w-0 content-start gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

/** Date and time side by side under one label; both stay separate fields in the form state. */
function DateTimeField({ label, form, dateKey, timeKey, set, min }) {
  const id = useId();
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,8.5rem)] gap-2">
        <DatePicker id={id} value={form[dateKey]} min={min || undefined} placeholder="Pick a date" onChange={value => set(dateKey, value)} />
        <Input aria-label={`${label} time`} type="time" value={form[timeKey]} onChange={e => set(timeKey, e.target.value)} />
      </div>
    </div>
  );
}

/** File picker with preview for tournament images; the file uploads when the form saves. */
function ImageField({ label, hint, currentUrl, file, onFile }) {
  const id = useId();
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : currentUrl || ''), [file, currentUrl]);
  useEffect(() => () => { if (file && preview.startsWith('blob:')) URL.revokeObjectURL(preview); }, [file, preview]);
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {preview && <img src={preview} alt="" className="max-h-40 w-full rounded-lg border border-border object-cover" />}
      <Input id={id} type="file" accept="image/jpeg,image/png,image/webp" onChange={event => onFile(event.target.files?.[0] ?? null)} />
      {file
        ? <p className="text-xs text-muted-foreground">New: {file.name} — uploads when you save.</p>
        : hint && <p className="text-xs text-muted-foreground">{hint}</p>}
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
        <Field label="Format" hint={f.format === 'group_then_knockout'
          ? 'The draw uses active entries to form brackets of 4 or 5. Knockout follows when there is more than one bracket.'
          : f.format === 'round_robin' ? 'Current format is round robin. Select a format to change it.' : undefined}>
          <FormSelect value={f.format === 'round_robin' ? null : f.format} onValueChange={v => set('format', v)}
            options={formatOptionsFor(sport)} />
        </Field>
        {!isEliminationOnly(f.format) && (<>
          {f.format === 'group_then_knockout' && (
            <Field label="Qualify per bracket" hint="Applies when the draw has multiple brackets.">
              <FormSelect value={f.qualifyPerGroup} onValueChange={v => set('qualifyPerGroup', v)}
                options={[{ value: '1', label: 'Top 1' }, { value: '2', label: 'Top 2' }]} />
            </Field>
          )}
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
        <Button size="sm" disabled={saving || lock?.canEdit === false}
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

function CategoriesPanel({ tournamentId, isDraft, canEdit, sport, status }) {
  const [cats, setCats] = useState(null);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const editingVersion = cats?.find(cat => cat._id === editingId)?.updatedAt;
  const categoryLock = useEditLock('category', editingId, editingVersion);
  const [saving, setSaving] = useState(false);
  const [requestConfirm, confirmDialog] = useConfirm();
  const liveCancellable = ['open', 'closed', 'ongoing'].includes(status);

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
    if (!await requestConfirm({ title: 'Add this category?', message: 'Save the category with its fee, slot limit and scoring format.', confirmLabel: 'Add category' })) return;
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
    if (!await requestConfirm({ title: 'Save category changes?', message: 'Apply the category settings to this tournament.', confirmLabel: 'Save category' })) return;
    setSaving(true);
    try {
      const res = await tournamentApi.updateCategory(tournamentId, catId, body, editingVersion);
      if (res?.meta?.regenerateDraw) toast.warning('Category updated. Regenerate its draft draw so the bracket uses the new settings.');
      else toast.success('Category updated');
      setEditingId(null);
      load();
    } catch (e) {
      toast.error(e.message);
    } finally { setSaving(false); }
  }

  async function handleDelete(catId) {
    if (!await requestConfirm({ title: 'Remove this category?', message: 'The category and its settings are removed.', confirmLabel: 'Remove', tone: 'danger' })) return;
    try {
      await tournamentApi.deleteCategory(tournamentId, catId);
      toast.success('Category removed');
      load();
    } catch (e) {
      toast.error(e.message);
    }
  }

  async function handleCancel(cat, reason, confirmed = false) {
    try {
      const res = await tournamentApi.cancelCategory(tournamentId, cat._id, { reason, ...(confirmed ? { confirm: true } : {}) });
      setCancelling(null);
      toast.success(`Category cancelled. ${res?.data?.cancelledEntries ?? 0} entries ended${res?.data?.refunds ? `, ${res.data.refunds} queued for refund` : ''}.`);
      if (res?.data?.regenerateDraw) toast.warning('The draft draw still lists this category. Regenerate it afterwards.');
      load();
    } catch (e) {
      if (e.code === 'CONFIRMATION_REQUIRED' && !confirmed) {
        const details = e.details ?? {};
        if (await requestConfirm({
          title: `Cancel ${catLabel(cat)}?`,
          message: `${e.message}\n\nPaid entries: ${details.paidEntries ?? 0}\nThis cannot be undone.`,
          confirmLabel: 'Cancel category', tone: 'danger',
        })) {
          await handleCancel(cat, reason, true);
        }
        return;
      }
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-3">
      {confirmDialog}
      {cancelling && (
        <PromptDialog
          key={cancelling._id}
          title={`Cancel ${catLabel(cancelling)}?`}
          message="Live entries in this category end. Paid entries move to the refund queue."
          fieldLabel="Reason"
          placeholder="e.g. Insufficient entries"
          required
          confirmLabel="Continue"
          tone="danger"
          busy={saving}
          onClose={() => setCancelling(null)}
          onConfirm={reason => handleCancel(cancelling, reason)}
        />
      )}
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
        <Skeleton role="status" aria-label="Loading" className="h-32 w-full" />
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
                  <p className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                    {catLabel(c)}
                    {c.status === 'cancelled' && <StatusPill tone="neutral">Cancelled</StatusPill>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    ₱{c.entryFee?.toLocaleString()} · {c.slotLimit} slots · {c.format?.replace(/_/g, ' ')}
                    {c.ageGroup && ` · ${c.ageGroup}`}
                    {c.levelLabel && ` · ${c.levelLabel}`}
                  </p>
                  {c.status === 'cancelled' && c.cancellationReason && (
                    <p className="mt-1 break-words text-xs text-muted-foreground">Reason: {c.cancellationReason}</p>
                  )}
                </div>
                {c.status === 'cancelled' ? null : c.drawStatus === 'locked' ? (
                  c.scoringLockReason ? <span className="text-xs">{c.scoringLockReason}</span> : <Button variant="link" onClick={() => setEditingId(c._id)}>Edit scoring</Button>
                ) : canEdit && (
                  <div className="flex gap-2 shrink-0">
                    <Button size="sm" variant="link" className="h-auto p-0 text-brand-accent"
                      onClick={() => setEditingId(c._id)}>Edit</Button>
                    {isDraft ? (
                      <Button size="sm" variant="link" className="h-auto p-0 text-destructive"
                        onClick={() => handleDelete(c._id)}>Remove</Button>
                    ) : liveCancellable && (
                      <Button size="sm" variant="link" className="h-auto p-0 text-destructive"
                        onClick={() => setCancelling(c)}>Cancel</Button>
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
  const [requestConfirm, confirmDialog] = useConfirm();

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
    if (!await requestConfirm({ title: 'Hide this entry?', message: 'Remove this cancelled entry from the organizer list? Its record and history will remain.', confirmLabel: 'Hide', tone: 'danger' })) return;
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
      {confirmDialog}
      <SectionTitle>Registered players</SectionTitle>
      {entries === null ? (
        <Skeleton role="status" aria-label="Loading" className="h-32 w-full" />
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
  const [requestConfirm, confirmDialog] = useConfirm();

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
    if (!await requestConfirm({ title: 'Add a co-manager?', message: 'Grant this organizer access to manage this tournament.', confirmLabel: 'Add co-manager' })) return;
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
    if (!await requestConfirm({ title: 'Remove this co-manager?', message: 'The co-manager loses access to this tournament.', confirmLabel: 'Remove', tone: 'danger' })) return;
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
      {confirmDialog}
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
                <Button size="sm" disabled={adding}
                  onClick={() => handleAdd(u._id)}>Add</Button>
              </div>
            ))}
          </div>
        )}
      </div>
      {organizers === null ? (
        <Skeleton role="status" aria-label="Loading" className="h-32 w-full" />
      ) : organizers.length === 0 ? (
        <p className="text-sm text-muted-foreground">No co-managers yet.</p>
      ) : (
        <div className="space-y-2">
          {/* The API returns userId as a plain id and the account under `user`. */}
          {organizers.map(o => (
            <div key={o.userId ?? o._id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/10 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="break-words font-medium text-foreground">{playerName(o.user?.profile) || o.user?.email || '—'}</p>
                <p className="text-xs capitalize text-muted-foreground">{o.role}</p>
              </div>
              {o.role !== 'main' && (
                <Button size="sm" variant="link" className="h-auto p-0 text-destructive"
                  onClick={() => handleRevoke(o.userId)}>Remove</Button>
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
// `stepped` splits creation into the sign-up style steps; editing keeps one long form so a single change is one save.
function TournamentForm({ initial, sport = 'badminton', onSave, onCancel, saving, lock, stepped = false }) {
  const [f, setF] = useState(initial ?? emptyForm(sport));
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const headingRef = useRef(null);
  const lastStep = CREATE_STEPS.length - 1;
  const [nameError, setNameError] = useState('');

  // Move focus to the new step's heading so keyboard and screen-reader users land at its start.
  const goTo = next => {
    setStep(next);
    setReached(value => Math.max(value, next));
    requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
    headingRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  };
  function submit(e) {
    e.preventDefault();
    // Enter or Continue on an earlier step advances; only the last step creates the tournament.
    if (stepped && step < lastStep) goTo(step + 1);
    else {
      if (!f.name.trim()) {
        setNameError('Enter a tournament name.');
        return;
      }
      setNameError('');
      onSave(formToBody(f), { posterFile: f.posterFile, qrFile: f.paymentGcashQrFile });
    }
  }

  const basics = <>
        <FormSection title="Basic info" description="What players see first on the tournament page.">
          <div className="sm:col-span-2">
            <Field label="Tournament name" required>
              <Input id="tournament-name" value={f.name} onChange={e => { set('name', e.target.value); setNameError(''); }} placeholder="Metro Open 2026"
                aria-invalid={Boolean(nameError) || undefined} aria-describedby={nameError ? 'tournament-name-error' : undefined} />
            </Field>
            {nameError ? <p id="tournament-name-error" role="alert" className="text-sm text-destructive">{nameError}</p> : null}
          </div>
          <Field label="Venue">
            <Input value={f.venue} onChange={e => set('venue', e.target.value)} placeholder="Eastwood Sports Complex, Quezon City" />
          </Field>
          <ImageField label="Poster image" hint="JPG, PNG or WebP. Shows on the tournament page."
            currentUrl={f.posterUrl} file={f.posterFile} onFile={file => set('posterFile', file)} />
          <Field label="Description" className="sm:col-span-2">
            <Textarea rows={3} value={f.description} onChange={e => set('description', e.target.value)} placeholder="About this tournament…" />
          </Field>
          <Field label="Rules" className="sm:col-span-2">
            <Textarea rows={4} value={f.rules} onChange={e => set('rules', e.target.value)} placeholder="Tournament rules…" />
          </Field>
          <Field label="Per-player category limit" hint="Most categories one player can enter.">
            <Input type="number" min="1" value={f.perPlayerCategoryLimit} onChange={e => set('perPlayerCategoryLimit', e.target.value)} placeholder="2" />
          </Field>
          <CheckField label="Jersey option available" hint="Players can order a jersey when they register." className="self-start sm:mt-6"
            checked={f.jerseyOption} onChange={value => set('jerseyOption', value)} />
        </FormSection>
  </>;

  const dates = <>
        <FormSection title="Dates & times" description="When play starts and ends. All times are Manila time.">
          <DateTimeField label="Starts" form={f} dateKey="startsAtDate" timeKey="startsAtTime" set={set} />
          <DateTimeField label="Ends" form={f} dateKey="endsAtDate" timeKey="endsAtTime" set={set} min={f.startsAtDate} />
        </FormSection>

        <FormSection title="Registration" description="When players can sign up. Needed before you can publish.">
          <DateTimeField label="Opens" form={f} dateKey="registrationOpensAtDate" timeKey="registrationOpensAtTime" set={set} />
          <DateTimeField label="Closes" form={f} dateKey="registrationClosesAtDate" timeKey="registrationClosesAtTime" set={set} min={f.registrationOpensAtDate} />
        </FormSection>
  </>;

  const payment = <>
        <FormSection title="Payment details" description="Shown to approved players so they can pay their entry fee.">
          <ImageField label="GCash QR code" hint="JPG, PNG or WebP. Players see this when they pay."
            currentUrl={f.paymentGcashQrUrl} file={f.paymentGcashQrFile} onFile={file => set('paymentGcashQrFile', file)} />
          <DateTimeField label="Payment deadline" form={f} dateKey="paymentPaymentDeadlineDate" timeKey="paymentPaymentDeadlineTime" set={set} />
          <Field label="Bank details" className="sm:col-span-2">
            <Textarea rows={2} value={f.paymentBankDetails} onChange={e => set('paymentBankDetails', e.target.value)} placeholder="Bank name, account number…" />
          </Field>
          <Field label="Payment reminder" hint="Hours before the deadline. Defaults to 24.">
            <Input type="number" min="1" max="168" value={f.paymentReminderLeadHours} onChange={e => set('paymentReminderLeadHours', e.target.value)} placeholder="24" />
          </Field>
          <Field label="Refund policy" className="sm:col-span-2">
            <Textarea rows={2} value={f.paymentRefundPolicyText} onChange={e => set('paymentRefundPolicyText', e.target.value)} placeholder="Refund and withdrawal policy…" />
          </Field>
        </FormSection>
  </>;

  const contact = <>
        <FormSection title="Contact person" description="Who players reach for questions about this tournament.">
          <Field label="Name" className="sm:col-span-2">
            <Input value={f.contactPersonName} onChange={e => set('contactPersonName', e.target.value)} placeholder="Juan dela Cruz" />
          </Field>
          <Field label="Phone">
            <Input type="tel" value={f.contactPersonPhone} onChange={e => set('contactPersonPhone', e.target.value)} placeholder="+63 9XX XXX XXXX" />
          </Field>
          <Field label="Email">
            <Input type="email" value={f.contactPersonEmail} onChange={e => set('contactPersonEmail', e.target.value)} placeholder="organizer@example.com" />
          </Field>
        </FormSection>
  </>;

  if (!stepped) {
    return (
      <form onSubmit={submit} noValidate>
        <EditLockNotice lock={lock} />
        <div className="divide-y divide-border">{basics}{dates}{payment}{contact}</div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-5">
          <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
          <Button type="submit" disabled={saving || lock?.canEdit === false}>
            {saving ? 'Saving…' : 'Save tournament'}
          </Button>
        </div>
      </form>
    );
  }

  const current = CREATE_STEPS[step];
  return (
    <form onSubmit={submit} noValidate>
      <StepProgress step={step} reached={reached} onPick={goTo} />
      <div className="mb-2 mt-8 space-y-1">
        <h2 ref={headingRef} tabIndex={-1} className="font-display text-lg font-semibold text-foreground outline-none">{current.title}</h2>
        <p className="max-w-prose text-sm text-muted-foreground">{current.description}</p>
      </div>
      <div className="divide-y divide-border pt-4">
        {[basics, dates, payment, <>{contact}<CreateReview form={f} sport={sport} /></>][step]}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-5">
        {step === 0
          ? <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
          : <Button type="button" variant="outline" onClick={() => goTo(step - 1)}><ArrowLeft size={16} aria-hidden="true" /> Back</Button>}
        <Button type="submit" className="ml-auto" disabled={saving}>
          {step < lastStep ? 'Continue' : saving ? 'Creating…' : 'Create tournament'}
        </Button>
      </div>
    </form>
  );
}

const CREATE_STEPS = [
  { title: 'Basics', description: 'Name the tournament and tell players what to expect.' },
  { title: 'Dates', description: 'When play happens and when players can register. All times are Manila time.' },
  { title: 'Payment', description: 'How approved players pay their entry fee. You can fill this in later.' },
  { title: 'Contact & review', description: 'Who players can reach, then a last look before the draft is saved.' },
];

/** Sign-up style progress, split per step; visited steps stay clickable so organizers can go back and fix things. */
function StepProgress({ step, reached, onPick }) {
  return (
    <nav aria-label="Tournament setup steps">
      <p className="mb-2 text-xs font-medium text-muted-foreground sm:hidden" aria-hidden="true">Step {step + 1} of {CREATE_STEPS.length}: {CREATE_STEPS[step].title}</p>
      <ol className="grid grid-cols-4 gap-2">
        {CREATE_STEPS.map((item, index) => {
          const done = index < step;
          const open = index <= reached && index !== step;
          const label = <>
            <span className={`block h-1.5 rounded-sm motion-safe:transition-colors ${index <= step ? 'bg-brand-accent' : 'bg-border'}`} />
            <span className={`mt-2 hidden items-center gap-1.5 text-xs sm:flex ${index === step ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
              <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] tabular-nums ${index <= step ? 'bg-brand-accent text-white' : 'border border-border'}`}>
                {done ? <Check size={12} aria-hidden="true" /> : index + 1}
              </span>
              <span className="truncate">{item.title}</span>
            </span>
          </>;
          return (
            <li key={item.title} aria-current={index === step ? 'step' : undefined}>
              {open
                ? <button type="button" onClick={() => onPick(index)} className="block w-full rounded-sm text-left hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
                  {label}<span className="sr-only">Go to step {index + 1}: {item.title}</span>
                </button>
                : <div>{label}<span className="sr-only">Step {index + 1}: {item.title}{done ? ', done' : ''}</span></div>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

const PUBLISH_FIELDS = [
  ['venue', 'Venue'], ['description', 'Description'], ['rules', 'Rules'],
  ['posterFile', 'Poster image'],
  ['startsAtDate', 'Start date'], ['endsAtDate', 'End date'],
  ['registrationOpensAtDate', 'Registration opening'], ['registrationClosesAtDate', 'Registration closing'],
  ['contactPersonName', 'Contact name'], ['contactPersonPhone', 'Contact phone'], ['contactPersonEmail', 'Contact email'],
  ['paymentGcashQrFile', 'GCash QR code'],
  ['paymentBankDetails', 'Bank details'], ['paymentPaymentDeadlineDate', 'Payment deadline'], ['paymentRefundPolicyText', 'Refund policy'],
];
const reviewDate = (date, time) => date
  ? `${new Date(`${date}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}${time ? `, ${clock12(time)}` : ''}`
  : null;

/** Last-step summary: what will be saved, and what publishing still needs (drafts can be saved without it). */
function CreateReview({ form, sport }) {
  const missing = PUBLISH_FIELDS.filter(([key]) => {
    // An uploaded file or an already-saved image both satisfy the image rows.
    if (key === 'posterFile') return !form.posterUrl && !form.posterFile;
    if (key === 'paymentGcashQrFile') return !form.paymentGcashQrUrl && !form.paymentGcashQrFile;
    return !form[key];
  }).map(([, label]) => label);
  const rows = [
    ['Tournament', form.name], ['Sport', sportLabel(sport)], ['Venue', form.venue],
    ['Poster', form.posterFile?.name || form.posterUrl],
    ['Description', form.description?.slice(0, 80)], ['Rules', form.rules?.slice(0, 80)],
    ['Starts', reviewDate(form.startsAtDate, form.startsAtTime)], ['Ends', reviewDate(form.endsAtDate, form.endsAtTime)],
    ['Registration opens', reviewDate(form.registrationOpensAtDate, form.registrationOpensAtTime)],
    ['Registration closes', reviewDate(form.registrationClosesAtDate, form.registrationClosesAtTime)],
    ['Contact', [form.contactPersonName, form.contactPersonPhone].filter(Boolean).join(' · ')],
    ['GCash QR', form.paymentGcashQrFile?.name || form.paymentGcashQrUrl],
    ['Bank details', form.paymentBankDetails],
    ['Payment deadline', reviewDate(form.paymentPaymentDeadlineDate, form.paymentPaymentDeadlineTime)],
  ];
  return (
    <section className="grid gap-4 py-6 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-10">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-foreground">Review</h3>
        <p className="text-xs leading-relaxed text-muted-foreground">The tournament is saved as a draft. Players see it only after you publish.</p>
      </div>
      <div className="grid min-w-0 content-start gap-4">
        <dl className="grid gap-x-6 gap-y-3 rounded-lg border border-border p-4 sm:grid-cols-2">
          {rows.map(([term, value]) => (
            <div key={term} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{term}</dt>
              <dd className={`break-words text-sm ${value ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>{value || 'Not set'}</dd>
            </div>
          ))}
        </dl>
        {missing.length
          ? <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">Before you can publish, add: {missing.join(', ')}. You can create the draft now and fill these in later.</p>
          : <p role="status" className="rounded-lg border border-brand-accent/20 bg-brand-accent/5 px-3 py-2 text-sm">Everything needed to publish is filled in. Add categories after you create the tournament.</p>}
      </div>
    </section>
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
        <div className="w-full max-w-sm space-y-1">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="official-from">Visible from</label>
          <DateTimePicker id="official-from" label="Visible from" value={value} onChange={setValue} />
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

const PUBLISH_LABELS = {
  name: 'a name', venue: 'a venue', description: 'a description', rules: 'tournament rules',
  posterUrl: 'a poster image', startsAt: 'a start date', endsAt: 'an end date',
  registrationOpensAt: 'a registration opening', registrationClosesAt: 'a registration closing',
  'contactPerson.name': 'a contact name', 'contactPerson.phone': 'a contact phone', 'contactPerson.email': 'a contact email',
  'payment.gcashQrUrl': 'a GCash QR code', 'payment.bankDetails': 'bank details',
  'payment.paymentDeadline': 'a payment deadline', 'payment.refundPolicyText': 'a refund policy',
};
const DAY_MS = 86400000;

/**
 * Registration and play windows on one to-scale track, so the order of the two is visible at a glance.
 * Flags the common mistake of registration still open when play starts.
 */
function DateTimeline({ tournament: t }) {
  // Read once per mount; the marker only needs day precision.
  const [now] = useState(() => Date.now());
  const windows = [
    { key: 'registration', label: 'Registration', from: t.registrationOpensAt, to: t.registrationClosesAt, bar: 'border-2 border-brand-accent bg-brand-accent/15' },
    { key: 'play', label: 'Play', from: t.startsAt, to: t.endsAt, bar: 'bg-brand-accent' },
  ].filter(item => item.from).map(item => ({ ...item, start: new Date(item.from).getTime(), end: new Date(item.to ?? item.from).getTime() }));

  if (!windows.length) return <p className="text-sm text-muted-foreground">No dates yet. Add the registration window and play dates to see them here.</p>;

  // Pad by a day each side so a one-day window still reads as a bar.
  const min = Math.min(...windows.map(item => item.start)) - DAY_MS;
  const max = Math.max(...windows.map(item => item.end)) + DAY_MS;
  const at = time => ((time - min) / (max - min)) * 100;
  const reg = windows.find(item => item.key === 'registration');
  const play = windows.find(item => item.key === 'play');
  const overlap = reg && play && reg.end > play.start;
  const ordered = [...windows].sort((a, b) => a.start - b.start);

  return (
    <div className="space-y-4">
      <div className="relative mt-5 h-8" role="img" aria-label={ordered.map(item => `${item.label} ${fmt(item.from)} to ${fmt(item.to)}`).join(', ')}>
        <div className="absolute inset-x-0 top-1/2 h-px bg-border" />
        {/* Both windows share one straight lane centred on the axis; play draws last so it stays on top where they meet. */}
        {windows.map(item => (
          <div key={item.key} className={`absolute top-1/2 h-4 -translate-y-1/2 rounded-sm ${item.bar}`}
            style={{ left: `${at(item.start)}%`, width: `${Math.max(at(item.end) - at(item.start), 1.5)}%` }} />
        ))}
        {now > min && now < max && (
          // Overhangs the lane by the same 6px top and bottom; the label sits above, clear of the bars.
          <div className="absolute w-px bg-foreground/60" style={{ left: `${at(now)}%`, top: 'calc(50% - 14px)', bottom: 'calc(50% - 14px)' }}>
            <span className={`absolute bottom-full mb-1 whitespace-nowrap text-[11px] font-medium leading-none text-foreground ${at(now) > 92 ? 'right-0' : at(now) < 8 ? 'left-0' : 'left-0 -translate-x-1/2'}`}>Today</span>
          </div>
        )}
      </div>
      <ol className="grid gap-3 sm:grid-cols-2">
        {ordered.map(item => (
          <li key={item.key} className="flex items-start gap-3">
            <span aria-hidden="true" className={`mt-1 h-3 w-6 shrink-0 rounded-sm ${item.bar}`} />
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-foreground">{item.label}</span>
              <span className="block text-sm tabular-nums text-muted-foreground">{fmt(item.from)} – {fmt(item.to)}</span>
            </span>
          </li>
        ))}
      </ol>
      {overlap && (
        <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">
          Registration closes {fmt(reg.to)}, after play starts on {fmt(play.from)}. Edit the dates so registration closes before play begins.
        </p>
      )}
    </div>
  );
}

function TournamentDetail({ tournament, onBack, onMutate, onArchive }) {
  const t = tournament;
  const isDraft = t.status === 'draft';
  const [editing, setEditing] = useState(false);
  const tournamentLock = useEditLock('tournament', editing ? tournament._id : null, tournament.updatedAt);
  const [saving, setSaving] = useState(false);
  const [acting, setActing] = useState(false);
  const [requestConfirm, confirmDialog] = useConfirm();
  const [tab, setTab] = useTabParam('tab', 'details');
  const detailTabs = [
    { value: 'details', label: 'Details' },
    { value: 'categories', label: 'Categories' },
    { value: 'entries', label: 'Entries' },
    { value: 'co-managers', label: 'Co-managers' },
    ...(isDraft ? [] : [{ value: 'payment', label: 'Publish Players' }]),
    { value: 'scheduling', label: 'Courts' },
    ...(isDraft ? [] : [{ value: 'results', label: 'Results' }]),
    { value: 'audit', label: 'Audit' },
  ];
  const activeTab = detailTabs.some(item => item.value === tab) ? tab : 'details';
  // Edit mode lives in the URL (?edit=details), so Back closes the form and Forward or refresh reopen it.
  // `editing` follows the URL, synced during render so there is no flash; ?edit on a non-draft is ignored.
  const [editStep, openEditStep, closeEditStep] = useUrlStep('edit');
  const urlEditing = editStep === 'details' && isDraft;
  const [syncedEditing, setSyncedEditing] = useState(false);
  if (syncedEditing !== urlEditing) {
    setSyncedEditing(urlEditing);
    setEditing(urlEditing);
  }
  const openEdit = () => openEditStep('details');

  async function handleEdit(body, files) {
    if (!await requestConfirm({ title: 'Save tournament changes?', message: 'Update the tournament details and any selected images.', confirmLabel: 'Save changes' })) return;
    setSaving(true);
    try {
      await tournamentApi.update(t._id, body, t.updatedAt);
      if (files?.posterFile) await tournamentApi.uploadPoster(t._id, files.posterFile);
      if (files?.qrFile) await tournamentApi.uploadPaymentQr(t._id, files.qrFile);
      toast.success('Tournament updated');
      closeEditStep();
      onMutate();
    } catch (e) {
      toast.error(e.message);
    } finally { setSaving(false); }
  }

  async function handlePublish() {
    if (!await requestConfirm({ title: 'Publish this tournament?', message: 'Players will be able to see the tournament and enter during its registration window.', confirmLabel: 'Publish tournament' })) return;
    setActing(true);
    try {
      await tournamentApi.publish(t._id);
      toast.success('Tournament published — now open for registration');
      onMutate();
    } catch (e) {
      toast.error(e.message);
    } finally { setActing(false); }
  }

  async function handleRemove() {
    if (!await requestConfirm({ title: `Remove ${t.name}?`, message: 'The draft and its categories are removed. This cannot be undone.', confirmLabel: 'Remove', tone: 'danger' })) return;
    setActing(true);
    try {
      await tournamentApi.remove(t._id);
      toast.success('Tournament removed');
      onMutate();
      onBack();
    } catch (e) {
      toast.error(e.message);
    } finally { setActing(false); }
  }

  async function handleClose() {
    if (!await confirmCloseRegistration(requestConfirm, t.name)) return;
    setActing(true);
    try {
      await tournamentApi.close(t._id);
      toast.success('Registration closed');
      onMutate();
    } catch (e) {
      toast.error(e.message);
    } finally { setActing(false); }
  }

  async function handleArchive() {
    if (!await requestConfirm(t.archivedAt
      ? { title: 'Unarchive this tournament?', message: 'Return this tournament to your main list.', confirmLabel: 'Unarchive tournament' }
      : { title: 'Archive this tournament?', message: 'Move this tournament to your archived list.', confirmLabel: 'Archive tournament' })) return;
    setActing(true);
    try {
      const { data } = await tournamentApi.archive(t._id, !t.archivedAt);
      toast.success(t.archivedAt ? 'Tournament unarchived' : 'Tournament archived');
      onArchive(data);
    } catch (e) {
      toast.error(e.message);
    } finally { setActing(false); }
  }

  const missingForPublish = missingPublishFields(t).map(field => PUBLISH_LABELS[field] ?? field);
  const contact = t.contactPerson ?? {};

  return (
    <div className="space-y-6">
      {confirmDialog}
      <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent" onClick={onBack}>
        <ArrowLeft size={14} aria-hidden="true" /> All tournaments
      </Button>

      {t.posterUrl && !editing && (
        <img src={t.posterUrl} alt={`${t.name} poster`} className="max-h-56 w-full rounded-lg object-cover" />
      )}

      <header className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0 space-y-1.5">
          <p className="text-xs font-semibold text-brand-accent sm:text-[13px]">Events</p>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="break-words font-display text-2xl font-bold tracking-tight text-brand-text">{t.name}</h1>
            <TournamentStatus tournament={t} />
            {t.archivedAt && <StatusPill tone="neutral">Archived</StatusPill>}
          </div>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><Trophy size={14} aria-hidden="true" className="text-brand-accent" />{sportLabel(sportOf(t))}</span>
            {t.venue && <span className="inline-flex min-w-0 items-center gap-1.5"><MapPin size={14} aria-hidden="true" className="shrink-0 text-brand-accent" /><span className="break-words">{t.venue}</span></span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 md:justify-end">
          {isDraft && (
            <Button variant="outline" onClick={() => (editing ? closeEditStep() : openEdit())}>
              {editing ? 'Cancel edit' : <><Pencil size={15} aria-hidden="true" /> Edit details</>}
            </Button>
          )}
          {isDraft && canPublish(t) && !editing && (
            <Button disabled={acting} onClick={handlePublish}>{acting ? 'Publishing…' : 'Publish'}</Button>
          )}
          {isDraft && !editing && (
            <Button variant="destructive" disabled={acting} onClick={handleRemove}>{acting ? 'Removing…' : 'Remove'}</Button>
          )}
          {t.status === 'open' && !editing && (
            <Button variant="outline" disabled={acting} onClick={handleClose}>{acting ? 'Closing…' : 'Close registration'}</Button>
          )}
          {['cancelled', 'completed'].includes(t.status) && !editing && (
            <Button variant="outline" disabled={acting} onClick={handleArchive}>
              {acting ? 'Saving…' : t.archivedAt ? 'Unarchive' : 'Archive'}
            </Button>
          )}
        </div>
      </header>

      {isDraft && !editing && missingForPublish.length > 0 && (
        <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
          To publish, add {missingForPublish.join(', ').replace(/, ([^,]*)$/, ' and $1')}. <button type="button" className="font-medium text-brand-accent underline-offset-2 hover:underline" onClick={openEdit}>Edit details</button>
        </p>
      )}

      {editing ? (
        <Card><CardContent className="pt-6">
          <TournamentForm initial={tournamentToForm(t)} onSave={handleEdit} onCancel={closeEditStep} saving={saving} lock={tournamentLock} />
        </CardContent></Card>
      ) : (
        <div className="space-y-5">
          <TournamentStatusActions key={`${t._id}-${t.status}`} tournament={t} onMutate={onMutate} />
          {t.status === 'postponed' && t.postponement && (
            <p className="rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
              Postponed to {fmt(t.startsAt)} – {fmt(t.endsAt)}.{t.postponement.reason ? ` Reason: ${t.postponement.reason}` : ''}
            </p>
          )}
          {t.status === 'cancelled' && (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              Cancelled{t.cancellationReason ? `: ${t.cancellationReason}` : ''}. Record refunds under Payments, then Refunds.
            </p>
          )}

          <SubTabs tabs={detailTabs} value={activeTab} onChange={value => setTab(value, { push: true })} label="Tournament sections" />

          {activeTab === 'details' && (
            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Timeline</CardTitle>
                  <CardDescription>Registration and play, drawn to scale. Times are Manila time.</CardDescription>
                </CardHeader>
                <CardContent><DateTimeline tournament={t} /></CardContent>
              </Card>

              <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,320px)]">
                <Card>
                  <CardHeader><CardTitle>About this tournament</CardTitle></CardHeader>
                  <CardContent className="space-y-6">
                    {!t.description && !t.rules && <p className="text-sm text-muted-foreground">No description or rules yet. Players read these before they register, so add them before you publish.</p>}
                    {t.description && <section className="space-y-1.5"><h3 className="text-sm font-semibold text-foreground">Description</h3><p className="max-w-prose whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/90">{t.description}</p></section>}
                    {t.rules && <section className="space-y-1.5"><h3 className="text-sm font-semibold text-foreground">Rules</h3><p className="max-w-prose whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground/90">{t.rules}</p></section>}
                  </CardContent>
                </Card>

                <Card size="sm">
                  <CardContent className="space-y-5">
                    <dl className="grid gap-3 text-sm">
                      <div className="flex items-baseline justify-between gap-3"><dt className="text-muted-foreground">Category limit</dt><dd className="font-medium tabular-nums text-foreground">{t.perPlayerCategoryLimit ? `${t.perPlayerCategoryLimit} per player` : 'No limit'}</dd></div>
                      <div className="flex items-baseline justify-between gap-3"><dt className="text-muted-foreground">Jersey</dt><dd className="font-medium text-foreground">{t.jerseyOption ? 'Offered' : 'Not offered'}</dd></div>
                    </dl>
                    <section className="space-y-2 border-t border-border pt-4">
                      <h3 className="text-sm font-semibold text-foreground">Contact</h3>
                      {contact.name || contact.phone || contact.email ? (
                        <ul className="space-y-1.5 text-sm">
                          {contact.name && <li className="flex items-center gap-2 break-words text-foreground"><UserRound size={14} aria-hidden="true" className="shrink-0 text-muted-foreground" />{contact.name}</li>}
                          {contact.phone && <li><a href={`tel:${contact.phone.replace(/\s+/g, '')}`} className="flex items-center gap-2 break-all text-brand-accent hover:underline"><Phone size={14} aria-hidden="true" className="shrink-0" />{contact.phone}</a></li>}
                          {contact.email && <li><a href={`mailto:${contact.email}`} className="flex items-center gap-2 break-all text-brand-accent hover:underline"><Mail size={14} aria-hidden="true" className="shrink-0" />{contact.email}</a></li>}
                        </ul>
                      ) : <p className="text-sm text-muted-foreground">No contact person yet.</p>}
                    </section>
                    <TournamentEditionPicker tournament={t} onMutate={onMutate} />
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {activeTab !== 'details' && <Card><CardContent className="pt-6">
            {activeTab === 'categories' && (
              <CategoriesPanel tournamentId={t._id} isDraft={isDraft} sport={sportOf(t)} canEdit={CATEGORY_EDITABLE_STATUSES.includes(t.status)} status={t.status} />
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
          </CardContent></Card>}
        </div>
      )}
    </div>
  );
}

// ── main page ─────────────────────────────────────────────────────────────────

const TOURNAMENT_PARAMS = { view: 'list', id: '' }; // view: 'list' | 'detail' | 'create'

export default function TournamentsPage() {
  const [collectionView, setCollectionView] = useCollectionView('organizer-tournaments');
  const current = useCurrentTournament();
  const [tournaments, setTournaments] = useState(null);
  // The view lives in the URL so Back (the browser's and the page's own) returns from a tournament to the list.
  // Opening one from the list adds a history entry; other view changes replace the current one.
  const [{ view, id: urlId }, setParams] = useUrlParams(TOURNAMENT_PARAMS);
  const location = useLocation();
  const navigate = useNavigate();
  const setView = next => {
    // Tabs, the edit form and dialogs each add history entries; skip all of them to land on the list as it was left.
    if (next === 'list' && location.state?.fromList) navigate(-((location.state.inPageDepth ?? 0) + 1));
    // Without a list entry to return to (direct link, refresh in a new tab), show the list in place,
    // dropping the detail's tab, edit and action params.
    else if (next === 'list') navigate('/organizer/tournaments', { replace: true });
    else setParams({ view: next }, view === 'list' ? { push: true, state: { fromList: true } } : {});
  };
  // The server sets the sport from the organizer account; this only picks the matching form.
  const { currentUser } = useAuth();
  const organizerSport = currentUser?.organizerSport ?? 'badminton';
  const [selectedId, setSelectedId] = useState(null);
  const [archiveUpdate, setArchiveUpdate] = useState(null);
  const [saving, setSaving] = useState(false);
  // selectedId follows the URL, so Back, Forward and refresh show the right tournament (synced during render,
  // no flash); picking one writes it to the URL. Clearing it is left to the navigation that leaves the detail.
  const [seenUrlId, setSeenUrlId] = useState(null);
  if (seenUrlId !== urlId) {
    setSeenUrlId(urlId);
    setSelectedId(urlId || null);
  }
  useEffect(() => {
    if (selectedId && selectedId !== urlId) setParams({ id: selectedId });
  }, [selectedId, urlId, setParams]);
  const [acting, setActing] = useState({});
  const [requestConfirm, confirmDialog] = useConfirm();
  const [page, setPage] = useState(0);
  const [showArchived, setShowArchived] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await tournamentApi.mine(showArchived ? { archived: 'true' } : {});
      setTournaments(res?.data ?? []);
    } catch (e) {
      toast.error(e.message);
    }
  }, [showArchived]);

  useEffect(() => {
    let active = true;
    tournamentApi.mine(showArchived ? { archived: 'true' } : {})
      .then(res => { if (active) setTournaments(res?.data ?? []); })
      .catch(e => { if (active) toast.error(e.message); });
    return () => { active = false; };
  }, [showArchived]);

  const selected = tournaments?.find(tournament => tournament._id === selectedId)
    ?? (archiveUpdate?._id === selectedId ? archiveUpdate : null);
  const listPageCount = Math.max(1, Math.ceil((tournaments?.length ?? 0) / LIST_PAGE_SIZE));
  const listPage = Math.min(page, listPageCount - 1);
  const pageTournaments = (tournaments ?? []).slice(listPage * LIST_PAGE_SIZE, listPage * LIST_PAGE_SIZE + LIST_PAGE_SIZE);

  async function handleCreate(body, files) {
    if (!await requestConfirm({ title: 'Create the tournament draft?', message: 'Save the reviewed details and selected images as a draft.', confirmLabel: 'Create draft' })) return;
    setSaving(true);
    try {
      const res = await tournamentApi.create(body);
      const created = res?.data;
      toast.success('Tournament created as draft');
      if (created) {
        try {
          if (files?.posterFile) await tournamentApi.uploadPoster(created._id, files.posterFile);
          if (files?.qrFile) await tournamentApi.uploadPaymentQr(created._id, files.qrFile);
        } catch (e) {
          toast.error(`Tournament saved, but an image upload failed: ${e.message}`);
        }
        await load();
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
    if (!await requestConfirm({ title: 'Publish this tournament?', message: 'Players will be able to see the tournament and enter during its registration window.', confirmLabel: 'Publish tournament' })) return;
    setActing(a => ({ ...a, [id]: true }));
    try {
      await tournamentApi.publish(id);
      toast.success('Tournament published');
      load();
    } catch (e) {
      toast.error(e.message);
    } finally { setActing(a => ({ ...a, [id]: false })); }
  }

  async function handleClose(id, name) {
    if (!await confirmCloseRegistration(requestConfirm, name)) return;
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
        {confirmDialog}
        <PageHeader title={`Create ${sportLabel(organizerSport).toLowerCase()} tournament`}
          description={`Your organizer account is for ${sportLabel(organizerSport).toLowerCase()} tournaments. Fill in the details; you can publish later once everything is ready.`} />
        {/* Older accounts have no saved sport and default to badminton; offer the choice without blocking the badminton form. */}
        {currentUser?.organizerSportChosen === false && (
          <Card>
            <CardContent className="pt-6"><OrganizerSportPicker /></CardContent>
          </Card>
        )}
        <Card>
          <CardContent className="pt-6">
            <TournamentForm stepped sport={organizerSport} onSave={handleCreate} onCancel={() => setView('list')} saving={saving} />
          </CardContent>
        </Card>
      </Page>
    );
  }

  if (view === 'detail' && selected) {
    return (
      <Page>
        <TournamentDetail
          tournament={selected}
          onBack={() => { setView('list'); setSelectedId(null); setArchiveUpdate(null); }}
          onMutate={() => load()}
          onArchive={updated => { setArchiveUpdate(updated); load(); }}
        />
      </Page>
    );
  }

  // ── list view ───────────────────────────────────────────────────────────────
  return (
    <Page>
      {confirmDialog}
      <PageHeader
        title="Tournaments"
        description="Create events and manage them from draft to finals."
        actions={<>
          {tournaments?.length > 0 && <CollectionViewToggle view={collectionView} onChange={setCollectionView} label="Tournament layout" />}
          <Button variant={showArchived ? 'default' : 'outline'} className="w-fit" onClick={() => { setShowArchived(v => !v); setPage(0); }}>
            {showArchived ? 'Hide archived' : 'Show archived'}
          </Button>
          <Button className="w-fit" onClick={() => setView('create')}>
            <Plus size={16} /> Create tournament
          </Button>
        </>}
      />

      {tournaments === null ? (
        <div role="status" aria-label="Loading tournaments" className="card-collection grid gap-4 lg:grid-cols-2" data-view={collectionView}><Skeleton className="h-44 w-full" /><Skeleton className="h-44 w-full" /></div>
      ) : tournaments.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-sm text-muted-foreground">No tournaments yet. Create your first one above.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="card-collection grid gap-4 lg:grid-cols-2" data-view={collectionView} data-list-rows>
          {pageTournaments.map(t => (
            <Card key={t._id} className="overflow-hidden">
              {t.posterUrl && (
                <img src={t.posterUrl} alt="" aria-hidden="true" className="h-36 w-full object-cover" />
              )}
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <CardTitle className="min-w-0 break-words">{t.name}</CardTitle>
                  <span className="flex shrink-0 flex-wrap justify-end gap-1">
                    <TournamentStatus tournament={t} />
                    {t.archivedAt && <StatusPill tone="neutral">Archived</StatusPill>}
                  </span>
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
                    <Button variant="outline" size="sm" className="hover:border-brand-accent/60 hover:text-brand-accent"
                      onClick={() => { setSelectedId(t._id); setView('detail'); current?.setCurrent(t._id).catch(() => {}); }}>
                      Manage
                    </Button>
                    {t.status === 'draft' && canPublish(t) && (
                      <Button size="sm"
                        disabled={acting[t._id]} onClick={() => handlePublish(t._id)}>
                        {acting[t._id] ? '…' : 'Publish'}
                      </Button>
                    )}
                    {t.status === 'open' && (
                      <Button size="sm" variant="outline" disabled={acting[t._id]}
                        onClick={() => handleClose(t._id, t.name)}>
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
