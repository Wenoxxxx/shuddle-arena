import { apiRequest, verificationApi } from '../../lib/api';
import { useEffect, useState } from 'react';
import { Crown, KeyRound } from 'lucide-react';
import { canAccessOrganizer } from '../../lib/access';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import VerificationStatus from '../../components/verification/VerificationStatus';
import OrganizerSportPicker from '../../components/shared/OrganizerSportPicker';
import { useConfirm } from '../../hooks/use-confirm';
import OtpInput from '../../components/auth/OtpInput';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { useAuth } from '../../app/auth';
import { isInviteCodeFormat } from '../../lib/inviteCode';
import { SPORT_OPTIONS, sportLabel } from '../../lib/sports';
import '../../components/auth/auth.css';

function CardIcon({ icon: Icon }) {
  return <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-accent/10 text-brand-accent"><Icon size={20} aria-hidden="true" /></span>;
}

// Newest of the player's own organizer requests, or null.
const latestRequest = requests => [...requests]
  .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0] ?? null;

export default function OrganizerPage() {
  const { currentUser, refresh } = useAuth();
  const navigate = useNavigate();
  const [requestMessage, setRequestMessage] = useState('');
  const [requestSport, setRequestSport] = useState('badminton');
  const [latest, setLatest] = useState(null);
  const [verification, setVerification] = useState(null);
  const [code, setCode] = useState('');
  const [requestError, setRequestError] = useState('');
  const [redeemError, setRedeemError] = useState('');
  const [busy, setBusy] = useState(''); // 'request' | 'redeem' | ''
  const isOrganizer = canAccessOrganizer(currentUser);
  const approved = isOrganizer || latest?.status === 'approved';
  const approvedSport = currentUser?.organizerSport ?? latest?.sport;
  const needsVerification = !isOrganizer && verification && verification.status !== 'verified';

  useEffect(() => {
    const controller = new AbortController();
    apiRequest('/organizer-requests?limit=100', { signal: controller.signal })
      .then(({ data }) => setLatest(latestRequest(data ?? [])))
      .catch(() => {});
    verificationApi.status().then(({ data }) => { if (!controller.signal.aborted) setVerification(data ?? null); }).catch(() => {});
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

  const [requestConfirm, confirmDialog] = useConfirm();

  const submitRequest = async event => {
    event.preventDefault();
    if (!requestMessage.trim() || busy) return;
    if (!await requestConfirm({ title: 'Request organizer access?', message: `Send your ${sportLabel(requestSport).toLowerCase()} organizer request to staff for review.`, confirmLabel: 'Send request' })) return;
    setBusy('request');
    setRequestError('');
    try {
      const { data } = await apiRequest('/organizer-requests', { method: 'POST', body: { message: requestMessage, sport: requestSport } });
      setLatest(data ?? { status: 'pending', sport: requestSport });
    } catch (error) {
      setRequestError(error.message);
    } finally { setBusy(''); }
  };

  const redeemCode = async event => {
    event.preventDefault();
    if (!isInviteCodeFormat(code) || busy) return;
    if (!await requestConfirm({ title: 'Join as a co-organizer?', message: 'Redeem the invitation code with your account.', confirmLabel: 'Redeem code' })) return;
    setBusy('redeem');
    setRedeemError('');
    try {
      await apiRequest('/invites/redeem', { method: 'POST', body: { code } });
      await refresh();
      navigate('/organizer/dashboard', { replace: true });
    } catch (error) {
      setRedeemError(error.message);
    } finally { setBusy(''); }
  };

  return (
    <Page>
      {confirmDialog}
      <PageHeader
        eyebrow="Community"
        title="Organizer"
        description="Run your own tournament or join one as a co-organizer."
      />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="bg-card shadow-sm">
          <CardHeader className="flex items-center gap-3">
            <CardIcon icon={Crown} />
            <div className="min-w-0 space-y-1">
              <CardTitle><h2 className="text-base font-semibold text-foreground">Become a Main Organizer</h2></CardTitle>
              <CardDescription>Create and run your own tournaments. Staff review each request.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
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
            ) : needsVerification ? (
              <div className="space-y-2">
                <VerificationStatus status={verification.status} tournamentPlayerId={verification.tournamentPlayerId} />
                <p className="text-sm text-muted-foreground">
                  {verification.status === 'pending'
                    ? 'Your Tournament Player verification is pending review. Organizer requests are blocked until it is decided (usually within 24 hours).'
                    : verification.status === 'rejected'
                      ? `Your verification was rejected${verification.reasonLabel ? `: ${verification.reasonLabel}` : ''}. Complete your tournament profile again to resubmit.`
                      : 'Complete Tournament Player verification before requesting organizer access.'}
                </p>
                <Button type="button" size="sm" variant="outline" onClick={() => navigate('/player/profile')}>Open tournament profile</Button>
              </div>
            ) : (
              <form onSubmit={submitRequest} className="space-y-5" noValidate>
                {latest?.status === 'rejected' && (
                  <div className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                    <StatusPill tone="danger">Rejected</StatusPill>
                    <p className="text-xs text-muted-foreground">Staff did not approve your last request. You can send a new one.</p>
                    {latest.rejectionReason && <p className="w-full break-words text-sm text-foreground">Reason: {latest.rejectionReason}</p>}
                  </div>
                )}
                <fieldset aria-describedby="organizer-sport-hint">
                  <legend className="mb-2 text-sm font-medium text-foreground">Which sport will you organize?</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {SPORT_OPTIONS.map(option => (
                      <label key={option.value} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-border px-4 text-sm font-medium transition-colors hover:bg-muted/50 has-checked:border-brand-accent has-checked:bg-brand-accent/10">
                        <input type="radio" name="organizer-sport" value={option.value} className="size-4 accent-brand-accent"
                          checked={requestSport === option.value} onChange={() => setRequestSport(option.value)} />
                        {option.label}
                      </label>
                    ))}
                  </div>
                  <p id="organizer-sport-hint" className="mt-2 text-xs text-muted-foreground">You will only be able to create tournaments for this sport.</p>
                </fieldset>
                <div className="grid gap-2">
                  <Label htmlFor="organizer-message">Which tournament do you want to run, and why you?</Label>
                  <Textarea id="organizer-message" rows={4} required value={requestMessage}
                    onChange={event => { setRequestMessage(event.target.value); setRequestError(''); }} />
                </div>
                {requestError && <p role="alert" className="text-sm text-destructive">{requestError}</p>}
                <Button type="submit" disabled={!requestMessage.trim() || Boolean(busy)} className="w-full sm:w-auto">
                  {busy === 'request' ? 'Sending…' : 'Request approval'}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card className="bg-card shadow-sm">
          <CardHeader className="flex items-center gap-3">
            <CardIcon icon={KeyRound} />
            <div className="min-w-0 space-y-1">
              <CardTitle><h2 className="text-base font-semibold text-foreground">Redeem a co-organizer code</h2></CardTitle>
              <CardDescription>Got a 6-digit invite from a Main Organizer? Enter it here.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {needsVerification ? (
              <p className="text-sm text-muted-foreground">Verify as a Tournament Player first — co-organizer codes unlock after verification.</p>
            ) : (
            <form onSubmit={redeemCode} className="space-y-4 [&_.auth-code-inputs]:mt-2" noValidate>
              <OtpInput id="organizer-invite-code" label="Invite code" value={code} onChange={value => { setCode(value); setRedeemError(''); }} />
              {redeemError && <p role="alert" className="text-sm text-destructive">{redeemError}</p>}
              <Button type="submit" disabled={!isInviteCodeFormat(code) || Boolean(busy)} className="w-full">
                {busy === 'redeem' ? 'Redeeming…' : 'Redeem code'}
              </Button>
            </form>
            )}
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}
