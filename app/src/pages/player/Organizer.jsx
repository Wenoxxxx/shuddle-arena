import { apiRequest } from '../../lib/api';
import { useEffect, useState } from 'react';
import { canAccessOrganizer } from '../../lib/access';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import OrganizerSportPicker from '../../components/shared/OrganizerSportPicker';
import { useAuth } from '../../app/auth';
import { isInviteCodeFormat, normalizeInviteCode } from '../../lib/inviteCode';
import { SPORT_OPTIONS, sportLabel } from '../../lib/sports';

// Newest of the player's own organizer requests, or null.
const latestRequest = requests => [...requests]
  .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] ?? null;

export default function OrganizerPage() {
  const { currentUser, refresh } = useAuth();
  const navigate = useNavigate();
  const [requestMessage, setRequestMessage] = useState('');
  const [requestSport, setRequestSport] = useState('badminton');
  const [latest, setLatest] = useState(null);
  const [code, setCode] = useState('');
  const [redeemState, setRedeemState] = useState(null); // { ok, text } | null
  const isOrganizer = canAccessOrganizer(currentUser);
  const approved = isOrganizer || latest?.status === 'approved';
  const approvedSport = currentUser?.organizerSport ?? latest?.sport;

  useEffect(() => {
    const controller = new AbortController();
    apiRequest('/organizer-requests?limit=100', { signal: controller.signal })
      .then(({ data }) => setLatest(latestRequest(data ?? [])))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  // Approval adds the role on the server; reload the identity so the organizer workspace opens without signing out.
  useEffect(() => {
    if (latest?.status === 'approved' && currentUser && !isOrganizer) void refresh();
  }, [latest?.status, currentUser, isOrganizer, refresh]);

  const openDashboard = async () => {
    if (!isOrganizer) await refresh();
    navigate('/organizer/dashboard');
  };

  const submitRequest = async () => {
    if (!requestMessage.trim()) return;
    try {
      const { data } = await apiRequest('/organizer-requests', { method: 'POST', body: { message: requestMessage, sport: requestSport } });
      setLatest(data ?? { status: 'pending', sport: requestSport });
    } catch (error) {
      setRedeemState({ ok: false, text: error.message });
    }
  };

  const redeemCode = async () => {
    const normalized = normalizeInviteCode(code);
    if (!isInviteCodeFormat(normalized)) {
      setRedeemState({ ok: false, text: 'Enter the 6-digit code from your invite.' });
      return;
    }
    try {
      await apiRequest('/invites/redeem', { method: 'POST', body: { code: normalized } });
      await refresh();
      navigate('/organizer/dashboard', { replace: true });
    } catch (error) {
      setRedeemState({ ok: false, text: error.message });
    }
  };

  return (
    <Page>
      <PageHeader
        eyebrow="Play"
        title="Organizer"
        description="Run your own tournament or join one as a co-organizer."
      />

      <div className="grid gap-3 lg:grid-cols-2">
        <Card size="sm" className="bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="text-base font-semibold text-foreground">Become a Main Organizer</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {approved ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <StatusPill tone="success">Approved</StatusPill>
                  <p className="text-sm text-muted-foreground">
                    You are a {sportLabel(approvedSport).toLowerCase()} organizer and can create {sportLabel(approvedSport).toLowerCase()} tournaments.
                  </p>
                </div>
                <div className="flex justify-end">
                  <Button size="sm" onClick={openDashboard} className="bg-brand-accent text-white hover:bg-[#094d12]">
                    Go to organizer dashboard
                  </Button>
                </div>
                {isOrganizer && currentUser?.organizerSportChosen === false && <OrganizerSportPicker />}
              </div>
            ) : latest?.status === 'pending' ? (
              <div className="flex flex-wrap items-center gap-3">
                <StatusPill tone="warning">Pending review</StatusPill>
                <p className="text-xs text-muted-foreground">Your {sportLabel(latest.sport).toLowerCase()} organizer request is waiting for staff review.</p>
              </div>
            ) : (
              <>
                {latest?.status === 'rejected' && (
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusPill tone="danger">Rejected</StatusPill>
                    <p className="text-xs text-muted-foreground">Staff did not approve your last request. You can send a new one.</p>
                    {latest.rejectionReason && <p className="w-full text-sm text-foreground">Reason: {latest.rejectionReason}</p>}
                  </div>
                )}
                <fieldset className="space-y-1.5">
                  <legend className="text-sm font-medium text-foreground">Which sport will you organize?</legend>
                  <div className="flex flex-wrap gap-4">
                    {SPORT_OPTIONS.map(option => (
                      <label key={option.value} className="flex items-center gap-2 text-sm">
                        <input type="radio" name="organizer-sport" value={option.value}
                          checked={requestSport === option.value} onChange={() => setRequestSport(option.value)} />
                        {option.label}
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">You will only be able to create tournaments for this sport.</p>
                </fieldset>
                <textarea
                  rows={3}
                  value={requestMessage}
                  onChange={(e) => setRequestMessage(e.target.value)}
                  placeholder="Which tournament do you want to run, and why you?"
                  className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50"
                />
                <div className="flex justify-end">
                  <Button size="sm"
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

        <Card size="sm" className="bg-card shadow-sm">
          <CardHeader>
            <CardTitle className="text-base font-semibold text-foreground">Redeem a co-organizer code</CardTitle>
            <CardDescription>Got a 6-digit invite from a Main Organizer? Enter it here.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={code}
                onChange={(e) => { setCode(e.target.value); setRedeemState(null); }}
                placeholder="e.g. 482916"
                inputMode="numeric"
                maxLength={6}
                className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm tracking-[0.3em] text-foreground placeholder:text-muted-foreground placeholder:tracking-normal outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50"
              />
              <Button size="sm" onClick={redeemCode} className="bg-brand-accent text-white hover:bg-[#094d12]">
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
