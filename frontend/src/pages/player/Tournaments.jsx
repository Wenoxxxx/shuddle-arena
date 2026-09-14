import { CalendarDays, Trophy, Users } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import StatCard from '../../components/dashboard/StatCard';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { useAuth } from '../../app/auth';
import { isInviteCodeFormat, normalizeInviteCode } from '../../lib/inviteCode';

const openTournaments = [
  { name: 'Northside Doubles Cup', format: 'Doubles · Intermediate', closes: 'Closes Sep 10', fee: '₱1,200', spots: '6 spots left', mine: true },
  { name: 'Junior Smash Series', format: 'Singles · U-18', closes: 'Closes Sep 15', fee: '₱500', spots: '20 spots left', mine: false },
  { name: 'Holiday Masters', format: 'Singles · Open', closes: 'Closes Dec 01', fee: '₱750', spots: '32 spots left', mine: false },
];

const myEntries = [
  { tournament: 'Metro Open 2026', detail: 'Singles · Seed 4', status: 'Confirmed', payment: 'Paid' },
  { tournament: 'Northside Doubles Cup', detail: 'Doubles · with R. Diaz', status: 'Pending', payment: 'Unpaid' },
];

export default function TournamentsPage() {
  const { grantOrganizerAccess } = useAuth();
  const [requestMessage, setRequestMessage] = useState('');
  const [requestState, setRequestState] = useState('none'); // none | pending
  const [code, setCode] = useState('');
  const [redeemState, setRedeemState] = useState(null); // { ok, text } | null

  const submitRequest = () => {
    if (!requestMessage.trim()) return;
    // TODO: backend API — insert organizer_requests { playerId, message, pending }.
    setRequestState('pending');
  };

  const redeemCode = () => {
    const normalized = normalizeInviteCode(code);
    if (!isInviteCodeFormat(normalized)) {
      setRedeemState({ ok: false, text: 'Enter the 6-digit code from your invite.' });
      return;
    }
    // TODO: backend API — match organizer_invites, mark redeemed,
    // insert tournament_organizers { role: 'co' }, unlock role on account.
    if (normalized === '482916') {
      grantOrganizerAccess();
      setRedeemState({ ok: true, text: 'Welcome aboard — the organizer dashboard is unlocked.' });
    } else {
      setRedeemState({ ok: false, text: 'Code not recognized, expired, or already redeemed.' });
    }
  };

  return (
    <Page>
      <PageHeader
        eyebrow="Compete"
        title="Tournaments"
        description="Enter events and follow your registrations."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="My entries" value="2" icon={Trophy} trendLabel="1 confirmed" />
        <StatCard title="Open events" value="3" icon={CalendarDays} trendLabel="register before close" />
        <StatCard title="Teammates" value="1" icon={Users} trendLabel="doubles partner" />
      </div>

      <Card className="border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-xl text-foreground">My registrations</CardTitle>
          <CardDescription>Events you have entered.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {myEntries.map((entry) => (
            <div key={entry.tournament} className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground">{entry.tournament}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{entry.detail}</p>
              </div>
              <StatusPill tone={entry.status === 'Confirmed' ? 'success' : 'warning'}>{entry.status}</StatusPill>
              <StatusPill tone={entry.payment === 'Paid' ? 'success' : 'danger'}>{entry.payment}</StatusPill>
              {entry.payment === 'Unpaid' && (
                <Button variant="link" size="sm" className="h-auto w-fit p-0 text-brand-accent">Pay fee</Button>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-xl text-foreground">Become a Main Organizer</CardTitle>
            <CardDescription>Ask arena staff to approve you to run your own tournament.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {requestState === 'pending' ? (
              <div className="flex items-center gap-3">
                <StatusPill tone="warning">Pending review</StatusPill>
                <p className="text-xs text-muted-foreground">Staff will review your request shortly.</p>
              </div>
            ) : (
              <>
                <textarea
                  rows={3}
                  value={requestMessage}
                  onChange={(e) => setRequestMessage(e.target.value)}
                  placeholder="Which tournament do you want to run, and why you?"
                  className="w-full rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm text-brand-text placeholder:text-gray-400 focus:border-brand-accent focus:outline-none focus:ring-2 focus:ring-brand-accent/40"
                />
                <div className="flex justify-end">
                  <Button
                    onClick={submitRequest}
                    disabled={!requestMessage.trim()}
                    className="bg-brand-accent text-white hover:bg-[#094d12] disabled:opacity-40"
                  >
                    Request approval
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="border-0 bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="font-display text-xl text-foreground">Redeem a co-organizer code</CardTitle>
            <CardDescription>Got a 6-digit invite from a Main Organizer? Enter it here.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                value={code}
                onChange={(e) => { setCode(e.target.value); setRedeemState(null); }}
                placeholder="e.g. 482916"
                inputMode="numeric"
                maxLength={6}
                className="w-full rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm tracking-[0.3em] text-brand-text placeholder:text-gray-400 placeholder:tracking-normal focus:border-brand-accent focus:outline-none focus:ring-2 focus:ring-brand-accent/40"
              />
              <Button onClick={redeemCode} className="w-fit shrink-0 bg-brand-accent text-white hover:bg-[#094d12]">
                Redeem
              </Button>
            </div>
            {redeemState && (
              <StatusPill tone={redeemState.ok ? 'success' : 'danger'}>{redeemState.text}</StatusPill>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {openTournaments.map((tournament) => (
          <Card key={tournament.name} className="border-0 bg-card shadow-sm">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-3">
                <CardTitle className="font-display text-lg text-foreground">{tournament.name}</CardTitle>
                {tournament.mine && <StatusPill tone="brand">Entered</StatusPill>}
              </div>
              <CardDescription>{tournament.format}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">{tournament.closes} · {tournament.spots}</p>
              <div className="flex items-center justify-between border-t border-border pt-3">
                <span className="text-sm font-bold text-foreground">{tournament.fee}<span className="text-xs font-normal text-muted-foreground"> entry</span></span>
                <Button
                  size="sm"
                  className={`h-8 rounded-full px-3 text-xs font-semibold ${tournament.mine ? 'bg-muted text-muted-foreground' : 'bg-brand-accent text-white hover:bg-[#094d12]'}`}
                  disabled={tournament.mine}
                >
                  {tournament.mine ? 'Entered' : 'Register'}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </Page>
  );
}
