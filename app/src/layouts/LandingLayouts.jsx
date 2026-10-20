import { Outlet } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { revealThemeChange } from '../hooks/theme-view-transition';
import LandingHeader from '../components/landing/LandingHeader';
import LandingFooter from '../components/landing/LandingFooter';
import FloatingScrollbar from '../components/shared/FloatingScrollbar';
import '../pages/landing/landing.css';

export default function LandingLayouts() {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('arena-landing-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const transitioning = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem('arena-landing-theme', theme);
    } catch {
      // Browsers with storage disabled can still switch theme for this visit.
    }
  }, [theme]);

  function toggleTheme() {
    revealThemeChange(() => {
      flushSync(() => setTheme((current) => current === 'dark' ? 'light' : 'dark'));
    }, transitioning);
  }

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
