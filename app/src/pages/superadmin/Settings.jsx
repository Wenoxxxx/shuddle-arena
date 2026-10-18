import { useEffect, useState } from 'react';
import { MapPinned, Mail, ShieldCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { integrationApi } from '../../lib/api';

const integrationLabels = { google: 'Google sign-in', leaflet: 'Leaflet map', resend: 'Resend password recovery' };
const integrationIcons = { google: ShieldCheck, leaflet: MapPinned, resend: Mail };

export default function SettingsPage() {
  const [integrations, setIntegrations] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    integrationApi.list().then(({ data }) => { if (active) { setIntegrations(data); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    integrationApi.history().then(({ data }) => { if (active) setHistory(data); })
      .catch(() => { /* History is optional; do not hide integration controls. */ });
    return () => { active = false; };
  }, [retry]);

  const update = async () => {
    const key = confirm;
    const enabled = !integrations[key].enabled;
    setBusy(true);
    setError('');
    try {
      if (key === 'google') await integrationApi.setGoogle(enabled);
      else await integrationApi.setEnabled(key, enabled);
      const [{ data }, { data: changes }] = await Promise.all([integrationApi.list(), integrationApi.history()]);
      setIntegrations(data);
      setHistory(changes);
      setConfirm(null);
    } catch (failure) {
      setError(failure.message);
      setConfirm(null);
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
          <CardDescription>Changes take effect immediately. Disabled features remain visible with a maintenance notice.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
           {error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">Could not load integration settings: {error} <Button type="button" variant="outline" onClick={() => { setError(''); setRetry(value => value + 1); }}>Retry</Button></div>}
           {!integrations && !error && <p role="status">Loading integration settings…</p>}
           {Object.entries(integrationLabels).map(([key, label]) => {
             const integration = integrations?.[key];
             const Icon = integrationIcons[key];
            return <div key={key} className="rounded-2xl border border-brand-accent/15 bg-brand-bg p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-accent/10 text-brand-accent"><Icon size={19} aria-hidden="true" /></span>
                <div>
                  <h2 className="font-display font-semibold text-brand-text">{label}</h2>
                   <p className="text-sm text-muted-foreground">{integration ? <>{integration.enabled ? 'Enabled' : 'Disabled'}{!integration.configured && ' · Not configured'}{key === 'google' && ` · ${integration.googleOnlyAccounts} active Google-only accounts`}</> : 'Status unavailable'}</p>
                </div>
              </div>
               <Button type="button" onClick={() => setConfirm(key)} disabled={busy || !integration || (!integration.enabled && !integration.configured)} className={`min-w-36 rounded-full ${integration?.enabled ? 'bg-red-600 text-white hover:bg-red-700' : ''}`}>
                 {integration?.enabled ? 'Disable' : 'Enable'}
              </Button>
            </div>
             {key === 'google' && integration?.enabled && integration.googleOnlyAccounts > 0 &&
              <p className="mt-3 text-sm text-amber-700">Disabling is blocked until every Google-only user sets a password. {integrations.resend.enabled ? 'They can request a password link.' : 'Enable Resend first so they can request a password link.'}</p>}
          </div>; })}
        </CardContent>
      </Card>
      <Card className="mt-6 border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl">Integration activity</CardTitle>
          <CardDescription>Recent changes, newest first. Times shown in your local timezone.</CardDescription>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? <p className="text-sm text-muted-foreground">No integration changes recorded yet.</p> :
            <ol className="divide-y divide-border">
              {history.map(entry => <li key={entry._id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                <div><span className="font-semibold text-brand-text">{integrationLabels[entry.key === 'google_auth' ? 'google' : entry.key]}</span>
                  <span className="text-muted-foreground"> · {entry.previousEnabled ? 'Enabled' : 'Disabled'} → {entry.enabled ? 'Enabled' : 'Disabled'}</span>
                  <p className="text-muted-foreground">By {entry.changedByName} ({entry.changedByEmail})</p>
                </div>
                <time dateTime={entry.changedAt} className="text-muted-foreground">{new Date(entry.changedAt).toLocaleString()}</time>
              </li>)}
            </ol>}
        </CardContent>
      </Card>
      {confirm && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setConfirm(null); }}>
         <div role="alertdialog" aria-modal="true" aria-labelledby="integration-confirm-title" aria-describedby="integration-confirm-description" onKeyDown={event => { if (event.key === 'Escape' && !busy) setConfirm(null); }} className="w-full max-w-md rounded-2xl border border-brand-accent/15 bg-brand-bg p-6 text-center shadow-2xl">
          <h2 id="integration-confirm-title" className="font-display text-xl font-bold text-brand-text">{integrations[confirm].enabled ? 'Disable' : 'Enable'} {integrationLabels[confirm]}?</h2>
          <p id="integration-confirm-description" className="mt-2 text-sm text-brand-text-mute">{integrations[confirm].enabled ? 'This feature will become unavailable and users will see a maintenance notice.' : 'This feature will become available to users.'}{confirm === 'google' && ' Existing sessions remain active.'}</p>
           <div className="mt-6 flex justify-center gap-2">
             <Button type="button" variant="outline" autoFocus onClick={() => setConfirm(null)} disabled={busy} className="rounded-full">Cancel</Button>
             <Button type="button" onClick={update} disabled={busy} className={`rounded-full ${integrations[confirm].enabled ? 'bg-red-600 text-white hover:bg-red-700' : ''}`}>{busy ? 'Saving…' : 'Confirm'}</Button>
          </div>
        </div>
      </div>}
    </Page>
  );
}
