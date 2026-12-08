import { DriverApplication } from '@/components/driver-application'
import { DriverAccount } from '@/components/driver-account'
import { useCallback, useEffect, useState } from 'react'
import {
  clearDriverSession,
  DriverApiError,
  getDriverAssignments,
  loadDriverSession,
  logoutDriver,
  type DriverAssignment,
  type DriverSession,
} from '@/api/driverApi'
import { DriverAssignments } from '@/components/driver-assignments'
import { DriverLogin } from '@/components/driver-login'

function App() {
  const [session, setSession] = useState<DriverSession | null>(loadDriverSession)
  const [assignments, setAssignments] = useState<DriverAssignment[]>([])
  const [isLoading, setIsLoading] = useState(() => Boolean(loadDriverSession()))
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loginNotice, setLoginNotice] = useState<string | null>(null)
  const [refreshVersion, setRefreshVersion] = useState(0)

  const handleSessionExpired = useCallback(() => {
    clearDriverSession()
    setSession(null)
    setAssignments([])
    setIsLoading(false)
    setLoginNotice('Your session expired. Sign in again to continue.')
  }, [])

  useEffect(() => {
    if (!session) return

    const controller = new AbortController()

    getDriverAssignments(controller.signal)
      .then((result) => {
        setAssignments(result)
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return

        if (
          (error instanceof DriverApiError && error.statusCode === 401) ||
          !loadDriverSession()
        ) {
          handleSessionExpired()
          return
        }

        setLoadError(
          error instanceof DriverApiError
            ? error.message
            : 'Unable to load assigned deliveries. Please try again.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false)
        }
      })

    return () => controller.abort()
  }, [handleSessionExpired, session, refreshVersion])

  function handleLogin(nextSession: DriverSession) {
    setSession(nextSession)
    setAssignments([])
    setIsLoading(true)
    setLoadError(null)
    setLoginNotice(null)
  }

  async function handleLogout() {
    setSession(null)
    setAssignments([])
    setIsLoading(false)
    setLoadError(null)

    try {
      await logoutDriver()
      setLoginNotice(null)
    } catch (error) {
      setLoginNotice(
        error instanceof DriverApiError
          ? `You are signed out on this device, but the server could not revoke the refresh token: ${error.message}`
          : 'You are signed out on this device, but the server did not confirm token revocation.',
      )
    }
  }

  function handleRefresh() {
    setIsLoading(true)
    setLoadError(null)
    setRefreshVersion((version) => version + 1)
  }

  if (window.location.pathname.replace(/\/$/, '') === `${import.meta.env.BASE_URL}apply`) return <DriverApplication />

  if (window.location.pathname.replace(/\/$/, '') === `${import.meta.env.BASE_URL}account`) return <DriverAccount />

  if (!session) {
    return <DriverLogin notice={loginNotice} onLogin={handleLogin} />
  }

  return (
    <DriverAssignments
      assignments={assignments}
      session={session}
      error={loadError}
      isLoading={isLoading}
      onLogout={handleLogout}
      onRefresh={handleRefresh}
      onSessionExpired={handleSessionExpired}
    />
  )
}

export default App
