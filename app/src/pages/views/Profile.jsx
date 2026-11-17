import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle, Camera, ExternalLink, FileText, Mail, Phone, ShieldCheck, Swords, Upload,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { driveApi, profileApi } from '../../lib/api';

const matchHistory = [
  { event: 'Metro Open 2026 · Quarterfinal 1', opponent: 'Dana Cruz', score: '21–14, 21–17', outcome: 'Won' },
  { event: 'Metro Open 2026 · Semifinal 1', opponent: 'Jamie Santos', score: 'Today · 10:00', outcome: 'Scheduled' },
  { event: 'Summer Team Clash · Final', opponent: 'Harbor Smashers', score: '21–18, 19–21, 21–15', outcome: 'Won' },
];

const DOCUMENT_KINDS = [
  { value: 'valid_id', label: 'Valid ID' },
  { value: 'guardian_id', label: "Guardian's ID" },
  { value: 'birth_certificate', label: 'Birth certificate' },
];

const ID_TONES = { verified: 'success', rejected: 'danger', unverified: 'warning' };

const blankForm = {
  firstName: '', lastName: '', middleInitial: '', birthdate: '', sex: '',
  phone: '', team: '',
  regionCode: '', provinceCode: '', cityCode: '', barangayCode: '',
};

const dateValue = value => (value ? new Date(value).toISOString().slice(0, 10) : '');

function formFromProfile(profile) {
  const address = profile?.address ?? {};
  return {
    ...blankForm,
    firstName: profile?.firstName ?? '',
    lastName: profile?.lastName ?? '',
    middleInitial: profile?.middleInitial ?? '',
    birthdate: dateValue(profile?.birthdate),
    sex: profile?.sex ?? '',
    phone: profile?.phone ?? '',
    team: profile?.team ?? '',
    regionCode: address.regionCode ?? '',
    provinceCode: address.provinceCode ?? '',
    cityCode: address.cityCode ?? '',
    barangayCode: address.barangayCode ?? '',
  };
}

function DriveConnection() {
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    driveApi.status()
      .then(({ data }) => { if (active) setStatus(data); })
      .catch(() => { if (active) setStatus({ configured: false, connected: false }); });
    return () => { active = false; };
  }, []);

  const disconnect = async () => {
    try {
      await driveApi.disconnect();
      setStatus(current => ({ ...current, connected: false }));
    } catch (failure) { setError(failure.message); }
  };

  return (
    <Card size="sm" className="bg-card shadow-sm">
      <CardHeader>
        <CardTitle className="text-base font-semibold text-foreground">Google Drive</CardTitle>
        <CardDescription>Generated reports are saved to a &quot;shuddle-arena reports&quot; folder in your Drive, and only you can open them.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {searchParams.get('drive') === 'connected' && <p role="status" className="text-sm text-muted-foreground">Google Drive connected.</p>}
        {searchParams.get('drive') === 'failed' && <p role="alert" className="text-sm text-destructive">Could not connect Google Drive. Try again.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {status?.connected && (
          <div className="flex flex-wrap items-center gap-3">
            <StatusPill tone="success">Connected</StatusPill>
            <Button variant="outline" size="sm" className="hover:border-brand-accent/60 hover:text-brand-accent" onClick={disconnect}>Disconnect</Button>
          </div>
        )}
        {status && !status.connected && status.configured && (
          <Button size="sm" className="bg-brand-accent text-white hover:bg-[#094d12]" onClick={() => { window.location.href = driveApi.connectUrl; }}>Connect Google Drive</Button>
        )}
        {status && !status.configured && <p className="text-sm text-muted-foreground">Google Drive is not configured for this platform.</p>}
      </CardContent>
    </Card>
  );
}

function AddressField({ label, value, options, placeholder, onChange }) {
  return (
    <Label className="grid gap-1.5 text-sm font-medium text-foreground">
      {label}
      <FormSelect
        label={label}
        value={value || 'none'}
        onValueChange={selected => onChange(selected === 'none' ? '' : selected)}
        options={[{ value: 'none', label: placeholder }, ...options.map(option => ({ value: option.code, label: option.name }))]}
      />
    </Label>
  );
}

export default function Profile({ role = 'User' }) {
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(blankForm);
  const [teams, setTeams] = useState([]);
  const [options, setOptions] = useState({ regions: [], provinces: [], cities: [], barangays: [] });
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([profileApi.get(), profileApi.documents(), profileApi.teams(), profileApi.regions()])
      .then(([account, docs, teamNames, regions]) => {
        if (!active) return;
        setProfile(account.data);
        setForm(formFromProfile(account.data.profile));
        setDocuments(docs.data ?? []);
        setTeams(teamNames.data ?? []);
        setOptions(current => ({ ...current, regions: regions.data ?? [] }));
      })
      .catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!form.regionCode) return undefined;
    let active = true;
    profileApi.provinces(form.regionCode)
      .then(({ data }) => { if (active) setOptions(current => ({ ...current, provinces: data ?? [] })); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [form.regionCode]);

  useEffect(() => {
    if (!form.provinceCode) return undefined;
    let active = true;
    profileApi.cities(form.provinceCode)
      .then(({ data }) => { if (active) setOptions(current => ({ ...current, cities: data ?? [] })); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [form.provinceCode]);

  useEffect(() => {
    if (!form.cityCode) return undefined;
    let active = true;
    profileApi.barangays(form.cityCode)
      .then(({ data }) => { if (active) setOptions(current => ({ ...current, barangays: data ?? [] })); })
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

  const save = async event => {
    event.preventDefault();
    setError('');
    const addressKeys = [form.regionCode, form.provinceCode, form.cityCode, form.barangayCode];
    const hasAddress = addressKeys.some(Boolean);
    if (hasAddress && !addressKeys.every(Boolean)) {
      setError('Select a region, province, city, and barangay before saving your address.');
      return;
    }

    const body = {
      firstName: form.firstName,
      lastName: form.lastName,
      middleInitial: form.middleInitial,
      phone: form.phone,
      team: form.team,
      ...(form.birthdate ? { birthdate: form.birthdate } : {}),
      ...(form.sex ? { sex: form.sex } : {}),
      ...(hasAddress ? {
        address: {
          regionCode: form.regionCode,
          provinceCode: form.provinceCode,
          cityCode: form.cityCode,
          barangayCode: form.barangayCode,
        },
      } : {}),
    };
    setSaving(true);
    try {
      const { data } = await profileApi.update(body);
      setProfile(current => ({ ...current, profile: data }));
      setForm(formFromProfile(data));
      toast.success('Profile updated');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  };

  const uploadDocument = async (kind, file) => {
    if (!file) return;
    setUploading(kind);
    setError('');
    try {
      await profileApi.uploadDocument(kind, file);
      const { data } = await profileApi.documents();
      setDocuments(data ?? []);
      toast.success('Document uploaded');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setUploading('');
    }
  };

  const openDocument = async kind => {
    try {
      const { data } = await profileApi.documentUrl(kind);
      window.open(data.url, '_blank', 'noopener,noreferrer');
    } catch (failure) {
      setError(failure.message);
    }
  };

  if (loading) return <Page><p className="text-sm text-muted-foreground">Loading profile…</p></Page>;

  const displayName = `${form.firstName} ${form.lastName}`.trim() || 'Your profile';
  const initial = (form.firstName || 'U').slice(0, 1).toUpperCase();
  const documentsByKind = Object.fromEntries(documents.map(document => [document.kind, document]));

  return (
    <Page className="mx-auto max-w-5xl">
      <PageHeader
        title="My profile"
        description="Manage your personal details, address, and tournament requirements."
      />

      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}

      <div className="grid gap-5 lg:grid-cols-[0.75fr_1.25fr]">
        <Card size="sm" className="bg-card shadow-sm">
          <CardContent className="flex flex-col items-center text-center">
            <div className="relative">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-brand-accent/10 text-2xl font-bold text-brand-accent">
                {initial}
              </div>
              <button type="button" aria-label="Change profile photo" className="absolute bottom-0 right-0 flex h-9 w-9 items-center justify-center rounded-full bg-brand-accent text-white shadow-sm hover:bg-[#094d12]"><Camera size={16} /></button>
            </div>
            <h2 className="mt-3 max-w-full break-words text-lg font-semibold text-foreground">{displayName}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{role}</p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <StatusPill tone={ID_TONES[profile?.profile?.idStatus] ?? 'neutral'} className="capitalize">
                <ShieldCheck size={13} /> ID {profile?.profile?.idStatus ?? 'unverified'}
              </StatusPill>
              {profile?.profile?.duplicateFlag && (
                <StatusPill tone="warning"><AlertTriangle size={13} /> Duplicate review</StatusPill>
              )}
            </div>
            {profile?.profile?.duplicateFlag && (
              <p className="mt-3 text-xs text-muted-foreground">Another account has the same name and birthdate. This profile is flagged for review but is not blocked.</p>
            )}
          </CardContent>
        </Card>

        <Card size="sm" className="bg-card shadow-sm">
          <CardHeader><CardTitle className="text-base font-semibold text-foreground">Personal information</CardTitle><CardDescription>Required before entering tournaments: birthdate and sex.</CardDescription></CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={save}>
              <div className="grid gap-3 sm:grid-cols-3">
                <Label className="grid gap-1.5 text-sm font-medium text-foreground">First name<Input required value={form.firstName} onChange={event => update('firstName', event.target.value)} /></Label>
                <Label className="grid gap-1.5 text-sm font-medium text-foreground">Last name<Input required value={form.lastName} onChange={event => update('lastName', event.target.value)} /></Label>
                <Label className="grid gap-1.5 text-sm font-medium text-foreground">Middle initial<Input maxLength={5} value={form.middleInitial} onChange={event => update('middleInitial', event.target.value)} /></Label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Label className="grid gap-1.5 text-sm font-medium text-foreground">Birthdate<Input type="date" value={form.birthdate} onChange={event => update('birthdate', event.target.value)} /></Label>
                <Label className="grid gap-1.5 text-sm font-medium text-foreground">
                  Sex
                  <FormSelect label="Sex" value={form.sex || 'none'} onValueChange={value => update('sex', value === 'none' ? '' : value)}
                    options={[{ value: 'none', label: 'Select sex' }, { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
                </Label>
              </div>
              <Label className="grid gap-1.5 text-sm font-medium text-foreground">Email address<div className="relative"><Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} /><Input className="pl-10" type="email" value={profile?.email ?? ''} readOnly /></div></Label>
              <Label className="grid gap-1.5 text-sm font-medium text-foreground">Contact number<div className="relative"><Phone className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} /><Input className="pl-10" type="tel" value={form.phone} onChange={event => update('phone', event.target.value)} /></div></Label>
              <Label className="grid gap-1.5 text-sm font-medium text-foreground">
                Team or club
                <Input list="team-suggestions" value={form.team} onChange={event => update('team', event.target.value)} placeholder="Start typing a team name" />
                <datalist id="team-suggestions">{teams.map(team => <option key={team} value={team} />)}</datalist>
              </Label>

              <div className="space-y-3 rounded-lg border border-border p-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">Address</p>
                  <p className="text-xs text-muted-foreground">Official PSGC address used for age and residency checks.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <AddressField label="Region" value={form.regionCode} options={options.regions} placeholder="Select region" onChange={value => updateAddress('regionCode', value)} />
                  <AddressField label="Province" value={form.provinceCode} options={options.provinces} placeholder="Select province" onChange={value => updateAddress('provinceCode', value)} />
                  <AddressField label="City or municipality" value={form.cityCode} options={options.cities} placeholder="Select city" onChange={value => updateAddress('cityCode', value)} />
                  <AddressField label="Barangay" value={form.barangayCode} options={options.barangays} placeholder="Select barangay" onChange={value => updateAddress('barangayCode', value)} />
                </div>
              </div>

              <div className="flex justify-end border-t border-border pt-4"><Button type="submit" size="sm" disabled={saving} className="bg-brand-accent text-white hover:bg-[#094d12]">{saving ? 'Saving…' : 'Save changes'}</Button></div>
            </form>
          </CardContent>
        </Card>
      </div>

      {role === 'Player' && (
        <Card size="sm" className="bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground"><FileText size={17} /> Private documents</CardTitle>
            <CardDescription>Only you can view these files. A guardian ID is required under 18; a birth certificate is required for age-group categories.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {DOCUMENT_KINDS.map(kind => {
              const document = documentsByKind[kind.value];
              return (
                <div key={kind.value} className="flex flex-col gap-2 rounded-lg border border-border bg-muted/20 p-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground">{kind.label}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground" title={document ? `${document.originalName || 'Uploaded file'} · ${(document.size / 1024).toFixed(0)} KB` : undefined}>
                      {document ? `${document.originalName || 'Uploaded file'} · ${(document.size / 1024).toFixed(0)} KB` : 'Not uploaded yet'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {document && <Button type="button" variant="outline" size="sm" onClick={() => openDocument(kind.value)}><ExternalLink size={14} /> View</Button>}
                    <Label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 py-2 text-xs font-semibold hover:border-brand-accent/60 hover:text-brand-accent">
                      <Upload size={14} /> {uploading === kind.value ? 'Uploading…' : document ? 'Replace' : 'Upload'}
                      <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" disabled={Boolean(uploading)} onChange={event => { void uploadDocument(kind.value, event.target.files?.[0]); event.target.value = ''; }} />
                    </Label>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <DriveConnection />

      {role === 'Player' && (
        <Card size="sm" className="bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground"><Swords size={17} /> Match history</CardTitle>
            <CardDescription>Completed and upcoming fixtures across your tournaments.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {matchHistory.map((match) => (
              <div key={`${match.event}-${match.opponent}`} className="flex flex-col gap-2 rounded-lg border border-border bg-muted/20 p-3 transition-colors hover:border-brand-accent/40 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold text-foreground">{match.event}</p>
                  <p className="mt-0.5 break-words text-xs text-muted-foreground">vs {match.opponent} · {match.score}</p>
                </div>
                <StatusPill tone={match.outcome === 'Won' ? 'success' : match.outcome === 'Lost' ? 'danger' : 'warning'}>
                  {match.outcome}
                </StatusPill>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </Page>
  );
}
