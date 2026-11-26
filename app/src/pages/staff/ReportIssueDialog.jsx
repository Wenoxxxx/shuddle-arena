import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { FormSelect } from '../../components/ui/FormSelect';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { apiRequest } from '../../lib/api';

const priorities = ['low', 'medium', 'high', 'critical'].map(value => ({ value, label: value }));
const categories = [
  { value: 'facility', label: 'Court or facility (goes to staff)' },
  { value: 'system', label: 'System or app (goes to superadmins)' },
];

/** Report an on-site or system issue; it lands in the matching Problems queue. */
export default function ReportIssueDialog({ onClose }) {
  const [form, setForm] = useState({ title: '', description: '', priority: 'medium', category: 'facility' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = name => value => setForm(current => ({ ...current, [name]: value }));

  const submit = async event => {
    event.preventDefault();
    if (!form.title.trim() || form.description.trim().length < 5) {
      setError('Enter a title and details of at least 5 characters.');
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/issues', { method: 'POST', body: { ...form, title: form.title.trim(), description: form.description.trim() } });
      toast.success('Issue reported');
      onClose();
    } catch (failure) { setError(failure.message); setBusy(false); }
  };

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Report an issue</DialogTitle>
        <DialogDescription>Court and facility problems go to staff; system problems go to superadmins.</DialogDescription>
      </DialogHeader>
      <DialogBody>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <div className="grid gap-2"><Label htmlFor="issue-title">Title</Label><Input id="issue-title" required maxLength={255} value={form.title} onChange={event => set('title')(event.target.value)} placeholder="Net sagging on Court 04" /></div>
          <div className="grid gap-2"><Label htmlFor="issue-details">Details</Label><Textarea id="issue-details" required minLength={5} maxLength={2000} rows={4} value={form.description} onChange={event => set('description')(event.target.value)} placeholder="What is broken and where exactly?" /></div>
          <div className="grid gap-2"><Label>Problem type</Label><FormSelect label="Problem type" value={form.category} onValueChange={set('category')} options={categories} /></div>
          <div className="grid gap-2"><Label>Priority</Label><FormSelect label="Issue priority" value={form.priority} onValueChange={set('priority')} options={priorities} className="capitalize" /></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !form.title.trim() || form.description.trim().length < 5}>{busy ? 'Reporting…' : 'Submit report'}</Button>
          </div>
        </form>
      </DialogBody>
    </DialogContent>
  </Dialog>;
}
