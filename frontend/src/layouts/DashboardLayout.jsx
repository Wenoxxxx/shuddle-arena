import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from '../components/dashboard/Sidebar';
import Header from '../components/dashboard/Header';
import { getRoleConfig } from '../app/role-config';

export default function DashboardLayout({ role = 'superadmin' }) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const roleConfig = getRoleConfig(role);

  const toggleSidebar = () => setIsSidebarOpen(!isSidebarOpen);
  const closeSidebar = () => setIsSidebarOpen(false);
  const toggleSidebarCollapse = () => setIsSidebarCollapsed((prev) => !prev);

  return (
    <div className="h-screen bg-[#eef3ed] p-0.5 sm:p-1 lg:p-1.5">
      <div className="mx-auto flex h-full max-w-[1600px] items-stretch overflow-hidden rounded-[20px] bg-[#eef3ed] shadow-[0_12px_34px_rgba(12,96,23,0.08)]">
        <Sidebar
          roleConfig={roleConfig}
          isOpen={isSidebarOpen}
          onClose={closeSidebar}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapse}
        />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-l-[20px] rounded-tl-[20px] bg-[#eef3ed] transition-all duration-300">
          <Header
            roleConfig={roleConfig}
            onMenuClick={toggleSidebar}
            onToggleCollapse={toggleSidebarCollapse}
            isSidebarCollapsed={isSidebarCollapsed}
          />

          <main className="dashboard-shell flex-1 overflow-y-auto overflow-x-hidden bg-[#f7f8f4] py-2 pl-4 pr-2 sm:py-2.5 sm:pl-6 sm:pr-2.5 lg:py-3 lg:pl-8 lg:pr-3">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
