import { useEffect, useState } from 'react';
import { Activity, KeyRound, MapPinned, Mail, Power, PowerOff, ShieldCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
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
  const [editor, setEditor] = useState(null);
  const [draft, setDraft] = useState({});
  const [editorBusy, setEditorBusy] = useState(false);
  const [editorError, setEditorError] = useState('');
  const [editorNotice, setEditorNotice] = useState('');

  useEffect(() => {
    let active = true;
    integrationApi.list().then(({ data }) => { if (active) { setIntegrations(data); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    integrationApi.history().then(({ data }) => { if (active) setHistory(data); })
      .catch(() => { /* History is optional; do not hide integration controls. */ });
    return () => { active = false; };
  }, [retry]);

  const refresh = async () => {
    const [{ data }, { data: changes }] = await Promise.all([integrationApi.list(), integrationApi.history()]);
    setIntegrations(data);
    setHistory(changes);
    return data;
  };

  const update = async () => {
    const key = confirm;
    const enabled = !integrations[key].enabled;
    setBusy(true);
    setError('');
    try {
      if (key === 'google') await integrationApi.setGoogle(enabled);
      else await integrationApi.setEnabled(key, enabled);
      await refresh();
      setConfirm(null);
    } catch (failure) {
      setError(failure.message);
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  const openEditor = key => {
    if (editor === key) { setEditor(null); return; }
    const integration = integrations[key];
    setEditor(key);
    setEditorError('');
    setEditorNotice('');
    setDraft(key === 'google'
      ? { clientId: integration.clientId.overridden ? integration.clientId.value : '', clientSecret: '' }
      : { fromEmail: integration.fromEmail.overridden ? integration.fromEmail.value : '', apiKey: '' });
  };

  const closeEditor = () => {
    setEditor(null);
    setDraft({});
    setEditorError('');
    setEditorNotice('');
  };

  const saveCredentials = async event => {
    event.preventDefault();
    setEditorBusy(true);
    setEditorError('');
    setEditorNotice('');
    try {
      if (editor === 'google') {
        const body = { clientId: draft.clientId.trim() };
        if (draft.clientSecret.trim()) body.clientSecret = draft.clientSecret.trim();
        await integrationApi.setGoogle(body);
      } else {
        const body = { fromEmail: draft.fromEmail.trim() };
        if (draft.apiKey.trim()) body.apiKey = draft.apiKey.trim();
        await integrationApi.setResend(body);
      }
      await refresh();
      setDraft(value => ({ ...value, clientSecret: '', apiKey: '' }));
      setEditorNotice('Credentials saved.');
    } catch (failure) {
      setEditorError(failure.message);
    } finally {
      setEditorBusy(false);
    }
  };

  const clearOverride = async field => {
    setEditorBusy(true);
    setEditorError('');
    setEditorNotice('');
    try {
      if (editor === 'google') await integrationApi.setGoogle({ [field]: null });
      else await integrationApi.setResend({ [field]: null });
      await refresh();
      setDraft(value => ({ ...value, [field]: '' }));
      setEditorNotice('Server default restored.');
    } catch (failure) {
      setEditorError(failure.message);
    } finally {
      setEditorBusy(false);
    }
  };

  const credentialSummary = (key, integration) => {
    if (key === 'google') {
      return <p className="mt-1 break-all text-xs text-brand-text-mute">
        Client ID: {integration.clientId.overridden ? <span className="font-semibold text-brand-text">{integration.clientId.value}</span> : 'server default'}
      </p>;
    }
    return <div className="mt-1 space-y-0.5 text-xs text-brand-text-mute">
      <p>API key: {integration.apiKey.overridden ? <span className="font-semibold text-brand-text">{integration.apiKey.masked || 'custom'}</span> : integration.apiKey.configured ? 'server default' : 'not configured'}</p>
      <p className="break-all">From: {integration.fromEmail.overridden ? <span className="font-semibold text-brand-text">{integration.fromEmail.value}</span> : integration.fromEmail.value || 'not configured'}</p>
    </div>;
  };

  const credentialEditor = (key, integration) => {
    if (editor !== key) return null;
    return <form onSubmit={saveCredentials} className="mt-4 space-y-4 rounded-lg border border-border bg-muted/20 p-4">
      {key === 'google' ? <>
        <div className="space-y-1.5">
          <Label htmlFor="google-client-id">Google client ID</Label>
          <Input id="google-client-id" value={draft.clientId} autoComplete="off" spellCheck={false}
            placeholder={integration.clientId.default || integration.clientId.value || 'Paste a Google OAuth client ID'}
            onChange={event => setDraft(value => ({ ...value, clientId: event.target.value }))} />
          <p className="text-xs text-brand-text-mute">Server default: <span className="break-all">{integration.clientId.default || 'not configured'}</span></p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="google-client-secret">Google client secret <span className="font-normal text-brand-text-mute">(optional)</span></Label>
          <Input id="google-client-secret" type="password" autoComplete="new-password" value={draft.clientSecret}
            placeholder={integration.clientSecret.overridden ? 'Custom secret saved — leave blank to keep it' : 'Paste the matching client secret'}
            onChange={event => setDraft(value => ({ ...value, clientSecret: event.target.value }))} />
          <p className="text-xs text-brand-text-mute">Only needed when the custom client ID belongs to a different OAuth client.</p>
          {integration.clientSecret.overridden && <Button type="button" variant="link" size="xs" className="px-0" disabled={editorBusy} onClick={() => clearOverride('clientSecret')}>Use server default secret</Button>}
        </div>
        {integration.clientId.overridden && <Button type="button" variant="link" size="xs" className="px-0" disabled={editorBusy} onClick={() => clearOverride('clientId')}>Use server default client ID</Button>}
      </> : <>
        <div className="space-y-1.5">
          <Label htmlFor="resend-api-key">Resend API key</Label>
          <Input id="resend-api-key" type="password" autoComplete="new-password" value={draft.apiKey}
            placeholder={integration.apiKey.overridden ? `Saved ${integration.apiKey.masked} — leave blank to keep it` : integration.apiKey.masked ? `Server default ${integration.apiKey.masked}` : 're_...'}
            onChange={event => setDraft(value => ({ ...value, apiKey: event.target.value }))} />
          {integration.apiKey.overridden && <Button type="button" variant="link" size="xs" className="px-0" disabled={editorBusy} onClick={() => clearOverride('apiKey')}>Use server default API key</Button>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="resend-from-email">Resend from email</Label>
          <Input id="resend-from-email" type="email" autoComplete="off" value={draft.fromEmail}
            placeholder={integration.fromEmail.default || integration.fromEmail.value || 'noreply@example.com'}
            onChange={event => setDraft(value => ({ ...value, fromEmail: event.target.value }))} />
          {integration.fromEmail.overridden && <Button type="button" variant="link" size="xs" className="px-0" disabled={editorBusy} onClick={() => clearOverride('fromEmail')}>Use server default email</Button>}
        </div>
      </>}
      {editorError && <p role="alert" className="text-sm text-destructive">{editorError}</p>}
      {editorNotice && <p role="status" className="text-sm text-brand-accent">{editorNotice}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={editorBusy}>
          {editorBusy ? 'Saving…' : 'Save credentials'}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={closeEditor} disabled={editorBusy}>Close</Button>
      </div>
    </form>;
  };

  return (
    <Page className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Configuration" title="Settings" description="Manage active platform integrations." />
      <Card >
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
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
             const customisable = key === 'google' || key === 'resend';
             return <div key={key} className="rounded-lg border border-border bg-background p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-accent/10 text-brand-accent"><Icon size={19} aria-hidden="true" /></span>
                <div>
                  <h2 className="font-display font-semibold text-brand-text">{label}</h2>
                   <p className="text-sm text-muted-foreground">{integration ? <>{integration.enabled ? 'Enabled' : 'Disabled'}{!integration.configured && ' · Not configured'}{key === 'google' && ` · ${integration.googleOnlyAccounts} active Google-only accounts`}</> : 'Status unavailable'}</p>
                   {integration && customisable && credentialSummary(key, integration)}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {integration && customisable && <Button type="button" variant="outline" onClick={() => openEditor(key)} disabled={busy} aria-expanded={editor === key} className="min-w-32">
                  <KeyRound size={16} aria-hidden="true" /> {editor === key ? 'Close' : 'Customize'}
                </Button>}
                <Button type="button" variant={integration?.enabled ? 'destructive' : 'default'} onClick={() => setConfirm(key)} disabled={busy || !integration || (!integration.enabled && !integration.configured)} className="min-w-32">
                  {integration?.enabled ? 'Disable' : 'Enable'}
                </Button>
              </div>
            </div>
            {integration && customisable && credentialEditor(key, integration)}
             {key === 'google' && integration?.enabled && integration.googleOnlyAccounts > 0 &&
              <p className="mt-3 text-sm text-amber-700">Disabling is blocked until every Google-only user sets a password. {integrations.resend.enabled ? 'They can request a password link.' : 'Enable Resend first so they can request a password link.'}</p>}
          </div>; })}
        </CardContent>
      </Card>
      <Card className="mt-6 border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Activity size={19} className="text-brand-accent" /> Integration activity</CardTitle>
          <CardDescription>Recent changes, newest first. Times shown in your local timezone.</CardDescription>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
             <div className="rounded-lg border border-dashed border-border bg-muted/30 px-5 py-10 text-center">
              <Activity size={24} className="mx-auto text-brand-text-mute" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-brand-text">No activity yet</p>
              <p className="mt-1 text-xs text-brand-text-mute">Integration changes will appear here.</p>
            </div>
          ) : (
            <ol className="space-y-3">
              {history.map(entry => {
                const label = integrationLabels[entry.key === 'google_auth' ? 'google' : entry.key] || entry.key;
                const Icon = entry.enabled ? Power : PowerOff;
                return (
                   <li key={entry._id} className="flex items-start gap-3 rounded-lg border border-border bg-background p-4 sm:p-5">
                    <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${entry.enabled ? 'bg-brand-accent/10 text-brand-accent' : 'bg-red-500/10 text-red-600 dark:text-red-400'}`}>
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-brand-text">{label}</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${entry.enabled ? 'bg-brand-accent/10 text-brand-accent' : 'bg-red-500/10 text-red-600 dark:text-red-400'}`}>
                          {entry.enabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </div>
                      <p className="mt-1 break-words text-xs text-brand-text-mute">By {entry.changedByName} ({entry.changedByEmail})</p>
                      <time dateTime={entry.changedAt} className="mt-2 block text-xs text-brand-text-mute sm:hidden">{new Date(entry.changedAt).toLocaleString()}</time>
                    </div>
                    <time dateTime={entry.changedAt} className="hidden shrink-0 text-xs text-brand-text-mute sm:block">{new Date(entry.changedAt).toLocaleString()}</time>
                  </li>
                );
              })}
            </ol>
          )}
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
