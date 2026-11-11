import { useEffect, useState } from 'react';
import { Activity, KeyRound, Power, PowerOff, ShieldCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { SecretInput } from '../../components/ui/secret-input';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import { Skeleton } from '../../components/ui/skeleton';
import SecondFactorDialog from '../../components/shared/SecondFactorDialog';
import { integrationApi } from '../../lib/api';
import { integrationDisplayKeys, integrationIcon, integrationLabel, integrationMeta } from '../../lib/integrations';
import { maskSecret } from '../../lib/mask-secret';

export default function SettingsPage() {
  const [integrations, setIntegrations] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [approval, setApproval] = useState(null);
  const [retry, setRetry] = useState(0);
  const [editor, setEditor] = useState(null);
  const [draft, setDraft] = useState({});
  const [editorError, setEditorError] = useState('');
  const [editorNotice, setEditorNotice] = useState('');
  const [resetRecaptcha, setResetRecaptcha] = useState(false);

  useEffect(() => {
    let active = true;
    integrationApi.list().then(({ data }) => { if (active) { setIntegrations(data); setError(''); } })
      .catch(failure => { if (active) setError(failure.message); });
    integrationApi.history().then(({ data }) => { if (active) setHistory(data); })
      .catch(() => { /* History is optional; do not hide integration controls. */ })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [retry]);

  const refresh = async () => {
    const [{ data }, { data: changes }] = await Promise.all([integrationApi.list(), integrationApi.history()]);
    setIntegrations(data);
    setHistory(changes);
    return data;
  };

  const startConfirmation = (title, run) => setApproval({ title, run });

  const closeConfirmation = () => setApproval(null);

  const runApproval = async () => {
    const run = approval.run;
    setBusy(true);
    setError('');
    try {
      await run();
      await refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const confirmToggle = key => {
    const enabled = !integrations[key].enabled;
    startConfirmation(`${enabled ? 'Enable' : 'Disable'} ${integrationLabel(key)}?`, async () => {
      if (key === 'google') await integrationApi.setGoogle(enabled);
      else await integrationApi.setEnabled(key, enabled);
    });
  };

  const openEditor = key => {
    if (editor === key) { setEditor(null); return; }
    const integration = integrations[key];
    setEditor(key);
    setEditorError('');
    setEditorNotice('');
    if (key === 'google') setDraft({ clientId: integration.clientId.overridden ? integration.clientId.value : '', clientSecret: '' });
    else if (key === 'recaptcha') setDraft({ siteKey: integration.siteKey.overridden ? integration.siteKey.value : '', secretKey: '' });
    else if (key === 'leaflet') setDraft({ latitude: integration.latitude.overridden && integration.latitude.value != null ? String(integration.latitude.value) : '', longitude: integration.longitude.overridden && integration.longitude.value != null ? String(integration.longitude.value) : '' });
    else setDraft({ fromEmail: integration.fromEmail.overridden ? integration.fromEmail.value : '', apiKey: '' });
  };

  const closeEditor = () => {
    setEditor(null);
    setDraft({});
    setEditorError('');
    setEditorNotice('');
  };

  const saveCredentials = event => {
    event.preventDefault();
    setEditorError('');
    setEditorNotice('');
    let body;
    if (editor === 'google') {
      body = { clientId: draft.clientId.trim() };
      if (draft.clientSecret.trim()) body.clientSecret = draft.clientSecret.trim();
      startConfirmation('Save Google OAuth credentials?', async () => {
        await integrationApi.setGoogle(body);
        setDraft(value => ({ ...value, clientSecret: '' }));
        setEditorNotice('Credentials saved.');
      });
    } else if (editor === 'recaptcha') {
      body = { siteKey: draft.siteKey.trim() };
      if (draft.secretKey.trim()) body.secretKey = draft.secretKey.trim();
      startConfirmation('Save reCAPTCHA credentials?', async () => {
        await integrationApi.setRecaptcha(body);
        setDraft(value => ({ ...value, secretKey: '' }));
        setEditorNotice('Credentials saved.');
      });
    } else if (editor === 'leaflet') {
      const latitude = draft.latitude.trim() === '' ? null : Number(draft.latitude);
      const longitude = draft.longitude.trim() === '' ? null : Number(draft.longitude);
      if ((latitude !== null && (!Number.isFinite(latitude) || Math.abs(latitude) > 90)) || (longitude !== null && (!Number.isFinite(longitude) || Math.abs(longitude) > 180))) { setEditorError('Enter a valid latitude (-90 to 90) and longitude (-180 to 180), or leave blank for defaults.'); return; }
      body = { latitude, longitude };
      startConfirmation('Save map location?', async () => {
        await integrationApi.setLeaflet(body);
        setEditorNotice('Map location saved.');
      });
    } else {
      body = { fromEmail: draft.fromEmail.trim() };
      if (draft.apiKey.trim()) body.apiKey = draft.apiKey.trim();
      startConfirmation('Save Brevo credentials?', async () => {
        await integrationApi.setResend(body);
        setDraft(value => ({ ...value, apiKey: '' }));
        setEditorNotice('Credentials saved.');
      });
    }
  };

  const clearOverride = field => {
    setEditorError('');
    setEditorNotice('');
    startConfirmation('Restore the server default for this credential?', async () => {
      if (editor === 'google') await integrationApi.setGoogle({ [field]: null });
      else if (editor === 'recaptcha') await integrationApi.setRecaptcha({ [field]: null });
      else await integrationApi.setResend({ [field]: null });
      setDraft(value => ({ ...value, [field]: '' }));
      setEditorNotice('Server default restored.');
    });
  };

  const restoreRecaptchaDefaults = () => {
    setEditorError('');
    setEditorNotice('');
    setResetRecaptcha(false);
    startConfirmation('Restore the server reCAPTCHA keys?', async () => {
      await integrationApi.setRecaptcha({ siteKey: null, secretKey: null });
      setDraft(value => ({ ...value, siteKey: '', secretKey: '' }));
      setEditorNotice('Server default site key and secret restored.');
    });
  };

  const credentialSummary = (key, integration) => {
    if (key === 'google') {
      return <p className="mt-1 break-all text-xs text-brand-text-mute">
        Client ID: {integration.clientId.overridden ? <span className="font-semibold text-brand-text">{maskSecret(integration.clientId.value)}</span> : 'server default'}
      </p>;
    }
    if (key === 'recaptcha') {
      return <div className="mt-1 space-y-0.5 text-xs text-brand-text-mute">
        <p className="break-all">Site key: {integration.siteKey.value ? <span className={`font-semibold ${integration.siteKey.overridden ? 'text-brand-text' : ''}`}>{maskSecret(integration.siteKey.value)}</span> : 'not configured'}</p>
        <p>Secret: {integration.secretKey.overridden ? <span className="font-semibold text-brand-text">custom override</span> : integration.secretKey.defaultConfigured ? 'server default' : 'not configured'}</p>
      </div>;
    }
    if (key === 'leaflet') {
      return <div className="mt-1 space-y-0.5 text-xs text-brand-text-mute">
        <p>Latitude: {integration.latitude?.value ?? 'not set'}{integration.latitude?.overridden ? ' (custom)' : ''}</p>
        <p>Longitude: {integration.longitude?.value ?? 'not set'}{integration.longitude?.overridden ? ' (custom)' : ''}</p>
      </div>;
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
          <SecretInput id="google-client-id" autoComplete="off" spellCheck={false} value={draft.clientId}
            placeholder={integration.clientId.overridden ? 'Custom client ID saved — leave blank to keep it' : 'Paste a Google OAuth client ID'}
            onValueChange={clientId => setDraft(value => ({ ...value, clientId }))} />
          <p className="text-xs text-brand-text-mute">Server default: <span className="break-all">{maskSecret(integration.clientId.default) || 'not configured'}</span></p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="google-client-secret">Google client secret <span className="font-normal text-brand-text-mute">(optional)</span></Label>
          <SecretInput id="google-client-secret" autoComplete="new-password" value={draft.clientSecret}
            placeholder={integration.clientSecret.overridden ? 'Custom secret saved — leave blank to keep it' : 'Paste the matching client secret'}
            onValueChange={clientSecret => setDraft(value => ({ ...value, clientSecret }))} />
          <p className="text-xs text-brand-text-mute">Only needed when the custom client ID belongs to a different OAuth client.</p>
          {integration.clientSecret.overridden && <Button type="button" variant="link" size="xs" className="px-0" disabled={busy} onClick={() => clearOverride('clientSecret')}>Use server default secret</Button>}
        </div>
        {integration.clientId.overridden && <Button type="button" variant="link" size="xs" className="px-0" disabled={busy} onClick={() => clearOverride('clientId')}>Use server default client ID</Button>}
      </> : key === 'recaptcha' ? <>
        <div className="space-y-1.5">
          <Label htmlFor="recaptcha-site-key">reCAPTCHA site key</Label>
          <SecretInput id="recaptcha-site-key" autoComplete="off" spellCheck={false} value={draft.siteKey}
            placeholder={integration.siteKey.overridden ? 'Custom site key saved — leave blank to keep it' : 'Paste the v2 Invisible site key'}
            onValueChange={siteKey => setDraft(value => ({ ...value, siteKey }))} />
          <p className="text-xs text-brand-text-mute">Server default: <span className="break-all">{maskSecret(integration.siteKey.default) || 'not configured'}</span></p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="recaptcha-secret-key">reCAPTCHA secret key</Label>
          <SecretInput id="recaptcha-secret-key" autoComplete="new-password" value={draft.secretKey}
            placeholder={integration.secretKey.overridden ? 'Custom secret saved — leave blank to keep it' : 'Paste the matching v2 secret key'}
            onValueChange={secretKey => setDraft(value => ({ ...value, secretKey }))} />
          <p className="text-xs text-brand-text-mute">Add <code>localhost</code> and <code>127.0.0.1</code> as domains in the Google reCAPTCHA console for local testing.</p>
          <p className="text-xs text-brand-text-mute">Server default secret: {integration.secretKey.defaultConfigured ? 'configured' : 'not configured'}</p>
        </div>
        {(integration.siteKey.overridden || integration.secretKey.overridden) && <Button type="button" variant="link" size="xs" className="px-0" disabled={busy} onClick={() => setResetRecaptcha(true)}>Use server default site key and secret</Button>}
      </> : key === 'leaflet' ? <>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="leaflet-latitude">Latitude</Label>
            <Input id="leaflet-latitude" inputMode="decimal" autoComplete="off" value={draft.latitude}
              placeholder="e.g. 8.1575"
              onChange={event => setDraft(value => ({ ...value, latitude: event.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="leaflet-longitude">Longitude</Label>
            <Input id="leaflet-longitude" inputMode="decimal" autoComplete="off" value={draft.longitude}
              placeholder="e.g. 125.1278"
              onChange={event => setDraft(value => ({ ...value, longitude: event.target.value }))} />
          </div>
        </div>
        {(integration.latitude?.overridden || integration.longitude?.overridden) && <div className="flex flex-wrap gap-2">
          {integration.latitude?.overridden && <Button type="button" variant="link" size="xs" className="px-0" disabled={busy} onClick={() => clearOverride('latitude')}>Use default latitude</Button>}
          {integration.longitude?.overridden && <Button type="button" variant="link" size="xs" className="px-0" disabled={busy} onClick={() => clearOverride('longitude')}>Use default longitude</Button>}
        </div>}
      </> : <>
        <div className="space-y-1.5">
          <Label htmlFor="resend-api-key">Brevo API key</Label>
          <SecretInput id="resend-api-key" autoComplete="new-password" value={draft.apiKey}
            placeholder={integration.apiKey.overridden ? `Saved ${integration.apiKey.masked} — leave blank to keep it` : integration.apiKey.masked ? `Server default ${integration.apiKey.masked}` : 're_...'}
            onValueChange={apiKey => setDraft(value => ({ ...value, apiKey }))} />
          {integration.apiKey.overridden && <Button type="button" variant="link" size="xs" className="px-0" disabled={busy} onClick={() => clearOverride('apiKey')}>Use server default API key</Button>}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="resend-from-email">Brevo from email</Label>
          <Input id="resend-from-email" type="email" autoComplete="off" value={draft.fromEmail}
            placeholder={integration.fromEmail.default || integration.fromEmail.value || 'noreply@example.com'}
            onChange={event => setDraft(value => ({ ...value, fromEmail: event.target.value }))} />
          {integration.fromEmail.overridden && <Button type="button" variant="link" size="xs" className="px-0" disabled={busy} onClick={() => clearOverride('fromEmail')}>Use server default email</Button>}
        </div>
      </>}
      {editorError && <p role="alert" className="text-sm text-destructive">{editorError}</p>}
      {editorNotice && <p role="status" className="text-sm text-brand-accent">{editorNotice}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          Save credentials
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={closeEditor} disabled={busy}>Close</Button>
      </div>
    </form>;
  };

  return (
    <Page className="mx-auto max-w-4xl">
      <PageHeader title="Settings" description="Manage active platform integrations." />
      <Card >
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck size={19} className="text-brand-accent" /> Integrations
          </CardTitle>
          <CardDescription>Changes take effect immediately. Disabled features remain visible with a maintenance notice.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
           {error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">Could not load integration settings: {error} <Button type="button" variant="outline" onClick={() => { setError(''); setRetry(value => value + 1); }}>Retry</Button></div>}
           {!integrations && !error && <div role="status" aria-label="Loading integration settings" className="space-y-4">{Array.from({ length: 3 }, (_, index) => <div key={index} className="flex items-center gap-3 rounded-lg border border-border bg-background p-4 sm:p-5"><Skeleton className="size-10 shrink-0 rounded-xl" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><div className="flex gap-2"><Skeleton className="h-9 w-24" /><Skeleton className="h-9 w-24" /></div></div>)}</div>}
           {integrationDisplayKeys(integrations).map(key => {
             const integration = integrations?.[key];
             const label = integrationLabel(key);
             const Icon = integrationIcon(key);
             const customisable = ['google', 'resend', 'recaptcha', 'leaflet'].includes(key);
             return <div key={key}>
              {integrationMeta[key]?.group && key === integrationDisplayKeys(integrations).find(candidate => integrationMeta[candidate]?.group === integrationMeta[key]?.group) && <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-[0.15em] text-brand-text-mute first:mt-0">{integrationMeta[key].group}</h3>}
              <div className="rounded-lg border border-border bg-background p-4 sm:p-5">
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
                {integration && customisable && <Button type="button" variant="outline" onClick={() => openEditor(key)} disabled={busy} aria-expanded={editor === key} className="min-w-32 hover:border-brand-accent/60 hover:text-brand-accent">
                  <KeyRound size={16} aria-hidden="true" /> {editor === key ? 'Close' : 'Customize'}
                </Button>}
                <Button type="button" variant={integration?.enabled ? 'destructive' : 'default'} onClick={() => confirmToggle(key)} disabled={busy || !integration || (!integration.enabled && !integration.configured)} className="min-w-32">
                  {integration?.enabled ? 'Disable' : 'Enable'}
                </Button>
              </div>
            </div>
            {integration && customisable && credentialEditor(key, integration)}
             {key === 'google' && integration?.enabled && integration.googleOnlyAccounts > 0 &&
             <p className="mt-3 text-sm text-amber-700">Disabling is blocked until every Google-only user sets a password. {integrations.resend.enabled ? 'They can request a password link.' : 'Enable Brevo first so they can request a password link.'}</p>}
          </div></div>; })}
        </CardContent>
      </Card>
      <Card className="mt-6 border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Activity size={19} className="text-brand-accent" /> Integration activity</CardTitle>
          <CardDescription>Recent changes, newest first. Times shown in your local timezone.</CardDescription>
        </CardHeader>
        <CardContent>
          {historyLoading ? (
            <div role="status" aria-label="Loading integration activity" className="space-y-3">{Array.from({ length: 3 }, (_, index) => <div key={index} className="flex items-center gap-3 rounded-lg border border-border bg-background p-4 sm:p-5"><Skeleton className="size-10 shrink-0 rounded-xl" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><Skeleton className="h-3 w-24 shrink-0" /></div>)}</div>
          ) : history.length === 0 ? (
             <div className="rounded-lg border border-dashed border-border bg-muted/30 px-5 py-10 text-center">
              <Activity size={24} className="mx-auto text-brand-text-mute" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-brand-text">No activity yet</p>
              <p className="mt-1 text-xs text-brand-text-mute">Integration changes will appear here.</p>
            </div>
          ) : (
            <ol className="space-y-3">
              {history.map(entry => {
                const label = integrationLabel(entry.key === 'google_auth' ? 'google' : entry.key);
                const credentialsChanged = entry.action === 'credentials_updated';
                const Icon = credentialsChanged ? KeyRound : entry.enabled ? Power : PowerOff;
                return (
                   <li key={entry._id} className="flex items-start gap-3 rounded-lg border border-border bg-background p-4 sm:p-5">
                    <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${entry.enabled ? 'bg-brand-accent/10 text-brand-accent' : 'bg-red-500/10 text-destructive dark:text-red-400'}`}>
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-brand-text">{label}</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${entry.enabled ? 'bg-brand-accent/10 text-brand-accent' : 'bg-red-500/10 text-destructive dark:text-red-400'}`}>
                          {credentialsChanged ? 'Credentials updated' : entry.enabled ? 'Enabled' : 'Disabled'}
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
      {approval && <SecondFactorDialog title={approval.title} onClose={closeConfirmation} onVerified={runApproval} />}
      {resetRecaptcha && <div className="popup-scrim" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setResetRecaptcha(false); }}>
         <div role="alertdialog" aria-modal="true" aria-labelledby="recaptcha-defaults-title" aria-describedby="recaptcha-defaults-description" onKeyDown={event => { if (event.key === 'Escape' && !busy) setResetRecaptcha(false); }} className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-6 text-center shadow-2xl">
          <h2 id="recaptcha-defaults-title" className="font-display text-xl font-bold text-foreground">Use server default keys?</h2>
          <p id="recaptcha-defaults-description" className="mt-2 text-sm text-brand-text-mute">This removes the custom reCAPTCHA site key and secret key. The keys currently configured on the server will be used instead.</p>
           <div className="mt-6 flex justify-center gap-2">
             <Button type="button" variant="outline" autoFocus onClick={() => setResetRecaptcha(false)} disabled={busy} className="rounded-full">Cancel</Button>
             <Button type="button" onClick={restoreRecaptchaDefaults} disabled={busy} className="rounded-full">Use defaults</Button>
           </div>
        </div>
      </div>}
    </Page>
  );
}
