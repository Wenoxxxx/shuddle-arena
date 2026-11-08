# Routes

Framework: Vite + React Router v7. Route table is defined in `app/src/App.jsx`; all route pages are eagerly imported. Root wraps app with `AuthProvider` and `BrowserRouter`. Unknown paths redirect to `/`.

## Public
- `/` — landing home via `LandingLayouts` (header/footer).
- `/auth/login`, `/auth/signup`, `/auth/forgot-password`, `/auth/reset-password` — standalone auth pages.

## Role dashboards (DashboardLayout)
- `/superadmin/{dashboard,users,staff,courts,disputes,tournaments,reports,audit,settings,profile}`
- `/court-owner/{dashboard,courts,bookings,schedule,earnings,staff,settings,profile}`
- `/staff/{dashboard,check-ins,schedule,members,reports,settings,profile}`
- `/organizer/{dashboard,tournaments,registrations,brackets,matches,players,earnings,reports,settings,profile}` — parent wrapped in `ProtectedRoute require="organizer"`.
- `/player/{dashboard,book,bookings,tournaments,organizer,live,rankings,reviews,settings,profile}`

Settings and profile placeholders route through `RoleSection` and `Profile`. Dashboard pages use the shared dashboard shell; auth pages do not.

## Full router source

```jsx
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './app/auth';
import ProtectedRoute from './components/shared/ProtectedRoute';
import LandingLayouts from './layouts/LandingLayouts';
import DashboardLayout from './layouts/DashboardLayout';
import Home from './pages/landing/Home';
import Login from './pages/auth/Login';
import SignUp from './pages/auth/SignUp';
import ForgotPassword from './pages/auth/ForgotPassword';
import ResetPassword from './pages/auth/ResetPassword';
import SuperadminDashboard from './pages/superadmin/Dashboard';
import CourtOwnerDashboard from './pages/court-owner/Dashboard';
import CourtOwnerCourts from './pages/court-owner/Courts';
import CourtOwnerBookings from './pages/court-owner/Bookings';
import CourtOwnerSchedule from './pages/court-owner/Schedule';
import CourtOwnerEarnings from './pages/court-owner/Earnings';
import CourtOwnerStaff from './pages/court-owner/Staff';
import StaffDashboard from './pages/staff/Dashboard';
import StaffCheckIns from './pages/staff/CheckIns';
import StaffSchedule from './pages/staff/Schedule';
import StaffMembers from './pages/staff/Members';
import StaffReports from './pages/staff/Reports';
import OrganizerDashboard from './pages/tournament-organizer/Dashboard';
import OrganizerTournaments from './pages/tournament-organizer/Tournaments';
import OrganizerRegistrations from './pages/tournament-organizer/Registrations';
import OrganizerBrackets from './pages/tournament-organizer/Brackets';
import OrganizerMatches from './pages/tournament-organizer/Matches';
import OrganizerPlayers from './pages/tournament-organizer/Players';
import OrganizerEarnings from './pages/tournament-organizer/Earnings';
import OrganizerReports from './pages/tournament-organizer/Reports';
import PlayerDashboard from './pages/player/Dashboard';
import PlayerBookCourts from './pages/player/BookCourts';
import PlayerMyBookings from './pages/player/MyBookings';
import PlayerTournaments from './pages/player/Tournaments';
import PlayerOrganizer from './pages/player/Organizer';
import PlayerLiveScores from './pages/player/LiveScores';
import PlayerRankings from './pages/player/Rankings';
import PlayerReviews from './pages/player/Reviews';
import RoleSection from './pages/views/RoleSection';
import Profile from './pages/views/Profile';
import SuperadminUsers from './pages/superadmin/Users';
import SuperadminStaff from './pages/superadmin/Staff';
import SuperadminDisputes from './pages/superadmin/Disputes';
import SuperadminCourts from './pages/superadmin/Courts';
import SuperadminTournaments from './pages/superadmin/Tournaments';
import SuperadminReports from './pages/superadmin/Reports';
import SuperadminAudit from './pages/superadmin/Audit';
import SuperadminSettings from './pages/superadmin/Settings';
import './App.css'; // Global fonts

function App() {
  return (
    <AuthProvider>
    <BrowserRouter>
      <Routes>
        {/* Landing (with header/footer) */}
        <Route path="/" element={<LandingLayouts />}>
          <Route index element={<Home />} />
        </Route>

        {/* Auth (standalone, no header/footer) */}
        <Route path="/auth/login" element={<Login />} />
        <Route path="/auth/signup" element={<SignUp />} />
        <Route path="/auth/forgot-password" element={<ForgotPassword />} />
        <Route path="/auth/reset-password" element={<ResetPassword />} />

        {/* Superadmin Dashboard */}
        <Route path="/superadmin" element={<DashboardLayout role="superadmin" />}>
          <Route path="dashboard" element={<SuperadminDashboard />} />
          <Route path="users" element={<SuperadminUsers />} />
          <Route path="staff" element={<SuperadminStaff />} />
          <Route path="courts" element={<SuperadminCourts />} />
          <Route path="disputes" element={<SuperadminDisputes />} />
          <Route path="tournaments" element={<SuperadminTournaments />} />
          <Route path="reports" element={<SuperadminReports />} />
          <Route path="audit" element={<SuperadminAudit />} />
          <Route path="settings" element={<SuperadminSettings />} />
          <Route path="profile" element={<Profile role="Superadmin" />} />
        </Route>

        <Route path="/court-owner" element={<DashboardLayout role="courtOwner" />}>
          <Route path="dashboard" element={<CourtOwnerDashboard />} />
          <Route path="courts" element={<CourtOwnerCourts />} />
          <Route path="bookings" element={<CourtOwnerBookings />} />
          <Route path="schedule" element={<CourtOwnerSchedule />} />
          <Route path="earnings" element={<CourtOwnerEarnings />} />
          <Route path="staff" element={<CourtOwnerStaff />} />
          <Route path="settings" element={<RoleSection title="Settings" />} />
          <Route path="profile" element={<Profile role="Court owner" />} />
        </Route>

        <Route path="/staff" element={<DashboardLayout role="staff" />}>
          <Route path="dashboard" element={<StaffDashboard />} />
          <Route path="check-ins" element={<StaffCheckIns />} />
          <Route path="schedule" element={<StaffSchedule />} />
          <Route path="members" element={<StaffMembers />} />
          <Route path="reports" element={<StaffReports />} />
          <Route path="settings" element={<RoleSection title="Settings" />} />
          <Route path="profile" element={<Profile role="Staff" />} />
        </Route>
        <Route path="/organizer" element={<ProtectedRoute require="organizer"><DashboardLayout role="organizer" /></ProtectedRoute>}>
          <Route path="dashboard" element={<OrganizerDashboard />} />
          <Route path="tournaments" element={<OrganizerTournaments />} />
          <Route path="registrations" element={<OrganizerRegistrations />} />
          <Route path="brackets" element={<OrganizerBrackets />} />
          <Route path="matches" element={<OrganizerMatches />} />
          <Route path="players" element={<OrganizerPlayers />} />
          <Route path="earnings" element={<OrganizerEarnings />} />
          <Route path="reports" element={<OrganizerReports />} />
          <Route path="settings" element={<RoleSection title="Settings" />} />
          <Route path="profile" element={<Profile role="Organizer" />} />
        </Route>

        <Route path="/player" element={<DashboardLayout role="player" />}>
          <Route path="dashboard" element={<PlayerDashboard />} />
          <Route path="book" element={<PlayerBookCourts />} />
          <Route path="bookings" element={<PlayerMyBookings />} />
          <Route path="tournaments" element={<PlayerTournaments />} />
          <Route path="organizer" element={<PlayerOrganizer />} />
          <Route path="live" element={<PlayerLiveScores />} />
          <Route path="rankings" element={<PlayerRankings />} />
          <Route path="reviews" element={<PlayerReviews />} />
          <Route path="settings" element={<RoleSection title="Settings" />} />
          <Route path="profile" element={<Profile role="Player" />} />
        </Route>

        {/* Catch-all: unknown URLs land back on the landing page */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
```
