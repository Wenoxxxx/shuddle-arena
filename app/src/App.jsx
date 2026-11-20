import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider } from './app/auth';
import ProtectedRoute from './components/shared/ProtectedRoute';
import LandingLayouts from './layouts/LandingLayouts';
import DashboardLayout from './layouts/DashboardLayout';
import Home from './pages/landing/Home';
import GuestTournaments from './pages/landing/GuestTournaments';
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
import StaffSchedule from './pages/staff/Schedule';
import StaffCourts from './pages/staff/Courts';
import StaffMembers from './pages/staff/Members';
import StaffReports from './pages/staff/Reports';
import OrganizerDashboard from './pages/tournament-organizer/Dashboard';
import OrganizerTournaments from './pages/tournament-organizer/Tournaments';
import OrganizerRegistrations from './pages/tournament-organizer/Registrations';
import OrganizerRegistrationReview from './pages/tournament-organizer/RegistrationReview';
import OrganizerPayments from './pages/tournament-organizer/Payments';
import OrganizerPaymentReview from './pages/tournament-organizer/PaymentReview';
import OrganizerBrackets from './pages/tournament-organizer/Brackets';
import OrganizerMatches from './pages/tournament-organizer/Matches';
import OrganizerSchedule from './pages/tournament-organizer/Schedule';
import OrganizerPlayers from './pages/tournament-organizer/Players';
import OrganizerReports from './pages/tournament-organizer/Reports';
import OrganizerSettings from './pages/tournament-organizer/Settings';
import PlayerDashboard from './pages/player/Dashboard';
import PlayerBookCourts from './pages/player/BookCourts';
import PlayerMyBookings from './pages/player/MyBookings';
import PlayerTournaments, { PlayerTournamentDetail } from './pages/player/Tournaments';
import PlayerEntries from './pages/player/Entries';
import PlayerInvite from './pages/player/Invite';
import PlayerPayment from './pages/player/Payment';
import PlayerRecovery from './pages/player/Recovery';
import RecoveryObjection from './pages/auth/RecoveryObjection';
import PlayerOfficialPlayers from './pages/player/OfficialPlayers';
import PlayerTournamentDraw from './pages/player/TournamentDraw';
import PlayerOrganizer from './pages/player/Organizer';
import PlayerLiveScores from './pages/player/LiveScores';
import PlayerUmpire from './pages/player/Umpire';
import PlayerMyMatches from './pages/player/MyMatches';
import PlayerTournamentSchedule from './pages/player/TournamentSchedule';
import PlayerHistory from './pages/player/History';
import PlayerHistoryDetail from './pages/player/HistoryDetail';
import PlayerProfilePublic from './pages/player/PlayerProfile';
import PlayerReviews from './pages/player/Reviews';
import PlayerPickleballRules from './pages/player/PickleballRules';
import RoleSection from './pages/views/RoleSection';
import Profile from './pages/views/Profile';
import SuperadminUsers from './pages/superadmin/Users';
import SuperadminStaff from './pages/superadmin/Staff';
import SuperadminDisputes from './pages/superadmin/Disputes';
import SuperadminCourts from './pages/superadmin/Courts';
import SuperadminTournaments from './pages/superadmin/Tournaments';
import SuperadminReports from './pages/superadmin/Reports';
import SuperadminAudit from './pages/superadmin/Audit';
import SuperadminRecovery from './pages/superadmin/Recovery';
import SuperadminSettings from './pages/superadmin/Settings';
import SuperadminVerifications from './pages/superadmin/Verifications';
import './App.css'; // Global fonts

function App() {
  return (
    <AuthProvider>
    <Toaster richColors position="top-right" closeButton />
    <BrowserRouter>
      <Routes>
        {/* Landing (with header/footer) */}
        <Route path="/" element={<LandingLayouts />}>
          <Route index element={<Home />} />
          {/* Guest, view-only tournament pages; no sign-in. */}
          <Route path="tournaments/:sport" element={<GuestTournaments />} />
        </Route>

        {/* Auth (standalone, no header/footer) */}
        <Route path="/auth/login" element={<Login />} />
        <Route path="/auth/signup" element={<SignUp />} />
        <Route path="/auth/forgot-password" element={<ForgotPassword />} />
        <Route path="/auth/reset-password" element={<ResetPassword />} />
        <Route path="/auth/recovery/objection/:id" element={<RecoveryObjection />} />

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
          <Route path="verifications" element={<SuperadminVerifications />} />
          <Route path="recovery" element={<SuperadminRecovery />} />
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
          <Route path="schedule" element={<StaffSchedule />} />
          <Route path="courts" element={<StaffCourts />} />
          <Route path="members" element={<StaffMembers />} />
          <Route path="reports" element={<StaffReports />} />
          <Route path="settings" element={<RoleSection title="Settings" />} />
          <Route path="profile" element={<Profile role="Staff" />} />
        </Route>
        <Route path="/organizer" element={<ProtectedRoute require="organizer"><DashboardLayout role="organizer" /></ProtectedRoute>}>
          <Route path="dashboard" element={<OrganizerDashboard />} />
          <Route path="tournaments" element={<OrganizerTournaments />} />
          <Route path="registrations" element={<OrganizerRegistrations />} />
        <Route path="registrations/:id" element={<OrganizerRegistrationReview />} />
        <Route path="payments" element={<OrganizerPayments />} />
        <Route path="payments/:paymentId" element={<OrganizerPaymentReview />} />
          <Route path="brackets" element={<OrganizerBrackets />} />
          <Route path="matches" element={<OrganizerMatches />} />
          <Route path="schedule" element={<OrganizerSchedule />} />
          <Route path="players" element={<OrganizerPlayers />} />
          <Route path="earnings" element={<Navigate to="/organizer/reports" replace />} />
          <Route path="reports" element={<OrganizerReports />} />
          <Route path="settings" element={<OrganizerSettings />} />
          <Route path="profile" element={<Profile role="Organizer" />} />
        </Route>

        <Route path="/player" element={<DashboardLayout role="player" />}>
          <Route path="dashboard" element={<PlayerDashboard />} />
          <Route path="book" element={<PlayerBookCourts />} />
          <Route path="bookings" element={<PlayerMyBookings />} />
          <Route path="tournaments" element={<PlayerTournaments />} />
          <Route path="tournaments/:id" element={<PlayerTournamentDetail />} />
          <Route path="entries" element={<PlayerEntries />} />
        <Route path="entries/:id/payment" element={<PlayerPayment />} />
          <Route path="invite/:entryId" element={<PlayerInvite />} />
          <Route path="tournaments/:id/players" element={<PlayerOfficialPlayers />} />
          <Route path="tournaments/:id/draw" element={<PlayerTournamentDraw />} />
          <Route path="tournaments/:id/schedule" element={<PlayerTournamentSchedule />} />
          <Route path="matches" element={<PlayerMyMatches />} />
          <Route path="recovery" element={<PlayerRecovery />} />
          <Route path="organizer" element={<PlayerOrganizer />} />
          <Route path="live" element={<PlayerLiveScores />} />
          <Route path="umpire" element={<PlayerUmpire />} />
          <Route path="pickleball-rules" element={<PlayerPickleballRules />} />
          <Route path="history" element={<PlayerHistory />} />
          <Route path="history/:id" element={<PlayerHistoryDetail />} />
          <Route path="players/:id" element={<PlayerProfilePublic />} />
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
