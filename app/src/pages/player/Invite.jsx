import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { entryApi } from '../../lib/api';

/** One-time email invite links land here; sign-in is required before the answer applies. */
export default function InvitePage() {
  const { entryId } = useParams();
  const [params] = useSearchParams();
  const action = params.get('action') === 'decline' ? 'decline' : 'accept';
  const token = params.get('token') ?? '';
  const [status, setStatus] = useState('working');
  const [message, setMessage] = useState('Applying your answer…');

  useEffect(() => {
    let active = true;
    entryApi.respondInvite(entryId, action, token || undefined)
      .then(() => { if (active) { setStatus('done'); setMessage(action === 'accept' ? 'Invite accepted. The entry is now under review.' : 'Invite declined. The entry was cancelled.'); } })
      .catch(() => {
        if (!active) return;
        // A token link for a pending invite may be a partner invite instead.
        entryApi.respond(entryId, action, token || undefined)
          .then(() => { setStatus('done'); setMessage(action === 'accept' ? 'Invite accepted. The entry is now under review.' : 'Invite declined. The entry was cancelled.'); })
          .catch(second => { setStatus('error'); setMessage(second.message); toast.error(second.message); });
      });
    return () => { active = false; };
  }, [entryId, action, token]);

  return (
    <Page>
      <PageHeader eyebrow="Invite" title={action === 'accept' ? 'Accept invite' : 'Decline invite'} />
      <Card>
        <CardHeader className="border-b">
          <CardTitle>{status === 'working' ? 'Working…' : status === 'done' ? 'Done' : 'Link did not work'}</CardTitle>
          <CardDescription>Each email link works once and expires with the invite. Sign-in is required.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 pt-4">
          <p role="status" className="text-sm text-muted-foreground">{message}</p>
          <Link to="/player/entries"><Button size="sm">Go to My entries</Button></Link>
        </CardContent>
      </Card>
    </Page>
  );
}
