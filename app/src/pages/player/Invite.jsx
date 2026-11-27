import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { entryApi } from '../../lib/api';
import { useConfirm } from '../../hooks/use-confirm';

/** One-time email invite links land here; sign-in is required before the answer applies. */
export default function InvitePage() {
  const { entryId } = useParams();
  const [params] = useSearchParams();
  const action = params.get('action') === 'decline' ? 'decline' : 'accept';
  const token = params.get('token') ?? '';
  const [status, setStatus] = useState('ready');
  const [message, setMessage] = useState('');
  const [requestConfirm, confirmDialog] = useConfirm();
  const accepting = action === 'accept';

  async function respond() {
    if (!await requestConfirm({
      title: accepting ? 'Accept this invitation?' : 'Decline this invitation?',
      message: accepting ? 'The entry will go to the organizer for review.' : 'The entry invitation will be closed.',
      confirmLabel: accepting ? 'Accept invitation' : 'Decline invitation',
    })) return;
    setStatus('working');
    try {
      try { await entryApi.respondInvite(entryId, action, token || undefined); }
      catch (failure) {
        if (failure.status !== 404) throw failure;
        await entryApi.respond(entryId, action, token || undefined);
      }
      setStatus('done');
      setMessage(accepting ? 'Invite accepted. The entry is now under review.' : 'Invite declined. The entry was cancelled.');
    } catch (failure) {
      setStatus('error');
      setMessage(failure.message);
      toast.error(failure.message);
    }
  }

  return (
    <Page>
      {confirmDialog}
      <PageHeader title={action === 'accept' ? 'Accept invite' : 'Decline invite'} />
      <Card>
        <CardHeader className="border-b">
          <CardTitle>{status === 'working' ? 'Sending your answer…' : status === 'done' ? 'Answer saved' : 'Tournament invitation'}</CardTitle>
          <CardDescription>Each email link works once and expires with the invite. Sign-in is required.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 pt-4">
          {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
          <div className="flex flex-wrap gap-2">
            {status !== 'done' && <Button size="sm" disabled={status === 'working'} onClick={respond}>{accepting ? 'Accept invite' : 'Decline invite'}</Button>}
            <Button size="sm" variant="outline" nativeButton={false} render={<Link to="/player/entries" />}>Go to My entries</Button>
          </div>
        </CardContent>
      </Card>
    </Page>
  );
}
