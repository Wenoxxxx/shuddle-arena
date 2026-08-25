import { Outlet } from 'react-router-dom';
import LandingHeader from '../components/landing/LandingHeader';
import LandingFooter from '../components/landing/LandingFooter';

export default function LandingLayouts() {
  return (
    <div className="min-h-screen flex flex-col bg-brand-bg text-brand-text">
      <LandingHeader />

      {/* Main Content Area */}
      <main className="flex-grow">
        <Outlet />
      </main>

      <LandingFooter />
    </div>
  );
}