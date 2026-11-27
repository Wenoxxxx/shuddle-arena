import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { FormSelect } from '../ui/FormSelect';
import { Search } from 'lucide-react';
import DatePicker from '../shared/DatePicker';
import SuffixField from '../profile/SuffixField';
import InitialsAvatar from '../profile/InitialsAvatar';
import { entryApi } from '../../lib/api';
import { dateKey } from '../../lib/calendar-date';
import { useConfirm } from '../../hooks/use-confirm';

const GUEST_DOCS = [
  { value: 'valid_id', label: 'Valid ID photo' },
  { value: 'birth_certificate', label: 'Birth certificate' },
  { value: 'guardian_id', label: 'Guardian ID (under 18 with relative/other)' },
];

export default function EntryForm({ tournament, category, onClose, onSubmitted }) {
  const [teamName, setTeamName] = useState('');
  const [step, setStep] = useState(category.type === 'doubles' ? 'partner' : 'registrant');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [notices, setNotices] = useState([]);
  const [picked, setPicked] = useState(null);
  const [guestCheck, setGuestCheck] = useState({ firstName: '', lastName: '', birthdate: '' });
  const [warningAck, setWarningAck] = useState(false);
  const [guest, setGuest] = useState({ firstName: '', lastName: '', middleName: '', suffix: '', birthdate: '', sex: '', cityCode: '', cityName: '', team: '', relationship: '', consent: false });
  const [earlierGuests, setEarlierGuests] = useState([]);
  const [createdEntry, setCreatedEntry] = useState(null);
  const [guestDocs, setGuestDocs] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [requestConfirm, confirmDialog] = useConfirm();

  useEffect(() => {
    if (step !== 'search' || query.trim().length < 2) return undefined;
    const timer = setTimeout(() => {
      entryApi.partnerSearch(query.trim())
        .then(({ data, meta }) => { setResults(data ?? []); setNotices(meta?.notices ?? []); })
        .catch(failure => toast.error(failure.message));
    }, 300);
    return () => clearTimeout(timer);
  }, [step, query]);

  useEffect(() => {
    if (step !== 'guest') return;
    entryApi.mine({}).then(({ data }) => {
      const mine = (data ?? []).filter(entry => String(entry.tournament?._id ?? entry.tournamentId) === String(tournament._id));
      setEarlierGuests(mine.flatMap(entry => entry.guests ?? []));
    }).catch(() => {});
  }, [step, tournament._id]);

  const startGuestCheck = async event => {
    event.preventDefault();
    setFormError('');
    if (!guestCheck.firstName.trim() || !guestCheck.lastName.trim()) {
      setFormError('Enter the guest first and last name.');
      return;
    }
    setSubmitting(true);
    try {
      await entryApi.guestCheck(tournament._id, guestCheck);
      setStep('guest-warning');
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setSubmitting(false);
    }
  };

  const createGuestEntry = async event => {
    event.preventDefault();
    setFormError('');
    if (!guest.consent) { setFormError('Confirm you are authorized to register this person and share their data.'); return; }
    if (!guest.firstName.trim() || !guest.lastName.trim() || !guest.cityName.trim()) {
      setFormError('Enter the guest first name, last name and city.');
      return;
    }
    if (!await requestConfirm({ title: 'Submit this guest entry?', message: 'Share the guest’s details with the organizer for entry review.', confirmLabel: 'Submit guest entry' })) return;
    setSubmitting(true);
    try {
      const { data } = await entryApi.create(tournament._id, {
        categoryId: category._id,
        ...(teamName.trim() ? { teamName: teamName.trim() } : guest.team ? { teamName: guest.team } : {}),
        guests: [{ ...guest, warningAcknowledged: true }],
      });
      setCreatedEntry(data);
      setStep('guest-docs');
      toast.success('Guest entry submitted for review');
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setSubmitting(false);
    }
  };

  const uploadGuestDoc = async (kind, file) => {
    if (!file || !createdEntry) return;
    if (!await requestConfirm({ title: 'Upload this guest document?', message: `Share ${file.name} with the tournament organizer for review.`, confirmLabel: 'Upload document' })) return;
    try {
      await entryApi.uploadGuestDocument(createdEntry._id, 0, kind, file);
      setGuestDocs(current => ({ ...current, [kind]: true }));
      toast.success('Guest document uploaded');
    } catch (failure) {
      toast.error(failure.message);
    }
  };

  const submitAccountEntry = async () => {
    setFormError('');
    if (category.type === 'doubles' && !picked) { setFormError('Select a partner account for doubles.'); return; }
    if (!await requestConfirm(picked
      ? { title: 'Send this entry invitation?', message: `Invite ${picked.name} to confirm their participation before organizer review.`, confirmLabel: 'Send invitation' }
      : { title: 'Submit your tournament entry?', message: 'Send your entry to the organizer for review.', confirmLabel: 'Submit entry' })) return;
    setSubmitting(true);
    try {
      const body = { categoryId: category._id, ...(teamName.trim() ? { teamName: teamName.trim() } : {}) };
      if (category.type === 'doubles') {
        body.partnerId = picked.id;
      } else if (picked) {
        body.registrantId = picked.id;
      }
      const { data } = await entryApi.create(tournament._id, body);
      toast.success(data.status === 'pending_invitee' || data.status === 'pending_partner' ? 'Invite sent' : 'Entry submitted for review');
      onSubmitted?.(data);
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setSubmitting(false);
    }
  };

  const applyEarlierGuest = value => {
    const found = earlierGuests[Number(value)];
    if (!found) return;
    setGuest(current => ({
      ...current,
      firstName: found.firstName ?? '', lastName: found.lastName ?? '', middleName: found.middleName ?? '',
      suffix: found.suffix ?? '', birthdate: found.birthdate ? new Date(found.birthdate).toISOString().slice(0, 10) : '',
      sex: found.sex ?? '', cityCode: found.cityCode ?? '', cityName: found.cityName ?? '', team: found.teamName ?? '',
      relationship: found.relationship ?? '',
    }));
  };

  return (
    <Card className="border-brand-accent/30 bg-card shadow-sm">
      {confirmDialog}
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="font-display text-lg text-foreground">
              Enter {category.type === 'doubles' ? "Men's Doubles" : "Men's Singles"}
            </CardTitle>
            <CardDescription>
              {category.type === 'doubles'
                ? 'Search a verified Tournament Player as your partner. They must accept within 48 hours.'
                : 'Register yourself, another verified player, or a guest with no account.'}
            </CardDescription>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Close entry form" onClick={onClose}>✕</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <Label className="grid gap-1.5 text-sm font-medium text-foreground">
          Team or club (optional)
          <Input value={teamName} onChange={event => setTeamName(event.target.value)} placeholder="Defaults to your profile team" maxLength={120} />
        </Label>

        {category.type === 'singles' && (step === 'registrant' || step === 'search') && (
          <div className="space-y-2">
            <div className="flex gap-2">
              <Button type="button" size="sm" variant={picked ? 'default' : 'outline'} onClick={() => setStep('search')}>Register another player</Button>
            </div>
            {picked && (
              <p className="text-sm text-muted-foreground">Registering {picked.name}. They must accept within 48 hours, and you pay the full fee. <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => setPicked(null)}>Change</Button></p>
            )}
          </div>
        )}

        {(step === 'search' || (category.type === 'doubles' && step === 'partner')) && (
          <div className="space-y-2">
            <Label className="grid gap-1.5 text-sm font-medium text-foreground">
              {category.type === 'doubles' ? 'Partner' : 'Player'} (name, Tournament Player ID, or exact email · min 3 letters)
              <span className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
                <Input className="pl-10" value={query} onChange={event => { setQuery(event.target.value); if (event.target.value.trim().length < 2) { setResults([]); setNotices([]); } }} placeholder="Search a verified player" />
              </span>
            </Label>
            {query.trim().length >= 2 && (
              <div className="overflow-hidden rounded-lg border border-border">
                {results.length === 0
                  ? <p className="p-3 text-sm text-muted-foreground">No verified players found.</p>
                  : results.map(player => (
                    <button key={player.id} type="button" className="flex w-full items-center justify-between gap-3 border-b border-border p-3 text-left text-sm last:border-0 hover:bg-muted/40" onClick={() => { setPicked(player); setQuery(''); setResults([]); setStep('confirm'); }}>
                      <span className="flex min-w-0 items-center gap-2"><InitialsAvatar name={player.name} profile={player} /> <span className="truncate">{player.name}</span></span>
                      <span className="shrink-0 text-xs text-muted-foreground">{player.age != null ? `${player.age} · ` : ''}{player.city || '—'} · {player.team || 'No team'}</span>
                    </button>
                  ))}
                {category.type === 'singles' && (
                  <button type="button" className="w-full p-3 text-left text-sm text-brand-accent hover:bg-muted/40" onClick={() => setStep('guest-check')}>
                    This player has no account →
                  </button>
                )}
              </div>
            )}
            {notices.map(notice => <p key={notice} className="text-xs text-amber-700 dark:text-amber-400">{notice}</p>)}
          </div>
        )}

        {step === 'confirm' && picked && (
          <div className="space-y-2 rounded-xl border border-border p-4">
            <p className="font-medium">Invite this player?</p>
            <p className="text-sm text-muted-foreground">{picked.name}{picked.age != null ? `, ${picked.age}` : ''} · {picked.city || '—'} · {picked.team || 'No team'}</p>
            <div className="flex gap-2">
              <Button size="sm" disabled={submitting} onClick={submitAccountEntry}>Send invite</Button>
              <Button size="sm" variant="outline" onClick={() => { setPicked(null); setStep(category.type === 'doubles' ? 'partner' : 'search'); }}>Back</Button>
            </div>
          </div>
        )}

        {step === 'guest-check' && (
          <form className="space-y-3 rounded-xl border border-border p-4" onSubmit={startGuestCheck} noValidate>
            <p className="font-medium">Guest check</p>
            <p className="text-xs text-muted-foreground">Enter the name and birthdate first. Registration continues only when no account matches.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Label className="grid gap-1.5 text-sm">First name<Input required value={guestCheck.firstName} onChange={event => setGuestCheck({ ...guestCheck, firstName: event.target.value })} /></Label>
              <Label className="grid gap-1.5 text-sm">Last name<Input required value={guestCheck.lastName} onChange={event => setGuestCheck({ ...guestCheck, lastName: event.target.value })} /></Label>
              <Label className="grid gap-1.5 text-sm">Birthdate<DatePicker value={guestCheck.birthdate} max={dateKey(new Date())} startView="decade" showToday={false} onChange={value => setGuestCheck({ ...guestCheck, birthdate: value })} /></Label>
            </div>
            <Button type="submit" size="sm" disabled={submitting}>Check for an account</Button>
          </form>
        )}

        {step === 'guest-warning' && (
          <div className="space-y-3 rounded-xl border border-border p-4">
            <p className="font-medium">No account found</p>
            <p className="text-sm text-muted-foreground">Tournament history will not be recorded for guests. Their results appear in this tournament only, and all notifications go to you.</p>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={warningAck} onChange={event => setWarningAck(event.target.checked)} />
              I understand guest results stay in this tournament only.
            </label>
            <Button size="sm" disabled={!warningAck} onClick={() => setStep('guest')}>Continue with guest form</Button>
          </div>
        )}

        {step === 'guest' && (
          <form className="space-y-3 rounded-xl border border-border p-4" onSubmit={createGuestEntry} noValidate>
            <p className="font-medium">Guest form</p>
            {earlierGuests.length > 0 && (
              <Label className="grid gap-1.5 text-sm">Use details from my earlier guest entry in this tournament
                <select className="h-10 rounded-lg border border-border bg-background px-3" defaultValue="" onChange={event => applyEarlierGuest(event.target.value)}>
                  <option value="">Enter manually…</option>
                  {earlierGuests.map((item, index) => <option key={index} value={index}>{item.firstName} {item.lastName}</option>)}
                </select>
              </Label>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Label className="grid gap-1.5 text-sm">First name<Input required value={guest.firstName} onChange={event => setGuest({ ...guest, firstName: event.target.value })} /></Label>
              <Label className="grid gap-1.5 text-sm">Last name<Input required value={guest.lastName} onChange={event => setGuest({ ...guest, lastName: event.target.value })} /></Label>
              <Label className="grid gap-1.5 text-sm">Middle name (optional)<Input value={guest.middleName} onChange={event => setGuest({ ...guest, middleName: event.target.value })} /></Label>
              <SuffixField value={guest.suffix} onChange={event => setGuest({ ...guest, suffix: event.target.value })} />
              <Label className="grid gap-1.5 text-sm">Birthdate<DatePicker value={guest.birthdate} max={dateKey(new Date())} startView="decade" showToday={false} onChange={value => setGuest({ ...guest, birthdate: value })} /></Label>
              <Label className="grid gap-1.5 text-sm">Sex<FormSelect label="Sex" value={guest.sex || 'none'} onValueChange={value => setGuest({ ...guest, sex: value === 'none' ? '' : value })} options={[{ value: 'none', label: 'Select sex' }, { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} /></Label>
              <Label className="grid gap-1.5 text-sm">City / municipality<Input required value={guest.cityName} placeholder="For place separation" onChange={event => setGuest({ ...guest, cityName: event.target.value, cityCode: event.target.value })} /></Label>
              <Label className="grid gap-1.5 text-sm">Team (optional)<Input value={guest.team} maxLength={120} onChange={event => setGuest({ ...guest, team: event.target.value })} /></Label>
              <Label className="grid gap-1.5 text-sm">Relationship (under 18)<FormSelect label="Relationship" value={guest.relationship || 'none'} onValueChange={value => setGuest({ ...guest, relationship: value === 'none' ? '' : value })} options={[{ value: 'none', label: 'Select relationship' }, { value: 'parent', label: 'Parent' }, { value: 'guardian', label: 'Guardian' }, { value: 'coach', label: 'Coach' }, { value: 'relative', label: 'Relative' }, { value: 'other', label: 'Other' }]} /></Label>
            </div>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={guest.consent} onChange={event => setGuest({ ...guest, consent: event.target.checked })} />
              I am authorized to register this person and share their data.
            </label>
            <Button type="submit" size="sm" disabled={submitting}>Register guest</Button>
          </form>
        )}

        {step === 'guest-docs' && createdEntry && (
          <div className="space-y-2 rounded-xl border border-border p-4">
            <p className="font-medium">Guest documents</p>
            <p className="text-xs text-muted-foreground">Upload now; the organizer validates them at review. Birth certificate is required for age-group categories.</p>
            {GUEST_DOCS.map(doc => (
              <div key={doc.value} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
                <span>{doc.label} {guestDocs[doc.value] ? <span className="text-brand-accent">· Uploaded</span> : <span className="text-muted-foreground">· Missing</span>}</span>
                <label className="cursor-pointer rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-muted">
                  {guestDocs[doc.value] ? 'Replace' : 'Upload'}
                  <input type="file" className="hidden" accept="image/*,.pdf" onChange={event => uploadGuestDoc(doc.value, event.target.files?.[0])} />
                </label>
              </div>
            ))}
            <Button size="sm" variant="outline" onClick={() => onSubmitted?.(createdEntry)}>Done</Button>
          </div>
        )}

        {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}

        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          {category.type === 'singles' && !picked && step !== 'guest-docs' && (
            <Button type="button" size="sm" className="bg-brand-accent text-white hover:bg-[#094d12]" disabled={submitting} onClick={submitAccountEntry}>
              {submitting ? 'Submitting…' : 'Submit entry'}
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" disabled={submitting} onClick={onClose}>Cancel</Button>
        </div>
      </CardContent>
    </Card>
  );
}
