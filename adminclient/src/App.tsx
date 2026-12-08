import { Suspense, lazy, useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import {
  ApiError,
  clearAdminSession,
  getAdminJson,
  getAdminSession,
  mutateAdminJson,
  revokeAdminSession,
  type DriverAssignment,
  type ShipmentDetail,
} from '@/api/admin-api'
import { canAssign, loadDispatch, newActionKey, type DispatchRecord } from '@/api/dispatch-api'
import { listTickets, type Ticket } from '@/api/ticket-api'
import { AdminLogin } from '@/components/admin-login'
import { AdminShell, type AdminViewId } from '@/components/admin-shell'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

const AccountProfileView = lazy(() =>
  import('@/components/account-profile-view').then((m) => ({ default: m.AccountProfileView })),
)
const DispatchWorkspace = lazy(() =>
  import('@/components/dispatch-workspace').then((m) => ({ default: m.DispatchWorkspace })),
)
const DriversView = lazy(() =>
  import('@/components/drivers-view').then((m) => ({ default: m.DriversView })),
)
const ExceptionRulesPanel = lazy(() =>
  import('@/components/exception-rules-panel').then((m) => ({ default: m.ExceptionRulesPanel })),
)
const HubReturnsView = lazy(() =>
  import('@/components/hub-returns-view').then((m) => ({ default: m.HubReturnsView })),
)
const OperationsOverview = lazy(() =>
  import('@/components/operations-overview').then((m) => ({ default: m.OperationsOverview })),
)
const PublicTrackingLookup = lazy(() =>
  import('@/components/public-tracking-lookup').then((m) => ({ default: m.PublicTrackingLookup })),
)
const ShipmentWorkspaceView = lazy(() =>
  import('@/components/shipment-workspace-view').then((m) => ({
    default: m.ShipmentWorkspaceView,
  })),
)
const TicketWorkspace = lazy(() =>
  import('@/components/ticket-workspace').then((m) => ({ default: m.TicketWorkspace })),
)

const ROUTE_FALLBACK = (
  <div className="flex min-h-[240px] items-center justify-center gap-2 text-sm text-muted-foreground">
    <Spinner className="size-4" />
    <span>Loading workspace…</span>
  </div>
)

const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Request failed. Please retry.'

type DispatchData = Awaited<ReturnType<typeof loadDispatch>>

const EMPTY_DISPATCH: DispatchData = {
  shipments: [],
  drivers: [],
  driverAccounts: [],
  dispatch: [],
}

const VIEW_PATHS: Record<AdminViewId, string> = {
  overview: '/overview',
  dispatch: '/dispatch',
  'hub-returns': '/hub-returns',
  drivers: '/drivers',
  tickets: '/tickets',
  rules: '/rules',
  tracking: '/tracking',
  account: '/account',
}

function viewFromPath(pathname: string): AdminViewId | undefined {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  if (normalized.startsWith('/shipments/')) return 'dispatch'
  const entry = (Object.entries(VIEW_PATHS) as [AdminViewId, string][]).find(
    ([, path]) => path === normalized,
  )
  return entry?.[0]
}

export default function App() {
  const location = useLocation()
  const navigate = useNavigate()
  const [session, setSession] = useState(getAdminSession)
  const [notice, setNotice] = useState('')

  const [data, setData] = useState<DispatchData>(EMPTY_DISPATCH)
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [loading, setLoading] = useState(false)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const [search, setSearch] = useState('')
  const [onlyReady, setOnlyReady] = useState(true)
  const [shipmentId, setShipmentId] = useState('')
  const [loadedDetail, setDetail] = useState<ShipmentDetail>()
  const detail = loadedDetail?.id === shipmentId ? loadedDetail : undefined
  const [detailError, setDetailError] = useState('')
  const [driverId, setDriverId] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))

  const actionLock = useRef(false)
  const keys = useRef(new Map<string, string>())
  const loadVersion = useRef(0)

  const keyFor = (fingerprint: string) => {
    let key = keys.current.get(fingerprint)
    if (!key) {
      key = newActionKey()
      keys.current.set(fingerprint, key)
    }
    return key
  }

  const fail = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.statusCode === 401) {
      clearAdminSession()
      setSession(null)
      setNotice('Your session expired. Sign in again.')
    } else {
      const msg = message(err)
      setError(msg)
      toast.error(msg)
    }
  }, [])

  const refresh = useCallback(async () => {
    if (!session) return
    const version = ++loadVersion.current
    if (session.user.role === 'SupportAgent') {
      try {
        const ticketPage = await listTickets(1, 20)
        if (version === loadVersion.current) setTickets(ticketPage.items)
      } catch (err) {
        if (version === loadVersion.current) fail(err)
      }
      return
    }

    setLoading(true)
    setReady(false)
    setError('')
    try {
      const [next, ticketPage] = await Promise.all([
        loadDispatch(),
        listTickets(1, 20).catch(() => ({ items: [] as Ticket[], totalPages: 0 })),
      ])
      if (version === loadVersion.current) {
        setData(next)
        setTickets(ticketPage.items)
        setReady(true)
      }
    } catch (err) {
      if (version === loadVersion.current) fail(err)
    } finally {
      if (version === loadVersion.current) setLoading(false)
    }
  }, [session, fail])

  const invalidateLoads = useCallback(() => {
    loadVersion.current++
  }, [])

  useEffect(() => {
    let current = true
    queueMicrotask(() => {
      if (current) void refresh()
    })
    return () => {
      current = false
      invalidateLoads()
    }
  }, [refresh, invalidateLoads])

  useEffect(() => {
    let current = true
    queueMicrotask(() => {
      if (!current) return
      setDetail(undefined)
      setDetailError('')
      if (!shipmentId || !session) return
      getAdminJson<ShipmentDetail>('/api/shipments/' + encodeURIComponent(shipmentId))
        .then((value) => {
          if (current) setDetail(value)
        })
        .catch((err) => {
          if (current) {
            setDetailError(message(err))
            fail(err)
          }
        })
    })
    return () => {
      current = false
    }
  }, [shipmentId, session, data, fail])

  const dispatchByShipment = new Map(data.dispatch.map((item) => [item.shipmentId, item]))
  const available = data.shipments.filter((shipment) =>
    canAssign(shipment, dispatchByShipment.get(shipment.id)),
  )
  const visible = data.shipments.filter(
    (shipment) =>
      (!onlyReady || canAssign(shipment, dispatchByShipment.get(shipment.id))) &&
      (shipment.trackingNumber + ' ' + shipment.recipientName + ' ' + shipment.city)
        .toLowerCase()
        .includes(search.toLowerCase()),
  )
  const selected = data.shipments.find((item) => item.id === shipmentId)
  const worker = data.drivers.find((item) => item.id === driverId)
  const assignable =
    selected && canAssign(selected, dispatchByShipment.get(selected.id))
  const hubReturns = data.dispatch.filter(
    (item) => item.stage === 'AwaitingReturn' || item.stage === 'ReturnedToHub',
  )
  const pendingDriversCount = data.driverAccounts.filter(
    (account) => !account.profile || account.profile.verificationStatus !== 'Verified',
  ).length
  const openTicketsCount = tickets.filter(
    (t) => t.status !== 'Resolved' && t.status !== 'Closed',
  ).length

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (actionLock.current || !ready || !detail || !worker || !assignable || !date) return
    actionLock.current = true
    setBusy(true)
    setError('')
    const fingerprint = JSON.stringify({ shipmentId: detail.id, driverId, date })
    try {
      // Recheck availability immediately before creating work, including long-open pages.
      const current = await getAdminJson<{
        verificationStatus: string
        availabilityStatus: string
      }>('/api/drivers/' + encodeURIComponent(driverId))
      if (
        current.verificationStatus !== 'Verified' ||
        current.availabilityStatus !== 'Available'
      ) {
        throw new Error(
          'This driver is no longer available and verified. Refresh and choose another driver.',
        )
      }
      const body = {
        shipmentId: detail.id,
        driverId,
        customerId: detail.customerId,
        trackingNumber: detail.trackingNumber,
        recipientName: detail.recipientName,
        recipientPhone: detail.recipientPhone,
        addressLine1: detail.addressLine1,
        addressLine2: detail.addressLine2,
        city: detail.city,
        state: detail.state,
        postalCode: detail.postalCode,
        country: detail.country,
        latitude: detail.latitude,
        longitude: detail.longitude,
        scheduledDate: date + 'T00:00:00Z',
        idempotencyKey: keyFor(fingerprint),
      }
      await mutateAdminJson<DriverAssignment>('/api/driver/assignments', 'POST', body)
      keys.current.delete(fingerprint)
      toast.success(
        'Assigned ' +
          detail.trackingNumber +
          ' to ' +
          worker.firstName +
          ' ' +
          worker.lastName +
          '.',
      )
      setShipmentId('')
      await refresh()
    } catch (err) {
      fail(err)
    } finally {
      actionLock.current = false
      setBusy(false)
    }
  }

  async function hubAction(record: DispatchRecord) {
    if (actionLock.current || !ready) return
    actionLock.current = true
    setBusy(true)
    setError('')
    const action =
      record.stage === 'AwaitingReturn' ? 'confirm-return' : 'ready-for-reassignment'
    const fingerprint =
      record.shipmentId + ':' + record.latestAssignmentId + ':' + action
    try {
      await mutateAdminJson(
        '/api/dispatch/shipments/' + record.shipmentId + '/' + action,
        'POST',
        { assignmentId: record.latestAssignmentId, idempotencyKey: keyFor(fingerprint) },
      )
      keys.current.delete(fingerprint)
      toast.success(
        record.trackingNumber +
          (action === 'confirm-return'
            ? ' received at hub.'
            : ' is ready for a new assignment.'),
      )
      await refresh()
    } catch (err) {
      fail(err)
    } finally {
      actionLock.current = false
      setBusy(false)
    }
  }

  async function verifyDriver(userId: string) {
    if (actionLock.current || busy || !ready) return
    actionLock.current = true
    setBusy(true)
    setError('')
    try {
      await mutateAdminJson(
        '/api/drivers/' + encodeURIComponent(userId) + '/verify',
        'PUT',
        { verificationStatus: 'Verified' },
      )
      toast.success(
        'Driver verified. They can now set themselves Available in the Driver app.',
      )
      await refresh()
    } catch (err) {
      fail(err)
    } finally {
      actionLock.current = false
      setBusy(false)
    }
  }

  async function signOut() {
    if (busy) return
    loadVersion.current++
    const warning = await revokeAdminSession()
    setSession(null)
    setShipmentId('')
    setDriverId('')
    setData(EMPTY_DISPATCH)
    setTickets([])
    keys.current.clear()
    setNotice(warning ?? '')
  }

  if (!session) {
    return (
      <AdminLogin
        notice={notice}
        onLogin={(value) => {
          setNotice('')
          setSession(value)
          navigate(
            value.user.role === 'SupportAgent' ? '/tickets' : '/overview',
            { replace: true },
          )
        }}
      />
    )
  }

  const isSupportAgent = session.user.role === 'SupportAgent'
  const defaultView: AdminViewId = isSupportAgent ? 'tickets' : 'overview'
  const defaultPath = VIEW_PATHS[defaultView]
  const routeView = viewFromPath(location.pathname) ?? defaultView
  const effectiveView: AdminViewId =
    isSupportAgent && routeView !== 'tickets' && routeView !== 'tracking' && routeView !== 'account'
      ? 'tickets'
      : routeView

  const navigateToView = (view: AdminViewId) => {
    setError('')
    navigate(VIEW_PATHS[view])
  }

  return (
    <AdminShell
      user={session.user}
      activeView={effectiveView}
      onSelectView={navigateToView}
      onSignOut={() => void signOut()}
      busy={busy}
      counts={{
        readyShipments: available.length,
        hubReturns: hubReturns.length,
        pendingDrivers: pendingDriversCount,
        openTickets: openTicketsCount,
      }}
    >
      {error && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Action failed</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-docket-sm">
            <span>{error}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || busy}
              onClick={() => void refresh()}
            >
              Retry refresh
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <Suspense fallback={ROUTE_FALLBACK}>
        <Routes>
        <Route path="/" element={<Navigate to={defaultPath} replace />} />
        <Route
          path="/overview"
          element={
            isSupportAgent ? (
              <Navigate to="/tickets" replace />
            ) : (
              <OperationsOverview
                shipments={data.shipments}
                dispatch={data.dispatch}
                availableCount={available.length}
                hubReturnsCount={hubReturns.length}
                availableDriversCount={data.drivers.length}
                driverAccounts={data.driverAccounts}
                tickets={tickets}
                loading={loading}
                onNavigate={navigateToView}
              />
            )
          }
        />
        <Route
          path="/dispatch"
          element={
            isSupportAgent ? (
              <Navigate to="/tickets" replace />
            ) : (
              <DispatchWorkspace
                shipments={data.shipments}
                available={available}
                visible={visible}
                dispatchByShipment={dispatchByShipment}
                drivers={data.drivers}
                search={search}
                onSearchChange={setSearch}
                onlyReady={onlyReady}
                onOnlyReadyChange={setOnlyReady}
                shipmentId={shipmentId}
                onSelectShipment={(id) => {
                  setShipmentId(id)
                  setError('')
                }}
                selected={selected}
                detail={detail}
                detailError={detailError}
                assignable={assignable}
                driverId={driverId}
                onDriverChange={setDriverId}
                worker={worker}
                date={date}
                onDateChange={setDate}
                ready={ready}
                loading={loading}
                busy={busy}
                onAssign={(event) => void assign(event)}
                onRefresh={refresh}
                onUnauthorized={() => {
                  clearAdminSession()
                  setSession(null)
                  setNotice('Your session expired. Sign in again.')
                }}
              />
            )
          }
        />
        <Route
          path="/shipments/:shipmentId"
          element={
            isSupportAgent ? (
              <Navigate to="/tickets" replace />
            ) : (
              <ShipmentWorkspaceView
                onShipmentChanged={() => void refresh()}
                onUnauthorized={() => {
                  clearAdminSession()
                  setSession(null)
                  setNotice('Your session expired. Sign in again.')
                }}
              />
            )
          }
        />
        <Route
          path="/hub-returns"
          element={
            isSupportAgent ? (
              <Navigate to="/tickets" replace />
            ) : (
              <HubReturnsView
                hubReturns={hubReturns}
                ready={ready}
                busy={busy}
                onHubAction={(record) => void hubAction(record)}
              />
            )
          }
        />
        <Route
          path="/drivers"
          element={
            isSupportAgent ? (
              <Navigate to="/tickets" replace />
            ) : (
              <DriversView
                driverAccounts={data.driverAccounts}
                ready={ready}
                loading={loading}
                busy={busy}
                onBusyChange={(value) => {
                  setBusy(value)
                  if (value) {
                    setError('')
                  }
                }}
                onError={fail}
                onVerifyDriver={(userId) => void verifyDriver(userId)}
                onCreated={async (user) => {
                  toast.success(
                    'Driver account created for ' +
                      user.email +
                      '. An activation email has been queued.',
                  )
                  await refresh()
                }}
              />
            )
          }
        />
        <Route
          path="/tickets"
          element={<TicketWorkspace onTicketsLoaded={setTickets} />}
        />
        <Route
          path="/rules"
          element={
            isSupportAgent ? (
              <Navigate to="/tickets" replace />
            ) : (
              <ExceptionRulesPanel />
            )
          }
        />
        <Route path="/tracking" element={<PublicTrackingLookup />} />
        <Route
          path="/account"
          element={
            <AccountProfileView
              isSupportAgent={isSupportAgent}
              onProfileUpdated={(updated) => {
                setSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        user: {
                          ...prev.user,
                          firstName: updated.firstName,
                          lastName: updated.lastName,
                        },
                      }
                    : prev,
                )
              }}
              onUnauthorized={() => {
                clearAdminSession()
                setSession(null)
                setNotice('Your session expired. Sign in again.')
              }}
            />
          }
        />
        <Route path="*" element={<Navigate to={defaultPath} replace />} />
      </Routes>
      </Suspense>
    </AdminShell>
  )
}
