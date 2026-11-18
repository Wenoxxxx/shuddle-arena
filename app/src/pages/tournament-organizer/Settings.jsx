import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import Page from '../../components/shared/Page';
import PageHeader from '../../components/shared/PageHeader';
import StatusPill from '../../components/shared/StatusPill';
import { useCurrentTournament } from '../../app/current-tournament';

const STATUS_TONES = { draft: 'neutral', open: 'info', closed: 'warning', ongoing: 'success', completed: 'brand', postponed: 'neutral', cancelled: 'danger' };

export default function OrganizerSettings() {
  const current = useCurrentTournament();
  const [busy, setBusy] = useState(false);

  async function switchTournament(event) {
    const tournamentId = event.target.value;
    if (!tournamentId) return;
    setBusy(true);
    try {
      await current.setCurrent(tournamentId);
      toast.success('Current tournament changed');
    } catch (failure) {
      toast.error(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <PageHeader eyebrow="Account" title="Settings" description="Choose the one tournament you are working in. Every organizer page follows it." />
      {current?.error && <p role="alert" className="text-sm text-destructive">{current.error}</p>}
      <Card className="max-w-2xl border-0 bg-card shadow-sm">
        <CardHeader>
          <CardTitle className="font-display text-lg">Current tournament</CardTitle>
          <CardDescription>
            You work in one tournament at a time. To work in another, switch here or open a tournament from Tournaments.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {current?.loading ? <p role="status" className="text-sm text-muted-foreground">Loading tournaments…</p>
            : !current?.tournaments?.length ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">You do not manage a tournament yet.</p>
                <Link to="/organizer/tournaments"><Button size="sm">Create tournament</Button></Link>
              </div>
            ) : (
              <>
                <label className="grid gap-1.5 text-sm font-medium text-foreground">
                  Current tournament
                  <select className="h-10 min-w-0 rounded-lg border border-border bg-background px-3 text-sm"
                    value={current.tournament?.id ?? ''} disabled={busy} onChange={switchTournament}>
                    {!current.tournament && <option value="">Choose a tournament</option>}
                    {current.tournaments.map(item => (
                      <option key={item._id} value={item._id}>{item.name}</option>
                    ))}
                  </select>
                </label>
                {current.tournament && (
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <StatusPill tone={STATUS_TONES[current.tournament.status]} className="capitalize">{current.tournament.status}</StatusPill>
                    <Link to="/organizer/tournaments" className="text-brand-accent hover:underline">Manage tournaments</Link>
                  </div>
                )}
              </>
            )}
        </CardContent>
      </Card>
    </Page>
  );
}
