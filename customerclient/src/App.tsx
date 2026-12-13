import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { loadAuthSession, restoreAuthSession, revokeAuthSession, setSessionChangeListener, subscribeToAuthStorage } from './api/authApi';
import { AuthLayout } from './components/AuthLayout';
import { PortalHeader } from './components/PortalHeader';
import type { LoginResponse } from './types/auth';
import loginHero from './assets/Package Delivery Tracking Journey.png';
import { Button } from './components/ui/button';
import { Alert } from './components/ui/alert';
import { ConversationLoading, WorkspaceLoading } from './components/loading-states';

const AIAssistantPage = lazy(() => import('./pages/AIAssistantPage').then((module) => ({ default: module.AIAssistantPage })));
const LandingPage = lazy(() => import('./pages/LandingPage').then((module) => ({ default: module.LandingPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((module) => ({ default: module.LoginPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((module) => ({ default: module.ProfilePage })));
const PublicTrackingPage = lazy(() => import('./pages/PublicTrackingPage').then((module) => ({ default: module.PublicTrackingPage })));
const RegisterPage = lazy(() => import('./pages/RegisterPage').then((module) => ({ default: module.RegisterPage })));
const ShareClaimPage = lazy(() => import('./pages/ShareClaimPage').then((module) => ({ default: module.ShareClaimPage })));
const ShipmentDetailsPage = lazy(() => import('./pages/ShipmentDetailsPage').then((module) => ({ default: module.ShipmentDetailsPage })));
const ShipmentFormPage = lazy(() => import('./pages/ShipmentFormPage').then((module) => ({ default: module.ShipmentFormPage })));
const ShipmentsPage = lazy(() => import('./pages/ShipmentsPage').then((module) => ({ default: module.ShipmentsPage })));

function ShipmentReadOnlyRedirect() {
  const { shipmentId } = useParams();
  return <Navigate to={`/shipments/${encodeURIComponent(shipmentId ?? '')}`} replace />;
}

function App() {
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const claimToken = searchParams.get('claimToken')?.trim() ?? '';
  const postAuthPath = claimToken ? `/share/${encodeURIComponent(claimToken)}` : '/profile';
  const isPublicRoute = pathname === '/track' || pathname === '/' || pathname.startsWith('/share/');
  const [session, setSession] = useState<LoginResponse | null>(null);
  const [authState, setAuthState] = useState<'restoring' | 'ready' | 'error'>('restoring');
  const [restoreError, setRestoreError] = useState('');
  const [restoreAttempt, setRestoreAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setSessionChangeListener((next) => {
      if (active) { setSession(next); setAuthState('ready'); }
    });
    const unsubscribe = subscribeToAuthStorage();
    void restoreAuthSession().then(() => {
      if (!active) return;
      setSession(loadAuthSession());
      setAuthState('ready');
    }).catch((error: unknown) => {
      if (!active) return;
      if (!loadAuthSession()) { setSession(null); setAuthState('ready'); return; }
      setRestoreError(error instanceof Error ? error.message : 'Unable to restore your session. Please try again.');
      setAuthState('error');
    });
    return () => { active = false; unsubscribe(); setSessionChangeListener(null); };
  }, [restoreAttempt]);

  const handleSignOut = async () => {
    await revokeAuthSession();
  };

  if (authState === 'restoring' && !isPublicRoute) return <WorkspaceLoading />;
  if (authState === 'error' && !isPublicRoute) return (
    <main className="grid min-h-svh place-items-center bg-page-background p-docket-lg">
      <Alert className="flex max-w-md flex-col gap-docket-md">
        <p>{restoreError}</p>
        <Button onClick={() => { setAuthState('restoring'); setRestoreAttempt((attempt) => attempt + 1); }}>Retry</Button>
        <Button variant="outline" onClick={() => { void revokeAuthSession(); setSession(null); setAuthState('ready'); }}>Sign out</Button>
      </Alert>
    </main>
  );
  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <Routes>
      <Route
        path="/login"
        element={
          session ? (
            <Navigate to={postAuthPath} replace />
          ) : (
            <AuthLayout heroImage={loginHero} login>
              <LoginPage onSuccess={setSession} />
            </AuthLayout>
          )
        }
      />
      <Route
        path="/register"
        element={
          session ? (
            <Navigate to={postAuthPath} replace />
          ) : (
            <AuthLayout heroImage={loginHero} registration>
              <RegisterPage onSuccess={setSession} />
            </AuthLayout>
          )
        }
      />
      <Route path="/track" element={<PublicTrackingPage session={session} onSignOut={handleSignOut} />} />
      <Route path="/share/:token" element={<ShareClaimPage session={session} onSignOut={handleSignOut} />} />
      <Route element={session ? <Outlet /> : <Navigate to="/login" replace />}>
        <Route path="/assistant" element={session && (
          <Suspense fallback={<div className="flex min-h-svh flex-col bg-page-background portal-shell"><PortalHeader session={session} activePage="assistant" onSignOut={handleSignOut} /><main className="flex flex-1 flex-col"><ConversationLoading /></main></div>}>
            <AIAssistantPage key={session.user.id} session={session} onSignOut={handleSignOut} />
          </Suspense>
        )} />
        <Route path="/profile" element={session && <ProfilePage session={session} onSignOut={handleSignOut} />} />
        <Route path="/shipments/new" element={session && <ShipmentFormPage session={session} onSignOut={handleSignOut} />} />
        <Route path="/shipments/:shipmentId/edit" element={<ShipmentReadOnlyRedirect />} />
        <Route path="/shipments/:shipmentId" element={session && <ShipmentDetailsPage session={session} onSignOut={handleSignOut} />} />
        <Route path="/shipments" element={session && <ShipmentsPage session={session} onSignOut={handleSignOut} />} />
      </Route>
      <Route path="/" element={<LandingPage />} />
      <Route path="*" element={<Navigate to={session ? '/profile' : '/login'} replace />} />
    </Routes>
    </Suspense>
  );
}

export default App;
