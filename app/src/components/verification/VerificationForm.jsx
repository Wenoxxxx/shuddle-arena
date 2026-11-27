import { useEffect, useState } from 'react';
import { useConfirm } from '../../hooks/use-confirm';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { FormSelect } from '../ui/FormSelect';
import DatePicker from '../shared/DatePicker';
import SuffixField from '../profile/SuffixField';
import '../profile/profile-form.css';
import { profileApi, verificationApi } from '../../lib/api';
import { dateKey } from '../../lib/calendar-date';

const REQUIRED_DOCS = [
  { value: 'valid_id', label: 'Valid ID photo' },
  { value: 'birth_certificate', label: 'Birth certificate (PSA/NSO)' },
  { value: 'guardian_id', label: 'Guardian ID photo (under 18 only)' },
];

function Field({ id, label, hint, className = '', children }) {
  return (
    <div className={`grid content-start gap-2 ${className}`}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export default function VerificationForm({ profile, onSubmitted }) {
  const [form, setForm] = useState({
    firstName: profile?.firstName ?? '', lastName: profile?.lastName ?? '', middleName: profile?.middleName ?? '',
    suffix: profile?.suffix ?? '', birthdate: profile?.birthdate ? new Date(profile.birthdate).toISOString().slice(0, 10) : '',
    sex: profile?.sex ?? '', phone: profile?.phone ?? '', team: profile?.team ?? '',
    regionCode: profile?.address?.regionCode ?? '', provinceCode: profile?.address?.provinceCode ?? '',
    cityCode: profile?.address?.cityCode ?? '', barangayCode: profile?.address?.barangayCode ?? '',
  });
  const [options, setOptions] = useState({ regions: [], provinces: [], cities: [], barangays: [] });
  const [documents, setDocuments] = useState([]);
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [requestConfirm, confirmDialog] = useConfirm();

  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));

  useEffect(() => {
    let active = true;
    profileApi.regions().then(({ data }) => { if (active) setOptions(current => ({ ...current, regions: data ?? [] })); }).catch(() => {});
    profileApi.documents().then(({ data }) => { if (active) setDocuments(data ?? []); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!form.regionCode) return undefined;
    let active = true;
    profileApi.provinces(form.regionCode).then(({ data }) => { if (active) setOptions(current => ({ ...current, provinces: data ?? [] })); }).catch(() => {});
    return () => { active = false; };
  }, [form.regionCode]);

  useEffect(() => {
    if (!form.provinceCode) return undefined;
    let active = true;
    profileApi.cities(form.provinceCode).then(({ data }) => { if (active) setOptions(current => ({ ...current, cities: data ?? [] })); }).catch(() => {});
    return () => { active = false; };
  }, [form.provinceCode]);

  useEffect(() => {
    if (!form.cityCode) return undefined;
    let active = true;
    profileApi.barangays(form.cityCode).then(({ data }) => { if (active) setOptions(current => ({ ...current, barangays: data ?? [] })); }).catch(() => {});
    return () => { active = false; };
  }, [form.cityCode]);

  const upload = async (kind, file) => {
    if (!file) return;
    if (!await requestConfirm({ title: 'Upload this verification document?', message: `Send ${file.name} for verification review.`, confirmLabel: 'Upload document' })) return;
    try {
      await profileApi.uploadDocument(kind, file);
      const { data } = await profileApi.documents();
      setDocuments(data ?? []);
      toast.success('Document uploaded');
    } catch (failure) {
      toast.error(failure.message);
    }
  };

  const submit = async event => {
    event.preventDefault();
    setError('');
    if (!confirmed) {
      setError('Confirm your birthdate is correct. It cannot be changed.');
      return;
    }
    if (!form.firstName.trim() || !form.lastName.trim() || !form.phone.trim()) {
      setError('Enter your first name, last name and contact number.');
      return;
    }
    if (!await requestConfirm({ title: 'Submit your tournament profile?', message: 'Send your profile and documents for verification. Check that your birthdate is correct before submitting.', confirmLabel: 'Submit verification' })) return;
    setSubmitting(true);
    try {
      const { data } = await verificationApi.submit({
        firstName: form.firstName, lastName: form.lastName, middleName: form.middleName, suffix: form.suffix,
        birthdate: form.birthdate, sex: form.sex, phone: form.phone, team: form.team,
        address: {
          regionCode: form.regionCode, provinceCode: form.provinceCode,
          cityCode: form.cityCode, barangayCode: form.barangayCode,
        },
        birthdateConfirmed: true,
      });
      toast.success('Verification submitted. Usually confirmed within 24 hours.');
      onSubmitted?.(data);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSubmitting(false);
    }
  };

  const docsByKind = Object.fromEntries(documents.map(doc => [doc.kind, doc]));
  const addressOptions = (list, placeholder) => [{ value: 'none', label: placeholder }, ...list.map(option => ({ value: option.code, label: option.name }))];

  return (
    <Card>
      {confirmDialog}
      <CardHeader className="border-b">
        <CardTitle>Complete tournament profile</CardTitle>
        <CardDescription>Only Tournament Players can enter tournaments. Your birthdate cannot be changed after this.</CardDescription>
      </CardHeader>
      <CardContent>
        <form className="profile-form space-y-4 sm:pt-4" onSubmit={submit} noValidate>
          <div className="profile-grid">
            <Field id="vf-first" label="First name"><Input id="vf-first" required value={form.firstName} onChange={event => update('firstName', event.target.value)} /></Field>
            <Field id="vf-last" label="Last name"><Input id="vf-last" required value={form.lastName} onChange={event => update('lastName', event.target.value)} /></Field>
            <Field id="vf-middle" label="Middle name"><Input id="vf-middle" placeholder="Optional" value={form.middleName} onChange={event => update('middleName', event.target.value)} /></Field>
            <SuffixField value={form.suffix} onChange={event => update('suffix', event.target.value)} sheet hint={null} />
            <Field id="vf-birthdate" label="Birthdate"><DatePicker id="vf-birthdate" value={form.birthdate} max={dateKey(new Date())} startView="decade" showToday={false} placeholder="Select birthdate" onChange={value => update('birthdate', value)} /></Field>
            <Field label="Sex">
              <FormSelect sheet label="Sex" value={form.sex || 'none'} onValueChange={value => update('sex', value === 'none' ? '' : value)} options={[{ value: 'none', label: 'Select sex' }, { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
            </Field>
            <Field id="vf-phone" label="Contact number"><Input id="vf-phone" required type="tel" value={form.phone} onChange={event => update('phone', event.target.value)} /></Field>
            <Field id="vf-team" label="Team"><Input id="vf-team" placeholder="Optional" value={form.team} onChange={event => update('team', event.target.value)} maxLength={120} /></Field>
          </div>
          <div className="profile-grid">
            <Field label="Region" className="wide">
              <FormSelect sheet label="Region" value={form.regionCode || 'none'} onValueChange={value => { update('regionCode', value === 'none' ? '' : value); update('provinceCode', ''); update('cityCode', ''); update('barangayCode', ''); }} options={addressOptions(options.regions, 'Select region')} />
            </Field>
            <Field label="Province">
              <FormSelect sheet label="Province" value={form.provinceCode || 'none'} onValueChange={value => { update('provinceCode', value === 'none' ? '' : value); update('cityCode', ''); update('barangayCode', ''); }} options={addressOptions(options.provinces, 'Select province')} />
            </Field>
            <Field label="City / town">
              <FormSelect sheet label="City" value={form.cityCode || 'none'} onValueChange={value => { update('cityCode', value === 'none' ? '' : value); update('barangayCode', ''); }} options={addressOptions(options.cities, 'Select city')} />
            </Field>
            <Field label="Barangay" className="wide">
              <FormSelect sheet label="Barangay" value={form.barangayCode || 'none'} onValueChange={value => update('barangayCode', value === 'none' ? '' : value)} options={addressOptions(options.barangays, 'Select barangay')} />
            </Field>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Documents (private, signed links only)</p>
            {REQUIRED_DOCS.map(doc => (
              <div key={doc.value} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                <span>{doc.label} {docsByKind[doc.value] ? <span className="text-brand-accent">· Uploaded</span> : <span className="text-muted-foreground">· Missing</span>}</span>
                <label className="relative inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg border border-border px-3 text-xs font-medium hover:bg-muted focus-within:ring-3 focus-within:ring-ring/50 sm:min-h-9">
                  {docsByKind[doc.value] ? 'Replace' : 'Upload'}
                  <input type="file" className="sr-only" accept="image/*,.pdf" onChange={event => upload(doc.value, event.target.files?.[0])} />
                </label>
              </div>
            ))}
          </div>
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand-accent" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
            I confirm my birthdate is correct. It cannot be changed.
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {error.includes("can't access") && (
          <p className="text-sm"><Link to="/player/settings?tab=recovery" className="text-brand-accent hover:underline">Go to Settings &gt; Recover account</Link></p>
        )}
          <Button type="submit" size="sm" className="form-submit" disabled={submitting}>{submitting ? 'Submitting…' : 'Submit verification'}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
