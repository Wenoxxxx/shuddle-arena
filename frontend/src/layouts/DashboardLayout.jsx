import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from '../components/dashboard/Sidebar';
import Header from '../components/dashboard/Header';

export default function DashboardLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const toggleSidebar = () => setIsSidebarOpen(!isSidebarOpen);
  const closeSidebar = () => setIsSidebarOpen(false);
  const toggleSidebarCollapse = () => setIsSidebarCollapsed((prev) => !prev);

  return (
    <div className="h-screen bg-[#eef3ed] p-0.5 sm:p-1 lg:p-1.5">
      <div className="mx-auto flex h-full max-w-[1600px] items-stretch overflow-hidden rounded-[20px] border border-[#dfe8de] bg-[#eef3ed] shadow-[0_12px_34px_rgba(12,96,23,0.08)]">
        <Sidebar
          isOpen={isSidebarOpen}
          onClose={closeSidebar}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapse}
        />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-l-[20px] bg-[#f7f8f4] transition-all duration-300">
          <Header
            onMenuClick={toggleSidebar}
            onToggleCollapse={toggleSidebarCollapse}
            isSidebarCollapsed={isSidebarCollapsed}
          />

          <main className="flex-1 overflow-y-auto overflow-x-hidden bg-[#f7f8f4] p-4 sm:p-6 lg:p-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
