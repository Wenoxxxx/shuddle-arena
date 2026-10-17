import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { integrationApi } from '../../lib/api';

export default function SettingsPage() {
  const [google, setGoogle] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    integrationApi.list().then(({ data }) => setGoogle(data.google))
      .catch(failure => setError(failure.message));
  }, []);

  const update = async () => {
    setBusy(true);
    setError('');
    try {
      await integrationApi.setGoogle(!google.enabled);
      const { data } = await integrationApi.list();
      setGoogle(data.google);
      setConfirm(false);
    } catch (failure) {
      setError(failure.message);
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Configuration" title="Settings" description="Manage active platform integrations." />
      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-display text-xl text-foreground">
            <ShieldCheck size={19} className="text-brand-accent" /> Integrations
          </CardTitle>
          <CardDescription>Changes take effect immediately for new sign-in attempts.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {!google && !error && <p role="status">Loading integration settings…</p>}
          {google && <div className="rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold">Google sign-in</h2>
                <p className="text-sm text-muted-foreground">{google.enabled ? 'Enabled' : 'Disabled'} · {google.googleOnlyAccounts} active Google-only accounts</p>
              </div>
              <Button type="button" onClick={() => setConfirm(true)} disabled={busy || (!google.enabled && !google.configured)}>
                {google.enabled ? 'Disable' : 'Enable'} Google sign-in
              </Button>
            </div>
            {google.enabled && google.googleOnlyAccounts > 0 &&
              <p className="mt-3 text-sm text-amber-700">Disabling is blocked until every Google-only user sets a password. {google.recoveryConfigured ? 'They can request a password link.' : 'Configure Resend first so they can request a password link.'}</p>}
            {confirm && <div role="group" aria-label="Confirm Google integration change" className="mt-4 rounded-lg border border-border bg-muted/30 p-4">
              <p className="mb-3 text-sm">Confirm {google.enabled ? 'disabling' : 'enabling'} Google sign-in? Existing sessions remain active.</p>
              <div className="flex gap-2">
                <Button type="button" onClick={update} disabled={busy}>{busy ? 'Saving…' : `Confirm ${google.enabled ? 'disable' : 'enable'}`}</Button>
                <Button type="button" variant="outline" onClick={() => setConfirm(false)} disabled={busy}>Cancel</Button>
              </div>
            </div>}
          </div>}
        </CardContent>
      </Card>
    </Page>
  );
}
