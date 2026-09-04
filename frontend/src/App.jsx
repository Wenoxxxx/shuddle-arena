import { BrowserRouter, Routes, Route } from 'react-router-dom';
import LandingLayouts from './layouts/LandingLayouts';
import DashboardLayout from './layouts/DashboardLayout';
import Home from './pages/landing/Home';
import Login from './pages/auth/Login';
import SignUp from './pages/auth/SignUp';
import SuperadminDashboard from './pages/superadmin/Dashboard';
import CourtOwnerDashboard from './pages/court-owner/Dashboard';
import StaffDashboard from './pages/staff/Dashboard';
import RoleSection from './pages/views/RoleSection';
import Profile from './pages/views/Profile';
import SuperadminUsers from './pages/superadmin/Users';
import SuperadminCourts from './pages/superadmin/Courts';
import SuperadminTournaments from './pages/superadmin/Tournaments';
import SuperadminReports from './pages/superadmin/Reports';
import SuperadminSettings from './pages/superadmin/Settings';
import './App.css'; // Global fonts

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Landing (with header/footer) */}
        <Route path="/" element={<LandingLayouts />}>
          <Route index element={<Home />} />
        </Route>

        {/* Auth (standalone, no header/footer) */}
        <Route path="/auth/login" element={<Login />} />
        <Route path="/auth/signup" element={<SignUp />} />

        {/* Superadmin Dashboard */}
        <Route path="/superadmin" element={<DashboardLayout role="superadmin" />}>
          <Route path="dashboard" element={<SuperadminDashboard />} />
          <Route path="users" element={<SuperadminUsers />} />
          <Route path="courts" element={<SuperadminCourts />} />
          <Route path="tournaments" element={<SuperadminTournaments />} />
          <Route path="reports" element={<SuperadminReports />} />
          <Route path="settings" element={<SuperadminSettings />} />
          <Route path="profile" element={<Profile role="Superadmin" />} />
        </Route>

        <Route path="/court-owner" element={<DashboardLayout role="courtOwner" />}>
          <Route path="dashboard" element={<CourtOwnerDashboard />} />
          <Route path="courts" element={<RoleSection title="My Courts" />} />
          <Route path="bookings" element={<RoleSection title="Bookings" />} />
          <Route path="schedule" element={<RoleSection title="Schedule" />} />
          <Route path="earnings" element={<RoleSection title="Earnings" />} />
          <Route path="settings" element={<RoleSection title="Settings" />} />
          <Route path="profile" element={<Profile role="Court owner" />} />
        </Route>

        <Route path="/staff" element={<DashboardLayout role="staff" />}>
          <Route path="dashboard" element={<StaffDashboard />} />
          <Route path="check-ins" element={<RoleSection title="Check-ins" />} />
          <Route path="schedule" element={<RoleSection title="Court Schedule" />} />
          <Route path="members" element={<RoleSection title="Members" />} />
          <Route path="reports" element={<RoleSection title="Reports" />} />
          <Route path="settings" element={<RoleSection title="Settings" />} />
          <Route path="profile" element={<Profile role="Staff" />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
