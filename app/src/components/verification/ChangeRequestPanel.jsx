import { useEffect, useState } from 'react';
import { useConfirm } from '../../hooks/use-confirm';
import { toast } from 'sonner';
import { Button } from '../ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { FormSelect } from '../ui/FormSelect';
import SuffixField from '../profile/SuffixField';
import '../profile/profile-form.css';
import { profileApi, verificationApi } from '../../lib/api';

const REASONS = [
  { value: 'marriage', label: 'Marriage' },
  { value: 'legal_name_change', label: 'Legally changed name' },
  { value: 'correction', label: 'Correction of an error in my name or sex' },
  { value: 'other', label: 'Other (explain)' },
];

const PROOF_LABELS = {
  marriage_certificate: 'Marriage certificate',
  court_order: 'Court order or legal document',
  corrected_birth_certificate: 'Corrected PSA birth certificate',
  new_valid_id: 'New valid ID showing the new name',
};

export default function ChangeRequestPanel({ profile }) {
  const [requests, setRequests] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [form, setForm] = useState({
    reason: 'marriage', explanation: '',
    requestedFirstName: profile?.firstName ?? '', requestedLastName: profile?.lastName ?? '',
    requestedMiddleName: profile?.middleName ?? '', requestedSuffix: profile?.suffix ?? '',
    requestedSex: profile?.sex ?? '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [requestConfirm, confirmDialog] = useConfirm();

  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));

  const reload = () => Promise.all([verificationApi.myChangeRequests(), profileApi.documents()])
    .then(([mine, docs]) => { setRequests(mine.data ?? []); setDocuments(docs.data ?? []); })
    .catch(() => {});

  useEffect(() => { reload(); }, []);

  const upload = async (kind, file) => {
    if (!file) return;
    if (!await requestConfirm({ title: 'Upload this supporting document?', message: `Send ${file.name} as proof for your change request.`, confirmLabel: 'Upload document' })) return;
    try {
      await profileApi.uploadDocument(kind, file);
      const { data } = await profileApi.documents();
      setDocuments(data ?? []);
      toast.success('Proof uploaded');
    } catch (failure) {
      toast.error(failure.message);
    }
  };

  const submit = async event => {
    event.preventDefault();
    setError('');
    if (!form.requestedFirstName.trim() || !form.requestedLastName.trim()) {
      setError('Enter the new first and last name.');
      return;
    }
    if (!await requestConfirm({ title: 'Send this change request?', message: 'Send the requested profile changes for review. New tournament entries pause while the request is pending.', confirmLabel: 'Submit request' })) return;
    setSubmitting(true);
    try {
      await verificationApi.submitChangeRequest(form);
      toast.success('Change request submitted. New entries are blocked until it is decided.');
      setForm(current => ({ ...current, explanation: '' }));
      await reload();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSubmitting(false);
    }
  };

  const docsByKind = Object.fromEntries(documents.map(doc => [doc.kind, doc]));
  const openRequest = requests.find(request => request.status === 'pending');
  const proofKinds = ['marriage_certificate', 'court_order', 'corrected_birth_certificate', 'new_valid_id'];

  return (
    <div className="space-y-4">
      {confirmDialog}
      <Card>
        <CardHeader className="border-b">
          <CardTitle>Request a change</CardTitle>
          <CardDescription>Name and sex only. One open request at a time, up to 3 per month. New entries are blocked while a request is pending.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="profile-form space-y-4 sm:pt-4" onSubmit={submit} noValidate>
            <div className="profile-grid">
              <div className="wide grid gap-1.5">
                <Label>Reason</Label>
                <FormSelect sheet label="Reason" value={form.reason} onValueChange={value => update('reason', value)} options={REASONS} />
              </div>
              <div className="wide grid gap-1.5">
                <Label htmlFor="cr-explain">Explanation</Label>
                <Input id="cr-explain" value={form.explanation} onChange={event => update('explanation', event.target.value)} placeholder="Explain the change" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="cr-first">New first name</Label>
                <Input id="cr-first" required value={form.requestedFirstName} onChange={event => update('requestedFirstName', event.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="cr-last">New last name</Label>
                <Input id="cr-last" required value={form.requestedLastName} onChange={event => update('requestedLastName', event.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="cr-middle">New middle name</Label>
                <Input id="cr-middle" value={form.requestedMiddleName} onChange={event => update('requestedMiddleName', event.target.value)} />
              </div>
              <SuffixField value={form.requestedSuffix} onChange={event => update('requestedSuffix', event.target.value)} sheet hint={null} />
              <div className="grid gap-1.5">
                <Label>New sex</Label>
                <FormSelect sheet label="New sex" value={form.requestedSex || 'none'} onValueChange={value => update('requestedSex', value === 'none' ? '' : value)} options={[{ value: 'none', label: 'Select sex' }, { value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} />
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Proof documents</p>
              {proofKinds.map(kind => (
                <div key={kind} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                  <span>{PROOF_LABELS[kind]} {docsByKind[kind] ? <span className="text-brand-accent">· Uploaded</span> : <span className="text-muted-foreground">· Missing</span>}</span>
                  <label className="relative inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg border border-border px-3 text-xs font-medium hover:bg-muted focus-within:ring-3 focus-within:ring-ring/50 sm:min-h-9">
                    {docsByKind[kind] ? 'Replace' : 'Upload'}
                    <input type="file" className="sr-only" accept="image/*,.pdf" onChange={event => upload(kind, event.target.files?.[0])} />
                  </label>
                </div>
              ))}
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="submit" size="sm" className="form-submit" disabled={submitting || Boolean(openRequest)}>{openRequest ? 'Request pending review' : submitting ? 'Submitting…' : 'Submit change request'}</Button>
          </form>
        </CardContent>
      </Card>
      {requests.length > 0 && (
        <Card>
          <CardHeader className="border-b"><CardTitle>My requests</CardTitle></CardHeader>
          <CardContent className="space-y-2 pt-4">
            {requests.map(request => (
              <div key={request.id ?? request._id} className="rounded-lg border border-border p-3 text-sm">
                <p className="font-medium capitalize">{request.reason?.replaceAll('_', ' ')} · {request.status}{request.overdue ? ' · Overdue' : ''}</p>
                <p className="text-muted-foreground">{request.requestedFirstName} {request.requestedLastName} · {request.requestedSex}{request.decisionNote ? ` · Note: ${request.decisionNote}` : ''}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
