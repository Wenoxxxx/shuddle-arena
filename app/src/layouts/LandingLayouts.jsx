import { Outlet } from 'react-router-dom';
import { useSidebarTheme } from '../hooks/use-sidebar-theme';
import LandingHeader from '../components/landing/LandingHeader';
import LandingFooter from '../components/landing/LandingFooter';
import FloatingScrollbar from '../components/shared/FloatingScrollbar';
import '../pages/landing/landing.css';

export default function LandingLayouts() {
  const { theme, toggleTheme } = useSidebarTheme();

  return (
    <div className="arena-landing min-h-screen flex flex-col bg-brand-bg text-brand-text" data-theme={theme}>
      <LandingHeader theme={theme} onToggleTheme={toggleTheme} />

      {/* Main Content Area */}
      <main className="flex-grow">
        <Outlet />
      </main>

      <LandingFooter />
      <FloatingScrollbar />
    </div>
  );
}
