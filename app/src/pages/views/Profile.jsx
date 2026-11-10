import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Camera, Mail, Phone, ShieldCheck, Swords, UserCircle } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { driveApi } from '../../lib/api';

// Spec §4.5: player profile + match history, derived from completed matches.
const matchHistory = [
  { event: 'Metro Open 2026 · Quarterfinal 1', opponent: 'Dana Cruz', score: '21–14, 21–17', outcome: 'Won' },
  { event: 'Metro Open 2026 · Semifinal 1', opponent: 'Jamie Santos', score: 'Today · 10:00', outcome: 'Scheduled' },
  { event: 'Summer Team Clash · Final', opponent: 'Harbor Smashers', score: '21–18, 19–21, 21–15', outcome: 'Won' },
];

function DriveConnection() {
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    driveApi.status()
      .then(({ data }) => { if (active) setStatus(data); })
      .catch(() => { if (active) setStatus({ configured: false, connected: false }); });
    return () => { active = false; };
  }, []);

  const disconnect = async () => {
    try {
      await driveApi.disconnect();
      setStatus(current => ({ ...current, connected: false }));
    } catch (failure) { setError(failure.message); }
  };

  return (
    <Card size="sm" className="bg-card shadow-sm">
      <CardHeader>
        <CardTitle className="text-base font-semibold text-foreground">Google Drive</CardTitle>
        <CardDescription>Generated reports are saved to a "shuddle-arena reports" folder in your Drive, and only you can open them.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {searchParams.get('drive') === 'connected' && <p role="status" className="text-sm text-muted-foreground">Google Drive connected.</p>}
        {searchParams.get('drive') === 'failed' && <p role="alert" className="text-sm text-destructive">Could not connect Google Drive. Try again.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {status?.connected && (
          <div className="flex flex-wrap items-center gap-3">
            <StatusPill tone="success">Connected</StatusPill>
            <Button variant="outline" size="sm" className="hover:border-brand-accent/60 hover:text-brand-accent" onClick={disconnect}>Disconnect</Button>
          </div>
        )}
        {status && !status.connected && status.configured && (
          <Button size="sm" className="bg-brand-accent text-white hover:bg-[#094d12]" onClick={() => { window.location.href = driveApi.connectUrl; }}>Connect Google Drive</Button>
        )}
        {status && !status.configured && <p className="text-sm text-muted-foreground">Google Drive is not configured for this platform.</p>}
      </CardContent>
    </Card>
  );
}

export default function Profile({ role = 'User' }) {
  return (
    <Page className="mx-auto max-w-5xl">
      <PageHeader
        title="My profile"
        description="Manage your personal details and account preferences."
      />

      <div className="grid gap-5 lg:grid-cols-[0.75fr_1.25fr]">
        <Card size="sm" className="bg-card shadow-sm">
          <CardContent className="flex flex-col items-center text-center">
            <div className="relative">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-brand-accent/10 text-brand-accent">
                <UserCircle size={56} strokeWidth={1.4} />
              </div>
              <button type="button" aria-label="Change profile photo" className="absolute bottom-0 right-0 flex h-9 w-9 items-center justify-center rounded-full bg-brand-accent text-white shadow-sm hover:bg-[#094d12]"><Camera size={16} /></button>
            </div>
            <h2 className="mt-3 text-lg font-semibold text-foreground">Admin User</h2>
            <p className="mt-1 text-sm text-muted-foreground">{role}</p>
            <div className="mt-4 flex items-center gap-2 rounded-full bg-green-100 px-3 py-1.5 text-xs font-semibold text-green-700"><ShieldCheck size={14} /> Account verified</div>
          </CardContent>
        </Card>

        <Card size="sm" className="bg-card shadow-sm">
          <CardHeader><CardTitle className="text-base font-semibold text-foreground">Personal information</CardTitle><CardDescription>These details are visible on your account.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Label className="grid gap-1.5 text-sm font-medium text-foreground">First name<Input defaultValue="Admin" /></Label>
              <Label className="grid gap-1.5 text-sm font-medium text-foreground">Last name<Input defaultValue="User" /></Label>
            </div>
            <Label className="grid gap-1.5 text-sm font-medium text-foreground">Email address<div className="relative"><Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} /><Input className="pl-10" type="email" defaultValue="admin@shuddlearena.com" /></div></Label>
            <Label className="grid gap-1.5 text-sm font-medium text-foreground">Phone number<div className="relative"><Phone className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-text-mute" size={16} /><Input className="pl-10" type="tel" defaultValue="+63 917 555 0100" /></div></Label>
            <div className="flex justify-end border-t border-border pt-4"><Button size="sm" className="bg-brand-accent text-white hover:bg-[#094d12]">Save changes</Button></div>
          </CardContent>
        </Card>
      </div>

      <DriveConnection />

      {role === 'Player' && (
        <Card size="sm" className="bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground"><Swords size={17} /> Match history</CardTitle>
            <CardDescription>Completed and upcoming fixtures across your tournaments.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {matchHistory.map((match) => (
              <div key={`${match.event}-${match.opponent}`} className="flex flex-col gap-2 rounded-lg border border-border bg-muted/20 p-3 transition-colors hover:border-brand-accent/40 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">{match.event}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">vs {match.opponent} · {match.score}</p>
                </div>
                <StatusPill tone={match.outcome === 'Won' ? 'success' : match.outcome === 'Lost' ? 'danger' : 'warning'}>
                  {match.outcome}
                </StatusPill>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </Page>
  );
}
