import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useSidebarTheme } from '../hooks/use-sidebar-theme';
import LandingHeader from '../components/landing/LandingHeader';
import LandingFooter from '../components/landing/LandingFooter';
import FloatingScrollbar from '../components/shared/FloatingScrollbar';
import '../pages/landing/landing.css';

export default function LandingLayouts() {
  const { theme, toggleTheme } = useSidebarTheme();
  const { pathname, hash } = useLocation();

  // Client-side navigation keeps the old scroll offset, so open at the top, or at the #section a link names.
  useEffect(() => {
    const section = hash && document.getElementById(hash.slice(1));
    if (section) section.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [pathname, hash]);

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
