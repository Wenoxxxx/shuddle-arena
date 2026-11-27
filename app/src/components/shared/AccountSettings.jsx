/* eslint-disable react-refresh/only-export-components */
import { useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, Check, Clock, KeyRound, Loader2, LogOut, Mail, Moon, Sun, Trophy, Wallet } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card, CardContent } from '../ui/card';
import Logo from '../ui/Logo';
import PasswordField from '../auth/PasswordField';
import PasswordChecklist from '../auth/PasswordChecklist';
import OtpInput from '../auth/OtpInput';
import { useAuth } from '../../app/auth';
import { apiRequest } from '../../lib/api';
import { isStrongPassword } from '../../lib/password-rules';
import { useSidebarTheme } from '../../hooks/use-sidebar-theme';
import '../auth/auth.css';

/** Settings tabs every signed-in role shares; role pages add their own tabs around these. */
export const ACCOUNT_TABS = [
  { value: 'security', label: 'Security' },
  { value: 'appearance', label: 'Appearance' },
  { value: 'about', label: 'About' },
];

/** Render the shared settings section for `tab`, or null for a tab the caller owns. */
export function AccountSection({ tab }) {
  if (tab === 'security') return <PasswordCard />;
  if (tab === 'appearance') return <AppearanceCard />;
  if (tab === 'about') return <AboutCard />;
  return null;
}

/** One settings card: what the section is for on the left, its controls on the right (stacked on small screens). */
function SettingsPanel({ icon: Icon, title, description, aside, children }) {
  return <Card>
    <CardContent className="grid gap-6 py-2 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] lg:gap-10">
      <div className="space-y-3">
        <span className="grid size-10 place-items-center rounded-lg bg-brand-accent/10 text-brand-accent"><Icon size={19} aria-hidden="true" /></span>
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold text-foreground">{title}</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
        </div>
        {aside}
      </div>
      <div className="min-w-0">{children}</div>
    </CardContent>
  </Card>;
}

const EMPTY_PASSWORD_FORM = { currentPassword: '', password: '', confirmPassword: '' };

/**
 * Change password, or for a Google sign-up with no password yet, set one: new + confirm,
 * then a 6-digit code emailed to the account proves it is really them.
 */
function PasswordCard() {
  const auth = useAuth();
  // Sessions from before hasPassword existed report nothing; assume a password, the stricter form.
  const hasPassword = auth?.currentUser?.hasPassword !== false;
  const [form, setForm] = useState(EMPTY_PASSWORD_FORM);
  const [step, setStep] = useState('form');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = field => event => setForm(current => ({ ...current, [field]: event.target.value }));
  const mismatch = Boolean(form.confirmPassword && form.password !== form.confirmPassword);
  const ready = isStrongPassword(form.password) && form.password === form.confirmPassword && !busy;

  async function save(body) {
    await apiRequest('/auth/change-password', { method: 'POST', body: { password: form.password, ...body } });
    setForm(EMPTY_PASSWORD_FORM);
    setCode('');
    setStep('form');
    toast.success(hasPassword ? 'Password changed. Other devices were signed out.' : 'Password set. You can now sign in with your email and password.');
    if (!hasPassword) await auth?.refresh?.();
  }

  async function run(action) {
    setBusy(true);
    setError('');
    try { await action(); } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }

  // Passwordless accounts get a code first; while email delivery is off the server says no code is needed.
  const requestCode = () => run(async () => {
    const { data } = await apiRequest('/auth/change-password/request-code', { method: 'POST', body: {} });
    if (data?.required === false) await save({});
    else { setCode(''); setStep('code'); }
  });

  const submit = event => {
    event.preventDefault();
    if (!ready) return;
    if (hasPassword) run(() => save(form.currentPassword ? { currentPassword: form.currentPassword } : {}));
    else requestCode();
  };

  if (step === 'code') {
    return <SettingsPanel icon={Mail} title="Check your email" description={`We sent a 6-digit code to ${auth?.currentUser?.email ?? 'your email'}. It expires in 15 minutes.`}>
      <form onSubmit={event => { event.preventDefault(); if (code.length === 6) run(() => save({ code })); }} className="auth-form auth-fields max-w-md" noValidate>
        {error && <p role="alert" className="auth-error">{error}</p>}
        <OtpInput id="settings-password-code" value={code} onChange={setCode} />
        <Button type="submit" disabled={code.length !== 6 || busy} className="auth-primary">
          {busy ? <><Loader2 className="animate-spin" aria-hidden="true" />Setting password…</> : 'Set password'}
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <Button type="button" variant="ghost" size="sm" onClick={() => { setStep('form'); setError(''); }}><ArrowLeft size={15} aria-hidden="true" /> Back</Button>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={requestCode} className="text-brand-accent">Send a new code</Button>
        </div>
      </form>
    </SettingsPanel>;
  }

  return <SettingsPanel icon={KeyRound} title={hasPassword ? 'Change password' : 'Set a password'}
    description={hasPassword ? "Use a password you don't use on any other site." : 'You signed up with Google. Add a password so you can also sign in with your email.'}>
    {/* Same fields, classes and messages as the auth reset-password form; .auth-fields brings its spacing and sizing here. */}
    <form onSubmit={submit} className="auth-form auth-fields max-w-md" noValidate>
      {error && <p role="alert" className="auth-error">{error}</p>}
      {hasPassword && <PasswordField id="settings-current-password" label="Current password" autoComplete="current-password"
        value={form.currentPassword} onChange={set('currentPassword')} />}
      <PasswordField id="settings-new-password" label="New password" value={form.password} onChange={set('password')} describedBy="settings-password-rules">
        <PasswordChecklist id="settings-password-rules" value={form.password} />
      </PasswordField>
      <PasswordField id="settings-confirm-password" label="Confirm password" value={form.confirmPassword} onChange={set('confirmPassword')}
        invalid={mismatch} describedBy="settings-confirm-error">
        <p id="settings-confirm-error" role="alert" className="auth-error">{mismatch ? "Passwords don't match." : ''}</p>
      </PasswordField>
      <p className="flex items-start gap-2.5 rounded-md border border-border bg-muted/40 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
        {hasPassword ? <LogOut size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-brand-accent" /> : <Mail size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-brand-accent" />}
        {hasPassword
          ? 'Changing your password signs out every other device using this account.'
          : 'Next, we email you a 6-digit code to confirm it is you. Setting a password signs out every other device using this account.'}
      </p>
      <Button type="submit" disabled={!ready} className="auth-primary">
        {busy ? <><Loader2 className="animate-spin" aria-hidden="true" />{hasPassword ? 'Saving…' : 'Sending code…'}</> : hasPassword ? 'Change password' : 'Continue'}
      </Button>
    </form>
  </SettingsPanel>;
}

// Fixed colors from each theme (layouts/arena-dashboard.css) so both previews look right whichever theme is active.
const THEME_PREVIEWS = [
  { value: 'light', label: 'Light', hint: 'Bright surfaces for daytime and the arena floor.', icon: Sun,
    colors: { page: '#f7f8f4', side: '#eef3ed', card: '#ffffff', line: '#dfe7dc', ink: '#0c6017', soft: '#cfe3d1' } },
  { value: 'dark', label: 'Dark', hint: 'Soft black and low glare for night matches.', icon: Moon,
    colors: { page: '#141515', side: '#1e1f1f', card: '#1c1d1d', line: '#333434', ink: '#8fc79a', soft: '#34503b' } },
];

/** A small drawing of the dashboard in one theme: sidebar, stat row and a bar chart. */
function ThemePreview({ colors }) {
  return <svg viewBox="0 0 160 96" aria-hidden="true" className="block w-full rounded-md">
    <rect width="160" height="96" fill={colors.page} />
    <rect width="34" height="96" fill={colors.side} />
    <rect x="7" y="8" width="20" height="5" rx="2" fill={colors.ink} />
    {[22, 31, 40, 49].map((y, index) => <rect key={y} x="7" y={y} width={index === 0 ? 20 : 16} height="4" rx="2" fill={index === 0 ? colors.ink : colors.line} />)}
    {[42, 82, 122].map(x => <g key={x}>
      <rect x={x} y="8" width="32" height="20" rx="3" fill={colors.card} stroke={colors.line} />
      <rect x={x + 5} y="13" width="12" height="3" rx="1.5" fill={colors.line} />
      <rect x={x + 5} y="19" width="18" height="5" rx="2" fill={colors.ink} />
    </g>)}
    <rect x="42" y="34" width="112" height="54" rx="3" fill={colors.card} stroke={colors.line} />
    {[18, 30, 22, 38, 28, 42, 34].map((height, index) => <rect key={index} x={52 + index * 14} y={82 - height} width="8" height={height} rx="2" fill={index === 5 ? colors.ink : colors.soft} />)}
  </svg>;
}

function AppearanceCard() {
  const { theme, toggleTheme } = useSidebarTheme();
  const choose = value => { if (value !== theme) toggleTheme(); };
  return <SettingsPanel icon={theme === 'dark' ? Moon : Sun} title="Appearance"
    description="Pick how Shuddle Arena looks. It's saved on this device, and the button in the header switches it too.">
    <div role="radiogroup" aria-label="Theme" className="grid gap-4 sm:grid-cols-2">
      {THEME_PREVIEWS.map(option => {
        const selected = theme === option.value;
        return <button key={option.value} type="button" role="radio" aria-checked={selected} onClick={() => choose(option.value)}
          className={`rounded-lg border p-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${selected ? 'border-brand-accent ring-2 ring-brand-accent/25' : 'border-border hover:border-brand-accent/50'}`}>
          <ThemePreview colors={option.colors} />
          <span className="flex items-start justify-between gap-3 px-1 pb-1 pt-3">
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><option.icon size={14} aria-hidden="true" className="text-brand-accent" />{option.label}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{option.hint}</span>
            </span>
            <span aria-hidden="true" className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border ${selected ? 'border-brand-accent bg-brand-accent text-white' : 'border-border'}`}>
              {selected && <Check size={12} />}
            </span>
          </span>
        </button>;
      })}
    </div>
  </SettingsPanel>;
}

const ABOUT_FACTS = [
  { icon: Trophy, term: 'Sports', detail: 'Badminton and pickleball' },
  { icon: Clock, term: 'Time zone', detail: 'Asia/Manila. Every booking and match time uses it.' },
  { icon: Wallet, term: 'Currency', detail: 'Philippine peso (PHP)' },
];

function AboutCard() {
  return <SettingsPanel icon={Trophy} title="About Shuddle Arena"
    description="A court booking and tournament platform. Players book courts and enter tournaments, staff and court owners run the arena, organizers manage draws, schedules and live scoring, and administrators keep the platform safe."
    aside={<div className="border-t border-border pt-3"><Logo /></div>}>
    <dl className="divide-y divide-border rounded-lg border border-border">
      {ABOUT_FACTS.map(fact => <div key={fact.term} className="flex items-start gap-3 px-4 py-3">
        <fact.icon size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-brand-accent" />
        <div className="grid min-w-0 gap-0.5 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4">
          <dt className="text-sm font-medium text-foreground">{fact.term}</dt>
          <dd className="text-sm text-muted-foreground">{fact.detail}</dd>
        </div>
      </div>)}
    </dl>
  </SettingsPanel>;
}
