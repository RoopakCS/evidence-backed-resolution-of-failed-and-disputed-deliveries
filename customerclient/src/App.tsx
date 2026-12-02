import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { loadAuthSession, revokeAuthSession, setSessionChangeListener } from './api/authApi';
import { AuthLayout } from './components/AuthLayout';
import { LoginPage } from './pages/LoginPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import { PublicTrackingPage } from './pages/PublicTrackingPage';
import { ShipmentDetailsPage } from './pages/ShipmentDetailsPage';
import { ShipmentFormPage } from './pages/ShipmentFormPage';
import { ShipmentsPage } from './pages/ShipmentsPage';
import type { LoginResponse } from './types/auth';
import loginHero from './assets/login-hero.webp';
import registerHero from './assets/register-hero.webp';

function App() {
  const [session, setSession] = useState<LoginResponse | null>(() => loadAuthSession());

  useEffect(() => {
    setSessionChangeListener(setSession);
    return () => setSessionChangeListener(null);
  }, []);

  const handleSignOut = async () => {
    await revokeAuthSession();
  };

  return (
    <Routes>
      <Route
        path="/login"
        element={
          session ? (
            <Navigate to="/profile" replace />
          ) : (
            <AuthLayout heroImage={loginHero}>
              <LoginPage onSuccess={setSession} />
            </AuthLayout>
          )
        }
      />
      <Route
        path="/register"
        element={
          session ? (
            <Navigate to="/profile" replace />
          ) : (
            <AuthLayout heroImage={registerHero}>
              <RegisterPage onSuccess={setSession} />
            </AuthLayout>
          )
        }
      />
      <Route path="/track" element={<PublicTrackingPage session={session} onSignOut={handleSignOut} />} />
      <Route
        path="/profile"
        element={
          session ? (
            <ProfilePage session={session} onSignOut={handleSignOut} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route
        path="/shipments/new"
        element={
          session ? (
            <ShipmentFormPage session={session} onSignOut={handleSignOut} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route
        path="/shipments/:shipmentId/edit"
        element={
          session ? (
            <ShipmentFormPage session={session} onSignOut={handleSignOut} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route
        path="/shipments/:shipmentId"
        element={
          session ? (
            <ShipmentDetailsPage session={session} onSignOut={handleSignOut} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route
        path="/shipments"
        element={
          session ? (
            <ShipmentsPage session={session} onSignOut={handleSignOut} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route path="/" element={<Navigate to={session ? '/profile' : '/login'} replace />} />
      <Route path="*" element={<Navigate to={session ? '/profile' : '/login'} replace />} />
    </Routes>
  );
}

export default App;
