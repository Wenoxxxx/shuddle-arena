import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { adminApi } from '../../lib/api';

export default function AuditPage() {
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { adminApi.audit().then(({ data }) => setEntries(data)).catch(failure => setError(failure.message)); }, []);
  return <Page><PageHeader eyebrow="Accountability" title="Audit history" description="Recent administrative changes and recorded decisions." />
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
     <Card><CardHeader><CardTitle>Recent actions</CardTitle></CardHeader><CardContent className="divide-y divide-border">
       {entries.map(entry => <div key={entry._id} className="space-y-2 py-5 text-sm first:pt-0 last:pb-0">
         <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold capitalize text-foreground">{entry.action.replaceAll('_', ' ')} · {entry.targetType}</p><time dateTime={entry.createdAt} className="text-xs text-muted-foreground">{new Date(entry.createdAt).toLocaleString()}</time></div>
         <p className="leading-relaxed">{entry.reason}</p>
         <p className="break-all text-xs text-muted-foreground">Target: {entry.targetId} · By: {entry.actorId}</p>
         <p className="break-words rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">Before: {entry.before} → After: {entry.after}</p>
      </div>)}
      {entries.length === 0 && !error && <p className="py-6 text-sm text-muted-foreground">No administrative actions recorded.</p>}
    </CardContent></Card>
  </Page>;
}
