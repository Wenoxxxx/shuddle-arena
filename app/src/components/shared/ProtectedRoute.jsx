// Route guard enforcing spec §4.5 locked organizer pages.
// Players without the tournament_organizer upgrade see a locked notice
// (same dashed-card pattern as RoleSection) instead of organizer screens.
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../../app/auth';
import { canAccessOrganizer } from '../../lib/access';
import Page from './Page';
import PageHeader from './PageHeader';

export function LockedOrganizer() {
  return (
    <Page className="flex min-h-[70dvh] flex-col justify-center">
      <PageHeader
        center
        eyebrow="Restricted"
        title="Organizer access locked"
        description="This workspace unlocks once you become a tournament organizer."
      />
      <div className="flex min-h-[200px] items-center justify-center rounded-[8px] border border-dashed border-border bg-card p-3 text-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-accent">Locked</p>
          <h1 className="mt-2 font-display text-2xl font-bold text-brand-text">Organizer only</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Ask arena staff to approve you as a Main Organizer, or redeem a 6-digit
            co-organizer invite code from the Organizer page.
          </p>
          <Link
            to="/player/organizer"
            className="mt-4 inline-flex items-center justify-center rounded-full bg-brand-accent px-6 py-3 text-sm font-semibold text-white hover:bg-[#094d12] transition-all duration-300"
          >
            Go to Organizer
          </Link>
        </div>
      </div>
    </Page>
  );
}

export default function ProtectedRoute({ require, children }) {
  const { currentUser, loading, error, refresh } = useAuth();
  if (loading) return <p role="status">Loading your account…</p>;
  if (error) return <div role="alert">{error} <button onClick={refresh}>Retry</button></div>;
  if (!currentUser) return <Navigate to="/auth/login" replace />;

  if (require === 'organizer' && !canAccessOrganizer(currentUser)) {
    return <LockedOrganizer />;
  }

  return children;
}
