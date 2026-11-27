import SuffixField from '../../components/profile/SuffixField';
import { playerName } from '../../../../shared/player-name.mjs';
import { useEffect, useRef, useState } from 'react';
import { useConfirm } from '../../hooks/use-confirm';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle, Circle, CircleCheck, ClipboardCheck, ExternalLink, FileCheck2, FileText, HardDrive, Mail, MapPin, Pencil, Phone, Save,
  ShieldCheck, Swords, Upload, UserRound, Users,
} from 'lucide-react';
import PrivatePicture from '../../components/profile/PrivatePicture';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/Button';
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '../../components/ui/card';
import { FormSelect } from '../../components/ui/FormSelect';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Separator } from '../../components/ui/separator';
import { Skeleton } from '../../components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import DatePicker from '../../components/shared/DatePicker';
import DriveFolderButton from '../../components/shared/DriveFolderButton';
import { prefetchPictures } from '../../hooks/use-picture-url';
import { driveApi, profileApi, verificationApi } from '../../lib/api';
import PlayerRecord from '../../components/tournament/PlayerRecord';
import VerificationStatus from '../../components/verification/VerificationStatus';
import VerificationForm from '../../components/verification/VerificationForm';
import ChangeRequestPanel from '../../components/verification/ChangeRequestPanel';
import '../../components/profile/profile-form.css';
import { dateKey } from '../../lib/calendar-date';

const DOCUMENT_KINDS = [
  { value: 'valid_id', label: 'Valid ID' },
  { value: 'guardian_id', label: "Guardian's ID" },
  { value: 'birth_certificate', label: 'Birth certificate' },
];

const blankForm = {
  firstName: '', lastName: '', middleInitial: '', suffix: '', birthdate: '', sex: '',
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
    suffix: profile?.suffix ?? '',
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
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><HardDrive size={16} className="text-brand-accent" aria-hidden="true" /> Google Drive</CardTitle>
        <CardDescription>Reports you generate are saved to a private &quot;shuddle-arena reports&quot; folder.</CardDescription>
        {status?.connected && <CardAction><Badge className="bg-brand-accent/10 text-brand-accent">Connected</Badge></CardAction>}
      </CardHeader>
      <CardContent className="space-y-3">
        {searchParams.get('drive') === 'connected' && <p role="status" className="text-sm text-muted-foreground">Google Drive connected.</p>}
        {searchParams.get('drive') === 'failed' && <p role="alert" className="text-sm text-destructive">Could not connect Google Drive. Try again.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {!status && <Skeleton className="h-9 w-full rounded-full" />}
        {status?.connected && <div className="grid gap-2">
          <DriveFolderButton status={status} size="sm" className="w-full" />
          <Button variant="ghost" size="sm" className="w-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={disconnect}>Disconnect</Button>
        </div>}
        {status && !status.connected && status.configured && <Button size="sm" className="w-full" onClick={() => { window.location.href = driveApi.connectUrl; }}><HardDrive aria-hidden="true" /> Connect Google Drive</Button>}
        {status && !status.configured && <p className="text-sm text-muted-foreground">Google Drive is not set up on this platform.</p>}
      </CardContent>
    </Card>
  );
}

/** Label + control pair; `id` links the label for screen readers. */
function Field({ id, label, hint, className = '', children }) {
  return <div className={`grid content-start gap-2 ${className}`}>
    <Label htmlFor={id}>{label}</Label>
    {children}
    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
  </div>;
}

/** One PSGC level. Levels below an empty one are inactive; `current` highlights the next level to fill in. */
function AddressField({ label, value, options, placeholder, parent, onChange, disabled, current, className = '' }) {
  return (
    <div className={`grid content-start gap-2 ${className}`}>
      <Label className={current ? 'text-brand-accent' : disabled ? 'text-muted-foreground' : undefined}>
        {label}{current && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400"><Pencil size={10} aria-hidden="true" /><span className="max-sm:sr-only">Required</span></span>}
      </Label>
      <FormSelect
        sheet
        label={label}
        current={current}
        value={value || 'none'}
        disabled={disabled}
        onValueChange={selected => onChange(selected === 'none' ? '' : selected)}
        options={[{ value: 'none', label: disabled ? `${parent} first` : placeholder }, ...options.map(option => ({ value: option.code, label: option.name }))]}
      />
    </div>
  );
}

/** Icon-led section title used inside the details form. */
function SectionTitle({ id, icon: Icon, title, description }) {
  return <div className="flex items-center gap-2.5 sm:items-start sm:gap-3">
    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-accent/10 text-brand-accent sm:size-9"><Icon size={16} aria-hidden="true" /></span>
    <div><h3 id={id} className="font-display text-sm font-semibold text-foreground">{title}</h3><p className="text-xs text-muted-foreground max-sm:sr-only">{description}</p></div>
  </div>;
}

function ProfileSkeleton() {
  return <Page className="mx-auto max-w-6xl">
    <div role="status" aria-label="Loading profile" className="space-y-5">
      <Card className="pt-0"><Skeleton className="h-28 rounded-none" /><CardContent className="flex items-end gap-4"><Skeleton className="-mt-12 size-24 rounded-full ring-4 ring-card" /><div className="flex-1 space-y-2"><Skeleton className="h-6 w-48" /><Skeleton className="h-4 w-64" /></div></CardContent></Card>
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]"><Skeleton className="h-[480px] rounded-xl" /><div className="space-y-5"><Skeleton className="h-56 rounded-xl" /><Skeleton className="h-40 rounded-xl" /></div></div>
    </div>
  </Page>;
}

export default function Profile({ role = 'User' }) {
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(blankForm);
  const [teams, setTeams] = useState([]);
  const [options, setOptions] = useState({ regions: [], provinces: [], cities: [], barangays: [] });
  const [documents, setDocuments] = useState([]);
  const [verification, setVerification] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');
  const [error, setError] = useState('');
  const fileInputs = useRef({});
  const [requestConfirm, confirmDialog] = useConfirm();

  useEffect(() => {
    let active = true;
    Promise.all([profileApi.get().then(async result => { await prefetchPictures([result.data.id], { size: 'full' }); return result; }), profileApi.documents(), profileApi.teams(), profileApi.regions(), verificationApi.status().catch(() => ({ data: null }))])
      .then(([account, docs, teamNames, regions, verificationStatus]) => {
        if (!active) return;
        setProfile(account.data);
        setForm(formFromProfile(account.data.profile));
        setDocuments(docs.data ?? []);
        setTeams(teamNames.data ?? []);
        setOptions(current => ({ ...current, regions: regions.data ?? [] }));
        setVerification(verificationStatus.data ?? null);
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

  // PSGC is filled top-down, so the first empty level is the one to highlight; null once the barangay is set.
  const nextAddressLevel = ['regionCode', 'provinceCode', 'cityCode', 'barangayCode'].find(key => !form[key]) ?? null;
  const updateAddress = (key, value) => setForm(current => {
    if (key === 'regionCode') return { ...current, regionCode: value, provinceCode: '', cityCode: '', barangayCode: '' };
    if (key === 'provinceCode') return { ...current, provinceCode: value, cityCode: '', barangayCode: '' };
    if (key === 'cityCode') return { ...current, cityCode: value, barangayCode: '' };
    return { ...current, [key]: value };
  });

  const save = async event => {
    event.preventDefault();
    setError('');
    if (!form.firstName.trim() || !form.lastName.trim()) {
      setError('Enter your first and last name.');
      return;
    }
    const addressKeys = [form.regionCode, form.provinceCode, form.cityCode, form.barangayCode];
    const hasAddress = addressKeys.some(Boolean);
    if (hasAddress && !addressKeys.every(Boolean)) {
      setError('Select a region, province, city, and barangay before saving your address.');
      return;
    }

    const body = {
      firstName: form.firstName,
      lastName: form.lastName,
      suffix: form.suffix,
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
    if (!await requestConfirm({ title: 'Save your profile?', message: 'Update your profile and contact information.', confirmLabel: 'Save profile' })) return;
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
    if (!await requestConfirm({ title: 'Upload this profile document?', message: `Send ${file.name} for verification.`, confirmLabel: 'Upload document' })) return;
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

  if (loading) return <ProfileSkeleton />;

  const isPlayer = role === 'Player';
  const details = profile?.profile ?? {};
  const fullName = playerName(form);
  const documentsByKind = Object.fromEntries(documents.map(document => [document.kind, document]));
  const idStatus = details.idStatus ?? 'unverified';
  const nameOf = (list, code) => list.find(option => option.code === code)?.name;
  const place = [nameOf(options.cities, form.cityCode), nameOf(options.provinces, form.provinceCode)].filter(Boolean).join(', ');
  // Checklist mirrors what tournament entry needs; non-players only see the account basics.
  const checklist = [
    { label: 'Full name', done: Boolean(form.firstName && form.lastName) },
    { label: 'Birthdate', done: Boolean(form.birthdate) },
    { label: 'Sex', done: Boolean(form.sex) },
    { label: 'Contact number', done: Boolean(form.phone) },
    { label: 'Complete address', done: Boolean(form.barangayCode) },
    ...(isPlayer ? [{ label: 'Valid ID uploaded', done: Boolean(documentsByKind.valid_id) }] : []),
  ];
  const completed = checklist.filter(item => item.done).length;
  const percent = Math.round((completed / checklist.length) * 100);
  const tabs = [
    { value: 'details', label: 'Details', icon: UserRound },
    ...(isPlayer ? [
      { value: 'tournament', label: 'Tournament', icon: ShieldCheck },
      { value: 'documents', label: 'Documents', icon: FileText, count: documents.length },
      { value: 'matches', label: 'Matches', icon: Swords },
    ] : []),
  ];
  const identityLocked = verification && ['pending', 'verified'].includes(verification.status);

  const detailsForm = <Card className="overflow-clip pb-0">
    <CardHeader className="border-b">
      <CardTitle>Profile details</CardTitle>
      <CardDescription>Birthdate and sex are required before entering tournaments.</CardDescription>
    </CardHeader>
    <form className="profile-form" onSubmit={save} noValidate>
      <CardContent className="space-y-4 sm:space-y-6">
        <section className="space-y-3 sm:space-y-4" aria-labelledby="personal-heading">
          <SectionTitle id="personal-heading" icon={UserRound} title="Personal" description="How your name appears on brackets and receipts." />
          <div className="profile-grid names">
            <Field id="profile-first-name" label="First name"><Input id="profile-first-name" required autoComplete="given-name" value={form.firstName} disabled={identityLocked} onChange={event => update('firstName', event.target.value)} /></Field>
            <Field id="profile-last-name" label="Last name"><Input id="profile-last-name" required autoComplete="family-name" value={form.lastName} disabled={identityLocked} onChange={event => update('lastName', event.target.value)} /></Field>
            <Field id="profile-middle-initial" label="M.I."><Input id="profile-middle-initial" maxLength={5} value={form.middleInitial} disabled={identityLocked} onChange={event => update('middleInitial', event.target.value)} /></Field>
            <SuffixField value={form.suffix} onChange={event => update('suffix', event.target.value)} disabled={identityLocked} sheet hint={null} />
          </div>
          <div className="profile-grid">
            <Field id="profile-birthdate" label="Birthdate" hint="Can never be changed."><DatePicker id="profile-birthdate" value={form.birthdate} max={dateKey(new Date())} startView="decade" showToday={false} placeholder="Select birthdate" onChange={value => update('birthdate', value)} /></Field>
            <Field label="Sex"><FormSelect sheet label="Sex" value={form.sex || 'none'} onValueChange={value => update('sex', value === 'none' ? '' : value)} options={[{ value: 'none', label: 'Select sex' }, { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} /></Field>
          </div>
          {identityLocked && <p className="text-xs text-muted-foreground">Name and sex are locked after verification. Use Request a change in the Tournament tab.</p>}
        </section>
        <Separator />
        <section className="space-y-3 sm:space-y-4" aria-labelledby="contact-heading">
          <SectionTitle id="contact-heading" icon={Phone} title="Contact" description="Used for match-day updates. Your email is your sign-in and can't be changed here." />
          <div className="profile-grid">
            <Field id="profile-email" label="Email address" className="wide">
              <div className="relative"><Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} aria-hidden="true" /><Input id="profile-email" className="with-icon pl-10" type="email" value={profile?.email ?? ''} readOnly disabled /></div>
            </Field>
            <Field id="profile-phone" label="Contact number" className="wide">
              <div className="relative"><Phone className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} aria-hidden="true" /><Input id="profile-phone" className="with-icon pl-10" type="tel" autoComplete="tel" placeholder="09XX XXX XXXX" value={form.phone} onChange={event => update('phone', event.target.value)} /></div>
            </Field>
            <Field id="profile-team" label="Team or club" className="wide sm:col-span-2">
              <Input id="profile-team" list="team-suggestions" value={form.team} onChange={event => update('team', event.target.value)} placeholder="Start typing a team name" />
              <datalist id="team-suggestions">{teams.map(team => <option key={team} value={team} />)}</datalist>
            </Field>
          </div>
        </section>
        <Separator />
        <section className="space-y-3 sm:space-y-4" aria-labelledby="address-heading">
          <SectionTitle id="address-heading" icon={MapPin} title="Address" description="Official PSGC address used for age and residency checks." />
          <div className="profile-grid">
            <AddressField className="wide" label="Region" value={form.regionCode} options={options.regions} placeholder="Select region" current={nextAddressLevel === 'regionCode'} onChange={value => updateAddress('regionCode', value)} />
            <AddressField label="Province" parent="Region" value={form.provinceCode} options={options.provinces} placeholder="Select province" disabled={!form.regionCode} current={nextAddressLevel === 'provinceCode'} onChange={value => updateAddress('provinceCode', value)} />
            <AddressField label="City / town" parent="Province" value={form.cityCode} options={options.cities} placeholder="Select city" disabled={!form.provinceCode} current={nextAddressLevel === 'cityCode'} onChange={value => updateAddress('cityCode', value)} />
            <AddressField className="wide" label="Barangay" parent="City" value={form.barangayCode} options={options.barangays} placeholder="Select barangay" disabled={!form.cityCode} current={nextAddressLevel === 'barangayCode'} onChange={value => updateAddress('barangayCode', value)} />
          </div>
        </section>
      </CardContent>
      <CardFooter className="mt-4 justify-between max-sm:sticky max-sm:-bottom-5 max-sm:z-10 max-sm:bg-card max-sm:py-2.5 sm:mt-6 sm:bg-muted/30">
        <p className="text-xs text-muted-foreground max-sm:hidden">Changes apply to every tournament you enter.</p>
        <Button type="submit" className="form-submit" disabled={saving}><Save aria-hidden="true" /> {saving ? 'Saving…' : 'Save changes'}</Button>
      </CardFooter>
    </form>
  </Card>;

  return (
    <Page className="mx-auto max-w-6xl">
      {confirmDialog}
      <PageHeader title="My profile" description="Your personal details, address, and tournament requirements." />

      {error && <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{error}</p>}

      <Card className="pt-0">
        <div aria-hidden="true" className="h-14 sm:h-28 bg-[radial-gradient(circle_at_20%_20%,rgba(255,255,255,0.18),transparent_45%),linear-gradient(120deg,#0c6017,#17842a_55%,#6fbf73)] dark:bg-[linear-gradient(120deg,#232424,#2a332c_55%,#35593f)]" />
        <CardContent className="flex flex-wrap gap-x-3 gap-y-2.5 sm:flex-nowrap sm:items-end sm:gap-4">
          {/* Avatar rides up over the banner; name and details sit beside it. */}
          <PrivatePicture key={profile?.id} subjectId={profile?.id} profile={form} size="full" editable className="-mt-12 sm:-mt-14" />
          <div className="min-w-0 flex-1 space-y-1.5 sm:space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="break-words font-display text-xl sm:text-2xl font-semibold text-foreground">{fullName || 'Your profile'}</h2>
              <Badge className="bg-brand-accent/10 text-brand-accent">{role}</Badge>
              {isPlayer && <VerificationStatus status={verification?.status ?? 'none'} tournamentPlayerId={verification?.tournamentPlayerId} compact />}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground [&_svg]:shrink-0">
              <span className="inline-flex min-w-0 items-center gap-1.5"><Mail size={14} aria-hidden="true" /><span className="truncate">{profile?.email}</span></span>
              {form.team && <span className="inline-flex items-center gap-1.5"><Users size={14} aria-hidden="true" />{form.team}</span>}
              {place && <span className="inline-flex items-center gap-1.5"><MapPin size={14} aria-hidden="true" />{place}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 max-sm:basis-full sm:justify-end">
            <Badge variant={idStatus === 'rejected' ? 'destructive' : 'outline'} className={idStatus === 'verified' ? 'border-transparent bg-brand-accent/10 text-brand-accent' : 'capitalize'}><ShieldCheck aria-hidden="true" /> ID {idStatus}</Badge>
            {details.duplicateFlag && <Badge variant="outline" className="border-amber-500/40 text-amber-700 dark:text-amber-400"><AlertTriangle aria-hidden="true" /> Duplicate review</Badge>}
          </div>
        </CardContent>
        {details.duplicateFlag && <CardContent><p className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">Another account has the same name and birthdate. This profile is flagged for review but is not blocked.</p></CardContent>}
      </Card>

      <div className="grid items-start gap-5 lg:grid-cols-[1fr_320px]">
        {tabs.length > 1 ? <Tabs defaultValue="details" className="min-w-0 gap-4">
          <TabsList variant="line" className="w-full justify-between gap-0 overflow-x-auto max-sm:h-11! sm:justify-start sm:gap-4 overflow-y-hidden border-b px-0 [scrollbar-width:none]">
            {tabs.map(({ value, label, icon: Icon, count }) => <TabsTrigger key={value} value={value} className="flex-none px-1 max-sm:text-[13px] max-[359px]:text-xs"><Icon className="max-sm:hidden" aria-hidden="true" /> {label}{count != null && <Badge variant="secondary" className="ml-1 h-4 max-sm:hidden px-1.5 text-[10px]">{count}</Badge>}</TabsTrigger>)}
          </TabsList>
          <TabsContent value="details">{detailsForm}</TabsContent>
          <TabsContent value="tournament">
            <div className="space-y-4">
              <Card>
                <CardHeader className="border-b">
                  <CardTitle>Tournament Player status</CardTitle>
                  <CardDescription>Only Tournament Players can enter tournaments, be invited as partners, or register others. Requests are usually confirmed within 24 hours.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-sm empty:hidden sm:pt-4">
                  <VerificationStatus status={verification?.status ?? 'none'} tournamentPlayerId={verification?.tournamentPlayerId} />
                  {verification?.status === 'pending' && verification?.overdue && <p className="text-xs text-destructive">Overdue: waiting over 24 hours.</p>}
                  {verification?.status === 'rejected' && <p className="text-xs text-muted-foreground">Reason: {verification.reasonLabel}{verification.note ? ` — ${verification.note}` : ''}. Correct the issue and resubmit below.</p>}
                </CardContent>
              </Card>
              {(!verification || verification.status === 'none' || verification.status === 'rejected') && (
                <VerificationForm profile={details} onSubmitted={data => setVerification(data)} />
              )}
              {verification?.status === 'verified' && <ChangeRequestPanel profile={details} />}
            </div>
          </TabsContent>
          <TabsContent value="documents">
            <Card>
              <CardHeader className="border-b">
                <CardTitle>Private documents</CardTitle>
                <CardDescription>Only you can view these. A guardian ID is required under 18; a birth certificate is required for age-group categories.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3">
                {DOCUMENT_KINDS.map(kind => {
                  const document = documentsByKind[kind.value];
                  return <div key={kind.value} className="flex items-center gap-2.5 rounded-xl border border-border p-2.5 transition-colors hover:border-brand-accent/40 sm:gap-3 sm:p-4">
                    <span className={`grid size-10 shrink-0 place-items-center rounded-lg max-[359px]:hidden ${document ? 'bg-brand-accent/10 text-brand-accent' : 'bg-muted text-muted-foreground'}`}>{document ? <FileCheck2 size={18} aria-hidden="true" /> : <FileText size={18} aria-hidden="true" />}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold text-foreground">{kind.label}</p><Badge variant={document ? 'secondary' : 'outline'} className={document ? undefined : 'max-sm:sr-only'}>{document ? 'Uploaded' : 'Missing'}</Badge></div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{document ? '1 image or pdf attached' : 'JPG, PNG, HEIC or PDF'}</p>
                    </div>
                    <div className="flex gap-2">
                      {document && <Button type="button" variant="outline" size="sm" onClick={() => openDocument(kind.value)}><ExternalLink aria-hidden="true" /> <span className="max-sm:sr-only">View</span></Button>}
                      <Button type="button" variant={document ? 'outline' : 'default'} size="sm" disabled={Boolean(uploading)} onClick={() => fileInputs.current[kind.value]?.click()}>
                        <Upload aria-hidden="true" /> <span className={document ? 'max-sm:sr-only' : undefined}>{uploading === kind.value ? 'Uploading…' : document ? 'Replace' : 'Upload'}</span>
                      </Button>
                      <input ref={node => { fileInputs.current[kind.value] = node; }} type="file" className="sr-only" tabIndex={-1} aria-label={`Upload ${kind.label}`} accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" onChange={event => { void uploadDocument(kind.value, event.target.files?.[0]); event.target.value = ''; }} />
                    </div>
                  </div>;
                })}
              </CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="matches">
            <Card>
              <CardHeader className="border-b">
                <CardTitle>Tournament record</CardTitle>
                <CardDescription>Your entries, placements, partners, scores, and win/loss record.</CardDescription>
              </CardHeader>
              <CardContent><PlayerRecord /></CardContent>
            </Card>
          </TabsContent>
        </Tabs> : detailsForm}

        <aside className="grid gap-5 lg:sticky lg:top-20">
          <Card size="sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><ClipboardCheck size={16} className="text-brand-accent" aria-hidden="true" /> {isPlayer ? 'Tournament readiness' : 'Profile completeness'}</CardTitle>
              <CardDescription>{completed} of {checklist.length} done</CardDescription>
              <CardAction><span className="font-display text-xl font-semibold tabular-nums text-brand-accent">{percent}%</span></CardAction>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completeness">
                <div className="h-full rounded-full bg-brand-accent transition-[width] duration-500" style={{ width: `${percent}%` }} />
              </div>
              <ul className="grid grid-cols-2 gap-2 text-sm lg:grid-cols-1">
                {checklist.map(item => <li key={item.label} className="flex items-center gap-2">
                  {item.done ? <CircleCheck size={16} className="shrink-0 text-brand-accent" aria-hidden="true" /> : <Circle size={16} className="shrink-0 text-muted-foreground/60" aria-hidden="true" />}
                  <span className={item.done ? 'text-foreground' : 'text-muted-foreground'}>{item.label}</span>
                  <span className="sr-only">{item.done ? 'done' : 'missing'}</span>
                </li>)}
              </ul>
            </CardContent>
          </Card>
          <DriveConnection />
        </aside>
      </div>
    </Page>
  );
}
