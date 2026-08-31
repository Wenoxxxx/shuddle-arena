import { BrowserRouter, Routes, Route } from 'react-router-dom';
import LandingLayouts from './layouts/LandingLayouts';
import Home from './pages/landing/Home';
import Login from './pages/auth/Login';
import SignUp from './pages/auth/SignUp';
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
      </Routes>
    </BrowserRouter>
  );
}

export default App;
