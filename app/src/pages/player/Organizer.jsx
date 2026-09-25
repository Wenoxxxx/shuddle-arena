import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { useAuth } from '../../app/auth';
import { isInviteCodeFormat, normalizeInviteCode } from '../../lib/inviteCode';

export default function OrganizerPage() {
  const { grantOrganizerAccess } = useAuth();
  const navigate = useNavigate();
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
      setRedeemState({ ok: true, text: 'Welcome aboard — taking you to the organizer dashboard…' });
      window.setTimeout(() => navigate('/organizer/dashboard', { replace: true }), 800);
    } else {
      setRedeemState({ ok: false, text: 'Code not recognized, expired, or already redeemed.' });
    }
  };

  return (
    <Page>
      <PageHeader
        eyebrow="Play"
        title="Organizer"
        description="Run your own tournament or join one as a co-organizer."
      />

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
    </Page>
  );
}
