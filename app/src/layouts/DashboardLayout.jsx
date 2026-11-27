import { useLayoutEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../app/auth';
import { dashboardPath } from '../lib/api';
import Sidebar from '../components/dashboard/Sidebar';
import Header from '../components/dashboard/Header';
import MobileTabBar from '../components/dashboard/MobileTabBar';
import FloatingScrollbar from '../components/shared/FloatingScrollbar';
import AdminPinDialog from '../components/shared/AdminPinDialog';
import { getRoleConfig } from '../app/role-config';
import { CurrentTournamentProvider } from '../app/current-tournament';
import '../pages/superadmin/superadmin.css';
import './arena-dashboard.css';

export default function DashboardLayout({ role = 'superadmin' }) {
  const { currentUser, loading, error, refresh, logout } = useAuth();
  const location = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [signOutRequest, setSignOutRequest] = useState(0);
  const contentRef = useRef(null);
  // The scroll pane outlives each route, so a new page would open at the last one's position.
  useLayoutEffect(() => { if (contentRef.current) contentRef.current.scrollTop = 0; }, [location.pathname]);
  const roleConfig = { ...getRoleConfig(role), displayName: currentUser?.label };

  const toggleSidebar = () => setIsSidebarOpen(!isSidebarOpen);
  const closeSidebar = () => setIsSidebarOpen(false);
  const toggleSidebarCollapse = () => setIsSidebarCollapsed((prev) => !prev);

  if (loading) return <p role="status">Loading your account…</p>;
  if (error) return <div role="alert">{error} <button onClick={refresh}>Retry</button></div>;
  if (!currentUser) return <Navigate to="/auth/login" replace />;
  const requiredRole = { courtOwner: 'court_owner', organizer: 'tournament_organizer' }[role] || role;
  if (!currentUser.roles.includes(requiredRole) && !currentUser.roles.includes('superadmin')) return <Navigate to={dashboardPath(currentUser)} replace />;

  return (
    <CurrentTournamentProvider enabled={role === 'organizer'}>
      {/* arena-dash: the landing/auth look for every role (layouts/arena-dashboard.css). */}
      <div data-role={role} className="arena-dash h-[100dvh] min-h-[100dvh] w-full bg-[#eef3ed] dark:bg-background p-0 sm:p-1">
      <div className="dash-frame mx-auto flex h-full max-w-[1600px] items-stretch overflow-hidden rounded-none sm:rounded-[16px] bg-[#eef3ed] dark:bg-background shadow-none sm:shadow-[0_10px_28px_rgba(12,96,23,0.07)]">
        <Sidebar
          onSignOut={logout}
          roleConfig={roleConfig}
          isOpen={isSidebarOpen}
          onClose={closeSidebar}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapse}
          signOutRequest={signOutRequest}
          userEmail={currentUser.email}
          userId={currentUser.id}
        />

        <div className="dash-column relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-none sm:rounded-l-[16px] sm:rounded-tl-[16px] bg-[#eef3ed] dark:bg-background transition-all duration-200">
          <Header
            roleConfig={roleConfig}
            onSignOutRequest={() => setSignOutRequest(value => value + 1)}
            onMenuClick={toggleSidebar}
            onToggleCollapse={toggleSidebarCollapse}
            isSidebarCollapsed={isSidebarCollapsed}
            userId={currentUser.id}
            user={currentUser}
          />

          <main ref={contentRef} className={`dashboard-shell flex-1 overflow-y-auto overflow-x-hidden bg-[#f7f8f4] dark:bg-background p-4 [scrollbar-gutter:stable] sm:p-6 ${role === 'superadmin' ? 'superadmin-shell' : ''}`}>
            <div key={location.pathname} className="route-fade">
              <Outlet />
            </div>
          </main>
          <FloatingScrollbar scrollRef={contentRef} />
          {roleConfig.mobileTabs && <MobileTabBar tabs={roleConfig.mobileTabs} />}
        </div>
      </div>
      </div>
      {/* Only superadmins get this flag; the API also refuses PIN-confirmed changes until a PIN exists. */}
      {currentUser.adminPinConfigured === false && (
        <AdminPinDialog email={currentUser.email} onSignOut={logout} onDone={refresh} />
      )}
    </CurrentTournamentProvider>
  );
}
