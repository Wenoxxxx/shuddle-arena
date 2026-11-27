import { useEffect, useRef, useState } from 'react';
import { Activity, KeyRound, Power, PowerOff, RotateCcw, ShieldCheck } from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/Button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { SecretInput } from '../../components/ui/secret-input';
import Page from '../../components/shared/Page';
import Pager from '../../components/shared/Pager';
import PageHeader from '../../components/shared/PageHeader';
import SubTabs, { useTabParam } from '../../components/shared/SubTabs';
import { ACCOUNT_TABS, AccountSection } from '../../components/shared/AccountSettings';
import { Skeleton } from '../../components/ui/skeleton';
import SecondFactorDialog from '../../components/shared/SecondFactorDialog';
import AdminPinDialog from '../../components/shared/AdminPinDialog';
import { toast } from 'sonner';
import { useAuth } from '../../app/auth';
import RecaptchaCheckbox from '../../components/auth/RecaptchaCheckbox';
import { integrationApi } from '../../lib/api';
import { integrationDisplayKeys, integrationIcon, integrationLabel, integrationMeta } from '../../lib/integrations';
import { maskSecret } from '../../lib/mask-secret';

/** Editable credentials per integration; blank inputs keep the current value. */
const credentialFields = {
  google: [
    { name: 'clientId', label: 'Client ID', example: '1234567890-abc.apps.googleusercontent.com' },
    { name: 'clientSecret', label: 'Client secret', secret: true, example: 'GOCSPX-...' },
  ],
  recaptcha: [
    { name: 'siteKey', label: 'Site key', example: '40-character v2 checkbox key' },
    { name: 'secretKey', label: 'Secret key', secret: true, example: 'Matching secret key' },
  ],
  resend: [
    { name: 'apiKey', label: 'API key', secret: true, example: 'xkeysib-...' },
    { name: 'fromEmail', label: 'From email', type: 'email', example: 'noreply@yourdomain.com' },
  ],
  leaflet: [
    { name: 'latitude', label: 'Latitude', number: true, max: 90, example: '8.1575' },
    { name: 'longitude', label: 'Longitude', number: true, max: 180, example: '125.1278' },
  ],
};

const saveIntegration = (key, body) => ({
  google: integrationApi.setGoogle, recaptcha: integrationApi.setRecaptcha,
  resend: integrationApi.setResend, leaflet: integrationApi.setLeaflet,
})[key](body);

/** Provider-keyed integrations the global reset restores; library-only ones (Leaflet) keep their settings. */
const resettableKeys = ['google', 'recaptcha', 'resend', 'leaflet'];

const isCustomized = (key, integration) => credentialFields[key].some(field => integration[field.name]?.overridden);

/** Placeholder text showing what is in use now, masked for secrets. */
function currentValue(integration, field) {
  const entry = integration[field.name];
  if (!entry) return '';
  const value = entry.masked || (entry.value != null && entry.value !== '' ? (field.secret ? maskSecret(entry.value) : String(entry.value)) : '');
  if (value) return `Current: ${value}`;
  return entry.configured ? 'Current: saved' : '';
}

const HISTORY_PAGE_SIZE = 10;

function IntegrationsPanel() {
  const [integrations, setIntegrations] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyPage, setHistoryPage] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [approval, setApproval] = useState(null);
  const [retry, setRetry] = useState(0);
  const [editor, setEditor] = useState(null);
  const [draft, setDraft] = useState({});
  const [editorError, setEditorError] = useState('');
  const [editorNotice, setEditorNotice] = useState('');
  const [checkReset, setCheckReset] = useState(0);
  const [unlocked, setUnlocked] = useState(false);
  const [unlockSentTo, setUnlockSentTo] = useState('');
  const unlockRequested = useRef(false);

  // Email the OTP once on entry; after it is verified, each change asks only for the admin PIN.
  useEffect(() => {
    if (unlockRequested.current) return; // StrictMode re-runs effects; a second send would void the first code.
    unlockRequested.current = true;
    integrationApi.requestOtp().then(({ data }) => {
      if (data.unlocked) setUnlocked(true);
      else setUnlockSentTo(data.email);
    }).catch(() => { /* Edits fall back to the full code + PIN dialog, which shows the delivery error. */ });
  }, []);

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
    setHistoryPage(0); // The change just made is on the first page.
    return data;
  };

  const startConfirmation = (title, run, inEditor = false, forceOtp = false) => setApproval({ title, run, inEditor, forceOtp });

  const closeConfirmation = () => setApproval(null);

  const runApproval = async () => {
    const { run, inEditor } = approval;
    setBusy(true);
    setActionError('');
    try {
      await run();
      await refresh();
    } catch (failure) {
      (inEditor ? setEditorError : setActionError)(failure.message);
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
    if (editor === key) { closeEditor(); return; }
    setEditor(key);
    setDraft({});
    setEditorError('');
    setEditorNotice('');
  };

  const closeEditor = () => {
    setEditor(null);
    setDraft({});
    setEditorError('');
    setEditorNotice('');
  };

  // A reCAPTCHA token is single-use, so every save attempt needs a fresh solve.
  const resetCheck = () => {
    setDraft(value => ({ ...value, token: '' }));
    setCheckReset(value => value + 1);
  };

  const saveCredentials = event => {
    event.preventDefault();
    setEditorError('');
    setEditorNotice('');
    const fields = credentialFields[editor];
    const body = {};
    for (const field of fields) {
      const value = (draft[field.name] ?? '').trim();
      if (!value) continue;
      if (field.number) {
        const number = Number(value);
        if (!Number.isFinite(number) || Math.abs(number) > field.max) { setEditorError(`${field.label} must be a number from -${field.max} to ${field.max}.`); return; }
        body[field.name] = number;
      } else body[field.name] = value;
    }
    if (!Object.keys(body).length) { setEditorError('Enter at least one new value, or close the editor.'); return; }
    if (editor === 'recaptcha') {
      if (!draft.token) { setEditorError('Solve the reCAPTCHA check to test the new keys.'); return; }
      body.verificationToken = draft.token;
    }
    startConfirmation(`Save ${integrationLabel(editor)} credentials?`, async () => {
      try {
        await saveIntegration(editor, body);
        setDraft({});
        setEditorNotice('Credentials verified and saved.');
      } finally {
        if (editor === 'recaptcha') resetCheck();
      }
    }, true);
  };

  const customizedKeys = resettableKeys.filter(key => integrations?.[key] && isCustomized(key, integrations[key]));

  const resetToDefaults = () => {
    const turnedOff = customizedKeys.filter(key => !integrations[key].defaultsConfigured).map(integrationLabel);
    startConfirmation(`Reset ${customizedKeys.map(integrationLabel).join(', ')} to the server default credentials?${turnedOff.length ? ` ${turnedOff.join(', ')} will turn off because no server defaults are set.` : ''}`, async () => {
      await integrationApi.resetDefaults();
      closeEditor();
    }, false, true);
  };

  const credentialEditor = (key, integration) => {
    if (editor !== key) return null;
    const fields = credentialFields[key];
    const enteredSiteKey = (draft.siteKey ?? '').trim();
    const testSiteKey = enteredSiteKey || integration.siteKey?.value || '';
    const testingRecaptcha = key === 'recaptcha' && Boolean(enteredSiteKey || (draft.secretKey ?? '').trim());
    return <form onSubmit={saveCredentials} className="space-y-4 border-t border-border pt-4" noValidate>
      <p className="text-xs text-brand-text-mute">Leave a field blank to keep its current value. New values are checked with the provider before they are saved.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(field => {
          const id = `${key}-${field.name}`;
          const props = {
            id, autoComplete: field.secret ? 'new-password' : 'off', spellCheck: false,
            placeholder: currentValue(integration, field) || field.example,
          };
          return <div key={field.name} className="space-y-1.5">
            <Label htmlFor={id}>{field.label}</Label>
            {field.secret
              ? <SecretInput {...props} value={draft[field.name] ?? ''} onValueChange={value => setDraft(current => ({ ...current, [field.name]: value }))} />
              : <Input {...props} type={field.type ?? 'text'} inputMode={field.number ? 'decimal' : undefined} value={draft[field.name] ?? ''} onChange={event => setDraft(current => ({ ...current, [field.name]: event.target.value }))} />}
          </div>;
        })}
      </div>
      {testingRecaptcha && <div className="space-y-1.5">
        <p className="text-xs text-brand-text-mute">Solve the check to prove the keys are a working pair. This site&apos;s domain must be allowed in the reCAPTCHA console.</p>
        {/^[\w-]{40}$/.test(testSiteKey)
          ? <RecaptchaCheckbox key={testSiteKey} siteKey={testSiteKey} resetSignal={checkReset} onToken={token => setDraft(value => ({ ...value, token }))} />
          : <p className="text-xs text-destructive">Enter the full 40-character site key.</p>}
      </div>}
      {editorError && <p role="alert" className="text-sm text-destructive">{editorError}</p>}
      {editorNotice && <p role="status" className="text-sm text-brand-accent">{editorNotice}</p>}
      <Button type="submit" size="sm" disabled={busy}>Verify and save</Button>
    </form>;
  };

  const historyPages = Math.ceil(history.length / HISTORY_PAGE_SIZE);

  return (
    <>
      <Card >
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck size={19} className="text-brand-accent" /> Integrations
          </CardTitle>
          <CardDescription>Changes take effect immediately. Disabled features remain visible with a maintenance notice.</CardDescription>
          <CardAction>
            <Button type="button" variant="outline" size="sm" onClick={resetToDefaults} disabled={busy || !customizedKeys.length}
              title={customizedKeys.length ? 'Restore the server default keys for Google sign-in, reCAPTCHA and Brevo, and the default map location' : 'All integrations already use the server defaults'}>
              <RotateCcw size={14} aria-hidden="true" /> Reset to default
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-4">
           {actionError && <p role="alert" className="text-sm text-destructive">{actionError}</p>}
           {error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">Could not load integration settings: {error} <Button type="button" variant="outline" onClick={() => { setError(''); setRetry(value => value + 1); }}>Retry</Button></div>}
           {!integrations && !error && <div role="status" aria-label="Loading integration settings" className="space-y-4">{Array.from({ length: 3 }, (_, index) => <div key={index} className="flex items-center gap-3 rounded-lg border border-border bg-background p-4 sm:p-5"><Skeleton className="size-10 shrink-0 rounded-xl" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div><div className="flex gap-2"><Skeleton className="h-9 w-24" /><Skeleton className="h-9 w-24" /></div></div>)}</div>}
           {integrationDisplayKeys(integrations).map(key => {
             const integration = integrations?.[key];
             const label = integrationLabel(key);
             const Icon = integrationIcon(key);
             const customisable = ['google', 'resend', 'recaptcha', 'leaflet'].includes(key);
             return <div key={key}>
              {integrationMeta[key]?.group && key === integrationDisplayKeys(integrations).find(candidate => integrationMeta[candidate]?.group === integrationMeta[key]?.group) && <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-[0.15em] text-brand-text-mute first:mt-0">{integrationMeta[key].group}</h3>}
              <Card size="sm" className={editor === key ? 'ring-brand-accent/40' : undefined}>
                <CardHeader>
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-accent/10 text-brand-accent"><Icon size={19} aria-hidden="true" /></span>
                    <div className="min-w-0 space-y-1.5">
                      <CardTitle className="font-display text-base">{label}</CardTitle>
                      <div className="flex flex-wrap gap-1.5">{integration ? <>
                        <Badge variant={integration.enabled ? 'default' : 'destructive'} className={integration.enabled ? 'bg-brand-accent/10 text-brand-accent' : ''}>{integration.enabled ? 'Enabled' : 'Disabled'}</Badge>
                        {!integration.configured && <Badge variant="outline">Not configured</Badge>}
                        {customisable && isCustomized(key, integration) && <Badge variant="secondary"><KeyRound aria-hidden="true" /> Custom credentials</Badge>}
                        {key === 'google' && integration.googleOnlyAccounts > 0 && <Badge variant="outline">{integration.googleOnlyAccounts} Google-only accounts</Badge>}
                      </> : <Badge variant="outline">Status unavailable</Badge>}</div>
                    </div>
                  </div>
                  <CardAction className="col-start-1 row-start-auto flex flex-wrap gap-2 justify-self-start sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:justify-self-end">
                    {integration && customisable && <Button type="button" variant="outline" size="sm" onClick={() => openEditor(key)} disabled={busy} aria-expanded={editor === key} className="min-w-28 hover:border-brand-accent/60 hover:text-brand-accent">
                      <KeyRound aria-hidden="true" /> {editor === key ? 'Close' : 'Customize'}
                    </Button>}
                    <Button type="button" size="sm" variant={integration?.enabled ? 'outline' : 'default'} onClick={() => confirmToggle(key)} disabled={busy || !integration || (!integration.enabled && !integration.configured)}
                      className={integration?.enabled ? 'min-w-28 text-destructive hover:border-destructive/60 hover:bg-destructive/10 hover:text-destructive' : 'min-w-28'}>
                      <Power aria-hidden="true" /> {integration?.enabled ? 'Disable' : 'Enable'}
                    </Button>
                  </CardAction>
                </CardHeader>
                {((integration && customisable && editor === key) || (key === 'google' && integration?.enabled && integration.googleOnlyAccounts > 0)) && <CardContent>
                  {integration && customisable && credentialEditor(key, integration)}
                  {key === 'google' && integration?.enabled && integration.googleOnlyAccounts > 0 &&
                  <p className="mt-3 text-sm text-amber-700">Disabling is blocked until every Google-only user sets a password. {integrations.resend.enabled ? 'They can request a password link.' : 'Enable Brevo first so they can request a password link.'}</p>}
                </CardContent>}
              </Card>
            </div>; })}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Activity size={19} className="text-brand-accent" /> Integration activity</CardTitle>
          <CardDescription>Recent changes, newest first. Times shown in your local timezone.</CardDescription>
          {historyPages > 1 && <CardAction><Pager page={historyPage} pageCount={historyPages} label={`Page ${historyPage + 1} of ${historyPages}`} name="integration activity page" onPrev={() => setHistoryPage(historyPage - 1)} onNext={() => setHistoryPage(historyPage + 1)} /></CardAction>}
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
              {history.slice(historyPage * HISTORY_PAGE_SIZE, (historyPage + 1) * HISTORY_PAGE_SIZE).map(entry => {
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
                        <Badge variant={entry.enabled ? 'default' : 'destructive'} className={entry.enabled ? 'bg-brand-accent/10 text-brand-accent' : ''}>
                          {credentialsChanged ? 'Credentials updated' : entry.enabled ? 'Enabled' : 'Disabled'}
                        </Badge>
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
      {unlockSentTo && !unlocked && <SecondFactorDialog title="Verify to manage integrations." codeOnly sentTo={unlockSentTo} onClose={() => setUnlockSentTo('')} onVerified={() => setUnlocked(true)} />}
      {approval && <SecondFactorDialog title={approval.title} pinOnly={unlocked && !approval.forceOtp} forceOtp={approval.forceOtp} onClose={closeConfirmation} onVerified={() => { setUnlocked(true); return runApproval(); }} />}
    </>
  );
}

/** This superadmin's own PIN: when it was set, and a reset (emailed code plus account password). */
function AdminPinCard() {
  const { currentUser } = useAuth();
  const [setAt, setSetAt] = useState(undefined);
  const [resetting, setResetting] = useState(false);
  const load = () => integrationApi.pinStatus().then(({ data }) => setSetAt(data.setAt)).catch(() => setSetAt(null));
  useEffect(() => { void load(); }, []);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><KeyRound size={17} aria-hidden="true" className="text-brand-accent" /> Admin PIN</CardTitle>
        <CardDescription>
          Your personal 6-digit PIN confirms integration changes, account deletions and access grants. Other superadmins cannot see or reset it.
          {setAt && ` Set on ${new Date(setAt).toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium' })}.`}
        </CardDescription>
        <CardAction><Button variant="outline" size="sm" onClick={() => setResetting(true)}>Reset PIN</Button></CardAction>
      </CardHeader>
      {resetting && <AdminPinDialog reset email={currentUser?.email} onClose={() => setResetting(false)}
        onDone={async () => { setResetting(false); toast.success('Admin PIN reset'); await load(); }} />}
    </Card>
  );
}

const superadminTabs = [{ value: 'integrations', label: 'Integrations' }, ...ACCOUNT_TABS];

/** Superadmin settings: platform integrations plus the account sections every role has. */
export default function SettingsPage() {
  const [tab, setTab] = useTabParam('tab', 'integrations');
  const current = superadminTabs.some(item => item.value === tab) ? tab : 'integrations';
  return (
    <Page className="mx-auto max-w-4xl">
      <PageHeader title="Settings" description="Platform integrations, your password, appearance and about." />
      <SubTabs tabs={superadminTabs} value={current} onChange={setTab} label="Settings sections" />
      {current === 'integrations' ? <IntegrationsPanel /> : <>
        {current === 'security' && <AdminPinCard />}
        <AccountSection tab={current} />
      </>}
    </Page>
  );
}
