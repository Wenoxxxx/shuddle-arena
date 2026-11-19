import PrivatePicture from './PrivatePicture';
import SuffixField from './SuffixField';
import { playerName } from '../../../../shared/player-name.mjs';
import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, FileCheck2, FileText, Plus, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Separator } from '../../components/ui/separator';
import DatePicker from '../../components/shared/DatePicker';
import { profileApi } from '../../lib/api';
import { dateKey } from '../../lib/calendar-date';

const RELATIONSHIPS = [
  { value: 'parent', label: 'Parent' },
  { value: 'guardian', label: 'Guardian' },
  { value: 'coach', label: 'Coach' },
  { value: 'relative', label: 'Relative' },
  { value: 'other', label: 'Other' },
];

const DOCUMENT_KINDS = [
  { value: 'valid_id', label: 'Valid ID' },
  { value: 'school_id', label: 'School ID (under 18)' },
  { value: 'birth_certificate', label: 'Birth certificate' },
  { value: 'guardian_id', label: "Guardian's ID" },
];

const blank = {
  firstName: '', lastName: '', middleInitial: '', suffix: '', birthdate: '', sex: '', team: '',
  phone: '', contactEmail: '', relationship: 'parent',
  regionCode: '', provinceCode: '', cityCode: '', barangayCode: '',
};

const dateValue = value => (value ? new Date(value).toISOString().slice(0, 10) : '');

function formFromPlayer(player) {
  const profile = player?.profile ?? {};
  const address = profile.address ?? {};
  return {
    ...blank,
    firstName: profile.firstName ?? '',
    lastName: profile.lastName ?? '',
    suffix: profile.suffix ?? '',
    middleInitial: profile.middleInitial ?? '',
    birthdate: dateValue(profile.birthdate),
    sex: profile.sex ?? '',
    team: profile.team ?? '',
    phone: profile.phone ?? '',
    contactEmail: profile.contactEmail ?? '',
    relationship: player?.relationship || 'parent',
    regionCode: address.regionCode ?? '',
    provinceCode: address.provinceCode ?? '',
    cityCode: address.cityCode ?? '',
    barangayCode: address.barangayCode ?? '',
  };
}

function Field({ id, label, hint, children }) {
  return <div className="grid content-start gap-2">
    <Label htmlFor={id}>{label}</Label>
    {children}
    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
  </div>;
}

function PlayerForm({ player, onDone, onCancel }) {
  const [form, setForm] = useState(() => player ? formFromPlayer(player) : blank);
  const [consent, setConsent] = useState(Boolean(player));
  const [options, setOptions] = useState({ regions: [], provinces: [], cities: [], barangays: [] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    profileApi.regions().then(({ data }) => { if (active) setOptions(current => ({ ...current, regions: data ?? [] })); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!form.regionCode) return undefined;
    let active = true;
    profileApi.provinces(form.regionCode).then(({ data }) => { if (active) setOptions(current => ({ ...current, provinces: data ?? [] })); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [form.regionCode]);
  useEffect(() => {
    if (!form.provinceCode) return undefined;
    let active = true;
    profileApi.cities(form.provinceCode).then(({ data }) => { if (active) setOptions(current => ({ ...current, cities: data ?? [] })); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [form.provinceCode]);
  useEffect(() => {
    if (!form.cityCode) return undefined;
    let active = true;
    profileApi.barangays(form.cityCode).then(({ data }) => { if (active) setOptions(current => ({ ...current, barangays: data ?? [] })); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [form.cityCode]);

  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const updateAddress = (key, value) => setForm(current => {
    if (key === 'regionCode') return { ...current, regionCode: value, provinceCode: '', cityCode: '', barangayCode: '' };
    if (key === 'provinceCode') return { ...current, provinceCode: value, cityCode: '', barangayCode: '' };
    if (key === 'cityCode') return { ...current, cityCode: value, barangayCode: '' };
    return { ...current, [key]: value };
  });

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (![form.regionCode, form.provinceCode, form.cityCode, form.barangayCode].every(Boolean)) {
      setError('Select a region, province, city, and barangay.');
      return;
    }
    if (!consent) { setError('Confirm that you are authorized to register this person.'); return; }
    const body = {
      firstName: form.firstName,
      lastName: form.lastName,
      suffix: form.suffix,
      middleInitial: form.middleInitial,
      birthdate: form.birthdate,
      sex: form.sex,
      team: form.team,
      phone: form.phone,
      contactEmail: form.contactEmail,
      relationship: form.relationship,
      address: {
        regionCode: form.regionCode,
        provinceCode: form.provinceCode,
        cityCode: form.cityCode,
        barangayCode: form.barangayCode,
      },
      ...(player ? {} : { consent: true }),
    };
    setSaving(true);
    try {
      if (player) await profileApi.updateManagedPlayer(player.id, body);
      else await profileApi.createManagedPlayer(body);
      toast.success(player ? 'Player updated' : 'Player added');
      onDone();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-border p-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_5rem_7rem]">
        <Field id={`managed-first-${player?.id ?? 'new'}`} label="First name"><Input id={`managed-first-${player?.id ?? 'new'}`} required value={form.firstName} onChange={event => update('firstName', event.target.value)} /></Field>
        <Field id={`managed-last-${player?.id ?? 'new'}`} label="Last name"><Input id={`managed-last-${player?.id ?? 'new'}`} required value={form.lastName} onChange={event => update('lastName', event.target.value)} /></Field>
        <Field id={`managed-mi-${player?.id ?? 'new'}`} label="M.I."><Input id={`managed-mi-${player?.id ?? 'new'}`} maxLength={5} value={form.middleInitial} onChange={event => update('middleInitial', event.target.value)} /></Field>
        <SuffixField value={form.suffix} onChange={event => update('suffix', event.target.value)} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id={`managed-birth-${player?.id ?? 'new'}`} label="Birthdate">
          <DatePicker id={`managed-birth-${player?.id ?? 'new'}`} value={form.birthdate} max={dateKey(new Date())} startView="decade" showToday={false} placeholder="Select birthdate" onChange={value => update('birthdate', value)} />
        </Field>
        <Field label="Sex">
          <FormSelect label="Sex" value={form.sex || 'none'} onValueChange={value => update('sex', value === 'none' ? '' : value)} options={[{ value: 'none', label: 'Select sex' }, { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
        </Field>
        <Field label="Your relationship">
          <FormSelect label="Your relationship" value={form.relationship} onValueChange={value => update('relationship', value)} options={RELATIONSHIPS} />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`managed-team-${player?.id ?? 'new'}`} label="Team or club (optional)"><Input id={`managed-team-${player?.id ?? 'new'}`} value={form.team} onChange={event => update('team', event.target.value)} maxLength={120} /></Field>
        <Field id={`managed-phone-${player?.id ?? 'new'}`} label="Contact number (optional)" hint="Defaults to your contact if left blank."><Input id={`managed-phone-${player?.id ?? 'new'}`} type="tel" value={form.phone} onChange={event => update('phone', event.target.value)} /></Field>
        <Field id={`managed-email-${player?.id ?? 'new'}`} label="Contact email (optional)" hint="Defaults to your account email if left blank."><Input id={`managed-email-${player?.id ?? 'new'}`} type="email" value={form.contactEmail} onChange={event => update('contactEmail', event.target.value)} /></Field>
      </div>
      <Separator />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Region"><FormSelect label="Region" value={form.regionCode || 'none'} onValueChange={value => updateAddress('regionCode', value === 'none' ? '' : value)} options={[{ value: 'none', label: 'Select region' }, ...options.regions.map(option => ({ value: option.code, label: option.name }))]} /></Field>
        <Field label="Province"><FormSelect label="Province" value={form.provinceCode || 'none'} onValueChange={value => updateAddress('provinceCode', value === 'none' ? '' : value)} options={[{ value: 'none', label: form.regionCode ? 'Select province' : 'Choose the region first' }, ...options.provinces.map(option => ({ value: option.code, label: option.name }))]} /></Field>
        <Field label="City or municipality"><FormSelect label="City or municipality" value={form.cityCode || 'none'} onValueChange={value => updateAddress('cityCode', value === 'none' ? '' : value)} options={[{ value: 'none', label: form.provinceCode ? 'Select city' : 'Choose the province first' }, ...options.cities.map(option => ({ value: option.code, label: option.name }))]} /></Field>
        <Field label="Barangay"><FormSelect label="Barangay" value={form.barangayCode || 'none'} onValueChange={value => updateAddress('barangayCode', value === 'none' ? '' : value)} options={[{ value: 'none', label: form.cityCode ? 'Select barangay' : 'Choose the city first' }, ...options.barangays.map(option => ({ value: option.code, label: option.name }))]} /></Field>
      </div>
      <label className="flex items-start gap-2 text-sm text-foreground">
        <input type="checkbox" className="mt-1" checked={consent} onChange={event => setConsent(event.target.checked)} />
        <span>I am authorized to register this person and consent to sharing their data with tournament organizers.</span>
      </label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={saving}>{saving ? 'Saving…' : player ? 'Save changes' : 'Add player'}</Button>
        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function PlayerDocuments({ player }) {
  const [documents, setDocuments] = useState([]);
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => profileApi.managedPlayerDocuments(player.id)
    .then(({ data }) => setDocuments(data ?? []))
    .catch(failure => setError(failure.message)), [player.id]);

  useEffect(() => { void load(); }, [load]);

  async function upload(kind, file) {
    if (!file) return;
    setUploading(kind);
    try {
      await profileApi.uploadManagedPlayerDocument(player.id, kind, file);
      toast.success('Document uploaded');
      await load();
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setUploading('');
    }
  }

  async function open(kind) {
    try {
      const { data } = await profileApi.managedPlayerDocumentUrl(player.id, kind);
      window.open(data.url, '_blank', 'noopener,noreferrer');
    } catch (failure) {
      toast.error(failure.message);
    }
  }

  const byKind = Object.fromEntries(documents.map(document => [document.kind, document]));
  return (
    <div className="space-y-3 border-t border-border pt-4">
      <p className="text-sm font-medium text-foreground">Documents for {player.profile?.firstName}</p>
      <p className="text-xs text-muted-foreground">Under 18 may show a school ID or birth certificate instead of a valid ID. A parent, guardian or coach's own ID covers the guardian ID.</p>
      {DOCUMENT_KINDS.map(kind => {
        const document = byKind[kind.value];
        return <div key={kind.value} className="flex flex-col gap-2 rounded-lg border border-border p-3 sm:flex-row sm:items-center">
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground"><FileText size={15} /> {kind.label}<Badge variant={document ? 'secondary' : 'outline'}>{document ? 'Uploaded' : 'Missing'}</Badge></span>
            {document && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{document.originalName || 'Uploaded file'}</span>}
          </span>
          <span className="flex gap-2">
            {document && <Button type="button" size="sm" variant="outline" onClick={() => open(kind.value)}><ExternalLink size={14} /> View</Button>}
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted">
              <Upload size={14} /> {uploading === kind.value ? 'Uploading…' : document ? 'Replace' : 'Upload'}
              <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
                disabled={Boolean(uploading)} onChange={event => { void upload(kind.value, event.target.files?.[0]); event.target.value = ''; }} />
            </label>
          </span>
        </div>;
      })}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

export default function ManagedPlayers() {
  const [players, setPlayers] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState('');
  const [creating, setCreating] = useState(false);
  const [documentsFor, setDocumentsFor] = useState('');
  const [removing, setRemoving] = useState('');

  const load = () => profileApi.managedPlayers()
    .then(({ data }) => { setPlayers(data ?? []); setError(''); })
    .catch(failure => setError(failure.message));

  useEffect(() => { void load(); }, []);

  async function remove(player) {
    if (!window.confirm(`Remove ${playerName(player.profile)}? Players with active entries must withdraw them first.`)) return;
    setRemoving(player.id);
    try {
      await profileApi.removeManagedPlayer(player.id);
      toast.success('Player removed');
      await load();
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setRemoving('');
    }
  }

  return (
    <Card>
      <CardHeader className="border-b">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>My players</CardTitle>
            <CardDescription>Profiles you manage. They have no login; you register and pay for them.</CardDescription>
          </div>
          {!creating && <Button size="sm" onClick={() => { setCreating(true); setEditing(''); }}><Plus size={14} /> Add player</Button>}
        </div>
      </CardHeader>
      <CardContent className="space-y-4 pt-6">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {creating && <PlayerForm onDone={() => { setCreating(false); void load(); }} onCancel={() => setCreating(false)} />}
        {players === null ? <p className="text-sm text-muted-foreground">Loading players…</p>
          : players.length === 0 && !creating ? <p className="text-sm text-muted-foreground">No managed players yet.</p>
            : players.map(player => {
              const name = playerName(player.profile);
              return <div key={player.id} className="space-y-3 rounded-xl border border-border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-2">
                    <PrivatePicture subjectId={player.id} profile={player.profile} editable />
                    <p className="break-words font-semibold text-foreground">{name}</p>
                    <p className="mt-1 break-words text-xs text-muted-foreground">
                      {player.relationship} · {player.profile?.team || 'No team'} · {player.profile?.cityName || player.profile?.address?.cityCode || 'No address'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => { setEditing(player.id); setCreating(false); setDocumentsFor(''); }}>Edit</Button>
                    <Button size="sm" variant="outline" onClick={() => { setDocumentsFor(player.id); setEditing(''); }}>Documents</Button>
                    <Button size="sm" variant="outline" className="text-destructive" disabled={removing === player.id} onClick={() => remove(player)}>
                      <Trash2 size={14} /> {removing === player.id ? 'Removing…' : 'Remove'}
                    </Button>
                  </div>
                </div>
                {editing === player.id && <PlayerForm player={player} onDone={() => { setEditing(''); void load(); }} onCancel={() => setEditing('')} />}
                {documentsFor === player.id && <PlayerDocuments player={player} />}
              </div>;
            })}
        {players?.length > 0 && <p className="flex items-center gap-2 text-xs text-muted-foreground"><FileCheck2 size={14} /> Results and history stay on each managed profile.</p>}
      </CardContent>
    </Card>
  );
}
