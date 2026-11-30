import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { clearAuthSession, loadAuthSession } from './api/authApi';
import { AuthLayout } from './components/AuthLayout';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import type { LoginResponse } from './types/auth';

function App() {
  const [session, setSession] = useState<LoginResponse | null>(() => loadAuthSession());

  const handleSignOut = () => {
    clearAuthSession();
    setSession(null);
  };

  return (
    <AuthLayout session={session} onSignOut={handleSignOut}>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<LoginPage onSuccess={setSession} />} />
        <Route path="/register" element={<RegisterPage onSuccess={setSession} />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </AuthLayout>
  );
}

export default App;
