import { useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../app/auth';
import { dashboardPath } from '../lib/api';
import Sidebar from '../components/dashboard/Sidebar';
import Header from '../components/dashboard/Header';
import { getRoleConfig } from '../app/role-config';

export default function DashboardLayout({ role = 'superadmin' }) {
  const { currentUser, loading, error, refresh, logout } = useAuth();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const roleConfig = getRoleConfig(role);

  const toggleSidebar = () => setIsSidebarOpen(!isSidebarOpen);
  const closeSidebar = () => setIsSidebarOpen(false);
  const toggleSidebarCollapse = () => setIsSidebarCollapsed((prev) => !prev);

  if (loading) return <p role="status">Loading your account…</p>;
  if (error) return <div role="alert">{error} <button onClick={refresh}>Retry</button></div>;
  if (!currentUser) return <Navigate to="/auth/login" replace />;
  const requiredRole = { courtOwner: 'court_owner', organizer: 'tournament_organizer' }[role] || role;
  if (!currentUser.roles.includes(requiredRole) && !currentUser.roles.includes('superadmin')) return <Navigate to={dashboardPath(currentUser)} replace />;

  return (
    <div className="h-[100dvh] min-h-[100dvh] w-full bg-[#eef3ed] p-0 sm:p-1 lg:p-1.5">
      <div className="mx-auto flex h-full max-w-[1600px] items-stretch overflow-hidden rounded-none sm:rounded-[20px] bg-[#eef3ed] shadow-none sm:shadow-[0_12px_34px_rgba(12,96,23,0.08)]">
        <Sidebar
          onSignOut={logout}
          roleConfig={roleConfig}
          isOpen={isSidebarOpen}
          onClose={closeSidebar}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapse}
        />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-none sm:rounded-l-[20px] sm:rounded-tl-[20px] bg-[#eef3ed] transition-all duration-200">
          <Header
            roleConfig={roleConfig}
            onMenuClick={toggleSidebar}
            onToggleCollapse={toggleSidebarCollapse}
            isSidebarCollapsed={isSidebarCollapsed}
          />

          <main className="dashboard-shell flex-1 overflow-y-auto overflow-x-hidden bg-[#f7f8f4] px-4 py-4 [scrollbar-gutter:stable] sm:px-6 sm:py-6 lg:px-8 lg:py-6">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
