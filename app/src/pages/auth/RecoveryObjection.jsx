import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { recoveryApi } from '../../lib/api';

/** Logged-out objection landing for the old-email holder: one-time link, expires with the hold. */
export default function RecoveryObjectionPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [status, setStatus] = useState('working');
  const [message, setMessage] = useState('Checking this link…');

  useEffect(() => {
    let active = true;
    recoveryApi.submitObjection(id, token)
      .then(() => {
        if (!active) return;
        setStatus('done');
        setMessage('The transfer was cancelled and flagged for Super Admin review. Your account is unchanged.');
      })
      .catch(failure => {
        if (!active) return;
        setStatus('error');
        setMessage(failure.message);
      });
    return () => { active = false; };
  }, [id, token]);

  return (
    <Page>
      <PageHeader eyebrow="Account recovery" title="Cancel account transfer" />
      <Card>
        <CardHeader className="border-b">
          <CardTitle>{status === 'working' ? 'Working…' : status === 'done' ? 'Transfer cancelled' : 'Link did not work'}</CardTitle>
          <CardDescription>This one-time link works only until the 48-hour hold ends.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 pt-4">
          <p role="status" className="text-sm text-muted-foreground">{message}</p>
          <Link to="/auth/login"><Button size="sm">Back to sign in</Button></Link>
        </CardContent>
      </Card>
    </Page>
  );
}
