import { BrowserRouter, Routes, Route } from 'react-router-dom';
import LandingLayouts from './layouts/LandingLayouts';
import DashboardLayout from './layouts/DashboardLayout';
import Home from './pages/landing/Home';
import Login from './pages/auth/Login';
import SignUp from './pages/auth/SignUp';
import SuperadminDashboard from './pages/superadmin/Dashboard';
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
        <Route path="/superadmin" element={<DashboardLayout />}>
          <Route path="dashboard" element={<SuperadminDashboard />} />
          <Route path="users" element={<div className="p-4">Users Page</div>} />
          <Route path="courts" element={<div className="p-4">Courts Page</div>} />
          <Route path="tournaments" element={<div className="p-4">Tournaments Page</div>} />
          <Route path="reports" element={<div className="p-4">Reports Page</div>} />
          <Route path="settings" element={<div className="p-4">Settings Page</div>} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
