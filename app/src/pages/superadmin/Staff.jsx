import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { adminApi } from '../../lib/api';

export default function StaffPage() {
  const [staff, setStaff] = useState([]);
  const [selected, setSelected] = useState(null);
  const [action, setAction] = useState('investigated');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => { adminApi.staff().then(({ data }) => setStaff(data)).catch(failure => setError(failure.message)); }, []);
  const record = async event => {
    event.preventDefault();
    try {
      await adminApi.oversight(selected._id, { action, reason });
      setSelected(null); setReason(''); setError(''); setMessage('Oversight action recorded in audit history.');
    } catch (failure) { setError(failure.message); }
  };
  return <Page><PageHeader eyebrow="Account oversight" title="Staff" description="Review venue assignments and record oversight actions." />
     {error && <p role="alert" className="text-sm text-red-600">{error}</p>}{message && <p role="status" className="rounded-xl border border-brand-accent/20 bg-brand-accent/5 p-3 text-sm">{message}</p>}
     <div className="grid gap-4 md:grid-cols-2">{staff.map(item => <Card key={item._id}>
       <CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><CardTitle>{item.user ? `${item.user.profile?.firstName} ${item.user.profile?.lastName}` : item.inviteEmail ?? 'Unassigned staff'}</CardTitle><p className="mt-1 break-all text-xs text-muted-foreground">{item.user?.email ?? item.inviteEmail}</p></div><StatusPill tone={item.status === 'active' ? 'success' : 'warning'}>{item.status}</StatusPill></div></CardHeader>
       <CardContent className="flex flex-1 flex-col gap-4 text-sm"><div className="space-y-2 text-muted-foreground"><p><span className="font-medium text-foreground">Venue:</span> {item.facility?.name ?? String(item.facilityId)}</p><p><span className="font-medium text-foreground">Account:</span> {item.user?.status ?? 'Not accepted'}</p><p><span className="font-medium text-foreground">Permissions:</span> {item.permissions?.join(', ') || 'None'}</p></div>
         <Button variant="outline" className="mt-auto w-fit" onClick={() => { setSelected(item); setMessage(''); }}>Record oversight action</Button>
       </CardContent></Card>)}</div>
     {staff.length === 0 && !error && <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No staff assignments found.</CardContent></Card>}
    {selected && <Card><CardHeader><CardTitle>Oversight: {selected.user?.email ?? selected.inviteEmail}</CardTitle></CardHeader><CardContent>
      <form onSubmit={record} className="grid max-w-xl gap-3"><label className="grid gap-1 text-sm">Action<select className="rounded-lg border border-border bg-background p-2" value={action} onChange={event => setAction(event.target.value)}><option value="investigated">Investigated</option><option value="warning_issued">Warning issued</option><option value="referred">Referred</option></select></label>
        <label className="grid gap-1 text-sm">Findings / reason<textarea required minLength={5} maxLength={1000} className="rounded-lg border border-border bg-background p-2" value={reason} onChange={event => setReason(event.target.value)} /></label>
        <div className="flex gap-2"><Button type="submit">Record</Button><Button type="button" variant="outline" onClick={() => setSelected(null)}>Cancel</Button></div>
      </form>
    </CardContent></Card>}
  </Page>;
}
