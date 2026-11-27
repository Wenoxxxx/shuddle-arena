import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import DatePicker from '../../components/shared/DatePicker';
import SuffixField from '../../components/profile/SuffixField';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { recoveryApi } from '../../lib/api';
import { dateKey } from '../../lib/calendar-date';
import { useConfirm } from '../../hooks/use-confirm';

export default function RecoveryPage({ embedded = false }) {
  const [form, setForm] = useState({ firstName: '', lastName: '', middleName: '', suffix: '', birthdate: '', note: '' });
  const [file, setFile] = useState(null);
  const [requests, setRequests] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [requestConfirm, confirmDialog] = useConfirm();

  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));

  const load = () => recoveryApi.mine()
    .then(({ data }) => setRequests(data ?? []))
    .catch(failure => setError(failure.message));
  useEffect(() => { load(); }, []);

  const submit = async event => {
    event.preventDefault();
    setError('');
    if (!form.firstName.trim() || !form.lastName.trim() || !form.note.trim()) {
      setError('Enter your first name, last name and a note about your old account.');
      return;
    }
    if (!file) { setError('Attach a photo of your valid ID.'); return; }
    if (!await requestConfirm({ title: 'Submit the recovery request?', message: 'Send your request and ID to the account recovery team for review.', confirmLabel: 'Submit request' })) return;
    setSubmitting(true);
    try {
      await recoveryApi.submit({ ...form, file });
      toast.success('Recovery request submitted (max 3 per day). The old address gets an objection link on approval.');
      setForm({ firstName: '', lastName: '', middleName: '', suffix: '', birthdate: '', note: '' });
      setFile(null);
      await load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSubmitting(false);
    }
  };

  const content = (
    <>
      {confirmDialog}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader className="border-b">
            <CardTitle>Recovery form</CardTitle>
            <CardDescription>Enter the name and birthdate on your old verified account, exactly as on your ID.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4 pt-4" onSubmit={submit} noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5"><Label htmlFor="rc-first">First name</Label><Input id="rc-first" required value={form.firstName} onChange={event => update('firstName', event.target.value)} /></div>
                <div className="grid gap-1.5"><Label htmlFor="rc-last">Last name</Label><Input id="rc-last" required value={form.lastName} onChange={event => update('lastName', event.target.value)} /></div>
                <div className="grid gap-1.5"><Label htmlFor="rc-middle">Middle name (optional)</Label><Input id="rc-middle" value={form.middleName} onChange={event => update('middleName', event.target.value)} /></div>
                <SuffixField value={form.suffix} onChange={event => update('suffix', event.target.value)} />
                <div className="grid gap-1.5"><Label>Birthdate</Label><DatePicker value={form.birthdate} max={dateKey(new Date())} startView="decade" showToday={false} onChange={value => update('birthdate', value)} /></div>
                <div className="grid gap-1.5"><Label htmlFor="rc-note">Note</Label><Input id="rc-note" required value={form.note} maxLength={1000} onChange={event => update('note', event.target.value)} placeholder="What happened to your old account access?" /></div>
              </div>
              <div className="grid gap-1.5">
                <Label>Photo of your valid ID (private, signed links only)</Label>
                <Input type="file" accept="image/*,.pdf" onChange={event => setFile(event.target.files?.[0] ?? null)} />
              </div>
              <Button type="submit" size="sm" disabled={submitting}>{submitting ? 'Submitting…' : 'Submit recovery request'}</Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="border-b">
            <CardTitle>My requests</CardTitle>
            <CardDescription>Only your own status is shown here — never the old account's details.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 pt-4">
            {requests.length === 0 && <p className="text-sm text-muted-foreground">No requests yet.</p>}
            {requests.map(request => (
              <div key={request.id} className="rounded-xl border border-border p-3 text-sm">
                <p className="font-medium capitalize">{request.status.replaceAll('_', ' ')}{request.flagged ? ' · flagged' : ''}</p>
                <p className="text-muted-foreground">{request.firstName} {request.lastName} · submitted {request.createdAt ? new Date(request.createdAt).toLocaleDateString() : '—'}</p>
                {request.holdUntil && request.status === 'approved_hold' && <p className="text-muted-foreground">Transfer after {new Date(request.holdUntil).toLocaleString()} unless the old address objects.</p>}
                {request.reasonLabel && <p className="text-muted-foreground">Reason: {request.reasonLabel}{request.decisionNote ? ` — ${request.decisionNote}` : ''}</p>}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );

  if (embedded) return content;

  return (
    <Page>
      <PageHeader title="Recover account" description="Claim your verified identity from a new account. Limit 3 requests per email per day." />
      {content}
    </Page>
  );
}
