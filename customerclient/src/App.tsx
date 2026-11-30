import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { loadAuthSession, revokeAuthSession, setSessionChangeListener } from './api/authApi';
import { AuthLayout } from './components/AuthLayout';
import { LoginPage } from './pages/LoginPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import type { LoginResponse } from './types/auth';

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
            <AuthLayout>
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
            <AuthLayout>
              <RegisterPage onSuccess={setSession} />
            </AuthLayout>
          )
        }
      />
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
      <Route path="/" element={<Navigate to={session ? '/profile' : '/login'} replace />} />
      <Route path="*" element={<Navigate to={session ? '/profile' : '/login'} replace />} />
    </Routes>
  );
}

export default App;
