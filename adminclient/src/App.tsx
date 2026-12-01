import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock3,
  FileCheck2,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  PackageCheck,
  PackagePlus,
  RefreshCw,
  Search,
  Truck,
  TriangleAlert,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import {
  ApiError,
  clearAdminSession,
  getAdminJson,
  getAdminSession,
  revokeAdminSession,
  type AdminSession,
  type DeliveryAttempt,
  type Shipment,
} from '@/api/admin-api'
import { AdminLogin } from '@/components/admin-login'
import { PublicTrackingLookup } from '@/components/public-tracking-lookup'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { TooltipProvider } from '@/components/ui/tooltip'
import './App.css'

const AdminProfileSheet = lazy(() =>
  import('@/components/admin-profile-sheet').then((module) => ({
    default: module.AdminProfileSheet,
  })),
)
const CreateShipmentSheet = lazy(() =>
  import('@/components/create-shipment-sheet').then((module) => ({
    default: module.CreateShipmentSheet,
  })),
)
const ShipmentWorkspaceSheet = lazy(() =>
  import('@/components/shipment-workspace-sheet').then((module) => ({
    default: module.ShipmentWorkspaceSheet,
  })),
)

const PAGE_SIZE = 20
const ATTENTION_STATUSES = new Set(['deliveryfailed', 'returninitiated'])

const statusOptions = [
  { label: 'Created', value: 'Created' },
  { label: 'Pending', value: 'Pending' },
  { label: 'In transit', value: 'InTransit' },
  { label: 'Out for delivery', value: 'OutForDelivery' },
  { label: 'Delivered', value: 'Delivered' },
  { label: 'Delivery failed', value: 'DeliveryFailed' },
  { label: 'Rescheduled', value: 'Rescheduled' },
  { label: 'Return initiated', value: 'ReturnInitiated' },
  { label: 'Returned', value: 'Returned' },
  { label: 'Cancelled', value: 'Cancelled' },
]

const statusFilterItems = [
  { label: 'All statuses', value: 'all' },
  { label: 'Needs attention', value: 'needs-attention' },
  ...statusOptions,
]

const navItems: { label: string; target: string; icon: LucideIcon }[] = [
  { label: 'Overview', target: 'overview', icon: LayoutDashboard },
  { label: 'Delivery failures', target: 'exceptions', icon: TriangleAlert },
  { label: 'Shipments', target: 'shipments', icon: Truck },
  { label: 'Attempt evidence', target: 'evidence', icon: FileCheck2 },
  { label: 'Status breakdown', target: 'performance', icon: Activity },
]

const statusClassNames: Record<string, string> = {
  delivered: 'status-badge--delivered',
  intransit: 'status-badge--transit',
  outfordelivery: 'status-badge--transit',
  deliveryfailed: 'status-badge--failed',
  returninitiated: 'status-badge--failed',
}

function normalizeStatus(status: string) {
  return status.replace(/[\s_-]/g, '').toLowerCase()
}

function displayStatus(status: string) {
  return statusOptions.find((item) => normalizeStatus(item.value) === normalizeStatus(status))?.label
    ?? status.replace(/([a-z])([A-Z])/g, '$1 $2')
}

function formatDate(value: string) {
  const date = new Date(value)
  if (!value || Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}

function getInitials(user: AdminSession['user']) {
  return `${user.firstName.trim().charAt(0)}${user.lastName.trim().charAt(0)}`.toUpperCase()
    || user.email.charAt(0).toUpperCase()
}

function isUnauthorized(error: unknown): error is ApiError {
  return error instanceof ApiError && error.statusCode === 401
}

async function loadAttempts(shipments: Shipment[]) {
  const results = await Promise.allSettled(
    shipments.map((shipment) =>
      getAdminJson<DeliveryAttempt[]>(`/api/attempts/shipment/${encodeURIComponent(shipment.id)}`),
    ),
  )
  const attemptsByShipment: Record<string, DeliveryAttempt[]> = {}
  let failedRequests = 0

  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      attemptsByShipment[shipments[index].id] = result.value
      return
    }
    if (isUnauthorized(result.reason)) throw result.reason
    failedRequests += 1
  })

  return { attemptsByShipment, failedRequests }
}

function AppSidebar({
  activeSection,
  onNavigate,
  onOpenProfile,
  onSignOut,
  session,
}: {
  activeSection: string
  onNavigate: (target: string) => void
  onOpenProfile: () => void
  onSignOut: () => void
  session: AdminSession
}) {
  const { isMobile, setOpenMobile } = useSidebar()
  const userName = `${session.user.firstName} ${session.user.lastName}`.trim()

  return (
    <Sidebar collapsible="icon" className="docket-sidebar">
      <SidebarHeader className="sidebar-brand">
        <a className="brand-lockup" href="#overview" onClick={() => onNavigate('overview')}>
          <span className="brand-mark" aria-hidden="true"><PackageCheck /></span>
          <span className="brand-copy">
            <span className="brand-name">docket</span>
            <span className="brand-caption">DELIVERY OPERATIONS</span>
          </span>
        </a>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => {
                const Icon = item.icon
                return (
                  <SidebarMenuItem key={item.target}>
                    <SidebarMenuButton
                      isActive={activeSection === item.target}
                      size="lg"
                      tooltip={item.label}
                      render={
                        <a
                          href={`#${item.target}`}
                          onClick={() => {
                            onNavigate(item.target)
                            if (isMobile) setOpenMobile(false)
                          }}
                        />
                      }
                    >
                      <Icon aria-hidden="true" />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

      </SidebarContent>

      <SidebarFooter className="sidebar-footer">
        <div className="sidebar-user">
          <Avatar className="size-9">
            <AvatarFallback>{getInitials(session.user)}</AvatarFallback>
          </Avatar>
          <span className="sidebar-user-copy">
            <span>{userName || session.user.email}</span>
            <span>Administrator</span>
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="signout-button"
            aria-label="Open account profile"
            onClick={onOpenProfile}
          >
            <UserRound data-icon="inline-start" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="signout-button"
            aria-label="Sign out"
            onClick={onSignOut}
          >
            <LogOut data-icon="inline-start" aria-hidden="true" />
          </Button>
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}

function StatusBadge({ status }: { status: string }) {
  const className = statusClassNames[normalizeStatus(status)] ?? 'status-badge--other'
  return (
    <Badge variant="outline" className={`status-badge ${className}`}>
      <span className="status-dot" aria-hidden="true" />
      {displayStatus(status)}
    </Badge>
  )
}

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  tone,
}: {
  label: string
  value: string
  detail: string
  icon: LucideIcon
  tone: 'violet' | 'green' | 'amber' | 'blue'
}) {
  return (
    <Card className="metric-card">
      <CardHeader className="metric-card-header">
        <CardTitle>{label}</CardTitle>
        <span className={`metric-icon metric-icon--${tone}`} aria-hidden="true"><Icon /></span>
      </CardHeader>
      <CardContent className="metric-card-content">
        <div className="metric-value">{value}</div>
        <div className="metric-footer">
          <span className="metric-detail">{detail}</span>
        </div>
      </CardContent>
    </Card>
  )
}

function StatusBreakdown({
  shipments,
  unavailable,
}: {
  shipments: Shipment[]
  unavailable: boolean
}) {
  const groups = [
    {
      label: 'Delivered',
      count: shipments.filter((shipment) => normalizeStatus(shipment.status) === 'delivered').length,
      className: 'distribution-fill--delivered',
    },
    {
      label: 'In transit',
      count: shipments.filter((shipment) =>
        ['intransit', 'outfordelivery'].includes(normalizeStatus(shipment.status)),
      ).length,
      className: 'distribution-fill--transit',
    },
    {
      label: 'Delivery failed',
      count: shipments.filter((shipment) => normalizeStatus(shipment.status) === 'deliveryfailed').length,
      className: 'distribution-fill--failed',
    },
    {
      label: 'Other statuses',
      count: shipments.filter((shipment) =>
        !['delivered', 'intransit', 'outfordelivery', 'deliveryfailed'].includes(
          normalizeStatus(shipment.status),
        ),
      ).length,
      className: 'distribution-fill--other',
    },
  ]

  return (
    <Card className="panel-card performance-card" id="performance">
      <CardHeader className="panel-card-header">
        <div>
          <CardTitle>Shipment status</CardTitle>
          <CardDescription>Distribution across the shipments currently loaded</CardDescription>
        </div>
        <Badge variant="outline" className="period-badge">
          {shipments.length} records
        </Badge>
      </CardHeader>
      <CardContent className="distribution-content">
        {shipments.length === 0 ? (
          <Empty className="distribution-empty">
            <EmptyHeader>
              <EmptyTitle>{unavailable ? 'Shipment data unavailable' : 'No shipment records'}</EmptyTitle>
              <EmptyDescription>
                {unavailable
                  ? 'Refresh the page after the shipment service is available.'
                  : 'Status metrics appear when ShipmentManagementService returns records.'}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="distribution-list">
            {groups.map((group) => (
              <div className="distribution-row" key={group.label}>
                <div className="distribution-label">
                  <span>{group.label}</span>
                  <strong>{group.count}</strong>
                </div>
                <div
                  className="distribution-track"
                  role="img"
                  aria-label={`${group.label}: ${group.count} of ${shipments.length} shipments`}
                >
                  <span
                    className={`distribution-fill ${group.className}`}
                    style={{ width: `${(group.count / shipments.length) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="distribution-footnote">
          Source: ShipmentManagementService · current result set only
        </div>
      </CardContent>
    </Card>
  )
}

function DeliveryFailureQueue({
  shipments,
  attemptsByShipment,
  onReview,
  unavailable,
}: {
  shipments: Shipment[]
  attemptsByShipment: Record<string, DeliveryAttempt[]>
  onReview: (trackingNumber: string) => void
  unavailable: boolean
}) {
  const failures = shipments.filter(
    (shipment) => normalizeStatus(shipment.status) === 'deliveryfailed',
  )

  return (
    <Card className="panel-card queue-card" id="exceptions">
      <CardHeader className="panel-card-header">
        <div>
          <CardTitle>Delivery failures</CardTitle>
          <CardDescription>Shipments marked as failed in the backend</CardDescription>
        </div>
        <Badge variant="outline" className="queue-count">{failures.length} loaded</Badge>
      </CardHeader>
      <CardContent className="queue-content">
        {failures.length === 0 ? (
          <Empty className="queue-empty">
            <EmptyHeader>
              <EmptyTitle>
                {unavailable
                  ? 'Shipment data unavailable'
                  : shipments.length === 0
                    ? 'No shipments loaded'
                    : 'No delivery failures'}
              </EmptyTitle>
              <EmptyDescription>
                {unavailable
                  ? 'Refresh the page after the shipment service is available.'
                  : shipments.length === 0
                    ? 'There are no loaded shipments to review.'
                    : 'No loaded shipment records are marked as failed.'}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            {failures.slice(0, 3).map((shipment) => {
              const attempts = attemptsByShipment[shipment.id]
              const latestAttempt = attempts
                ? [...attempts].sort(
                    (left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt),
                  )[0]
                : undefined
              const evidenceCount = attempts?.reduce(
                (total, attempt) => total + attempt.evidence.length,
                0,
              )
              const detail = attempts === undefined
                ? 'Attempt details unavailable'
                : latestAttempt?.failureReason
                  ? `${displayStatus(latestAttempt.failureReason)} · ${evidenceCount} evidence files`
                  : `${attempts.length} recorded attempts · ${evidenceCount} evidence files`

              return (
                <div className="queue-item" key={shipment.id}>
                  <span className="queue-icon" aria-hidden="true"><TriangleAlert /></span>
                  <div className="queue-item-copy">
                    <div className="queue-title-row">
                      <span className="queue-title">{shipment.trackingNumber}</span>
                      <span className="queue-time">{displayStatus(shipment.status)}</span>
                    </div>
                    <span className="queue-detail">{detail}</span>
                    <span className="queue-meta">
                      <span>{shipment.recipientName}</span>
                      <span className="queue-separator">·</span>
                      <span>{[shipment.city, shipment.state].filter(Boolean).join(', ') || 'No destination'}</span>
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="queue-action"
                    aria-label={`Find ${shipment.trackingNumber} in shipments`}
                    onClick={() => onReview(shipment.trackingNumber)}
                  >
                    <ArrowRight data-icon="inline-start" aria-hidden="true" />
                  </Button>
                </div>
              )
            })}
            <Button
              variant="outline"
              className="queue-view-all"
              onClick={() => onReview('')}
            >
              View loaded failures
              <ArrowRight data-icon="inline-end" />
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function AttemptEvidenceSummary({
  shipments,
  attemptsByShipment,
  unavailable,
}: {
  shipments: Shipment[]
  attemptsByShipment: Record<string, DeliveryAttempt[]>
  unavailable: boolean
}) {
  const attempts = Object.values(attemptsByShipment).flat()
  const failedAttempts = attempts.filter(
    (attempt) => normalizeStatus(attempt.result) === 'failed',
  ).length
  const evidenceCount = attempts.reduce(
    (total, attempt) => total + attempt.evidence.length,
    0,
  )

  const rows = [
    { label: 'Recorded attempts', detail: 'For loaded shipments', value: attempts.length, icon: Clock3 },
    { label: 'Failed attempts', detail: 'From attempt records', value: failedAttempts, icon: TriangleAlert },
    { label: 'Evidence files', detail: 'Attached to those attempts', value: evidenceCount, icon: FileCheck2 },
  ]

  return (
    <Card className="panel-card evidence-card" id="evidence">
      <CardHeader className="panel-card-header">
        <div>
          <CardTitle>Attempt evidence</CardTitle>
          <CardDescription>Records returned by DeliveryAttemptService</CardDescription>
        </div>
        <span className="evidence-summary">
          <span className="evidence-summary-number">{evidenceCount}</span>
          <span>files</span>
        </span>
      </CardHeader>
      <CardContent className="evidence-content">
        {shipments.length === 0 ? (
          <Empty className="queue-empty">
            <EmptyHeader>
              <EmptyTitle>{unavailable ? 'Attempt data unavailable' : 'No shipment data'}</EmptyTitle>
              <EmptyDescription>
                {unavailable
                  ? 'Shipment records must load before their attempt evidence can be requested.'
                  : 'There are no loaded shipments to query for attempts.'}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            {rows.map((row) => {
              const Icon = row.icon
              return (
                <div className="evidence-row" key={row.label}>
                  <span className="evidence-icon" aria-hidden="true"><Icon /></span>
                  <span className="evidence-copy">
                    <span>{row.label}</span>
                    <span>{row.detail}</span>
                  </span>
                  <Badge variant="secondary">{row.value}</Badge>
                </div>
              )
            })}
            <p className="evidence-scope">
              {Object.keys(attemptsByShipment).length} of {shipments.length} loaded shipments queried
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function App() {
  const [session, setSession] = useState<AdminSession | null>(() => getAdminSession())
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [activeSection, setActiveSection] = useState('overview')
  const [shipments, setShipments] = useState<Shipment[]>([])
  const [attemptsByShipment, setAttemptsByShipment] = useState<Record<string, DeliveryAttempt[]>>({})
  const [attemptLoadErrors, setAttemptLoadErrors] = useState(0)
  const [isLoading, setIsLoading] = useState(Boolean(session))
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [pageError, setPageError] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [page, setPage] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [signOutNotice, setSignOutNotice] = useState<string | null>(null)
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null)
  const [isCreateShipmentOpen, setIsCreateShipmentOpen] = useState(false)
  const [isProfileOpen, setIsProfileOpen] = useState(false)

  const handleUnauthorized = useCallback(() => {
    clearAdminSession()
    setSession(null)
    setShipments([])
    setAttemptsByShipment({})
  }, [])

  useEffect(() => {
    if (!session) return

    let cancelled = false
    async function loadFirstPage() {
      setIsLoading(true)
      setPageError(null)
      setShipments([])
      setAttemptsByShipment({})
      setAttemptLoadErrors(0)
      setPage(1)
      setHasMore(false)
      try {
        const pageShipments = await getAdminJson<Shipment[]>(
          `/api/shipments?page=1&pageSize=${PAGE_SIZE}`,
        )
        const attemptResult = await loadAttempts(pageShipments)
        if (cancelled) return
        setShipments(pageShipments)
        setAttemptsByShipment(attemptResult.attemptsByShipment)
        setAttemptLoadErrors(attemptResult.failedRequests)
        setHasMore(pageShipments.length === PAGE_SIZE)
      } catch (error) {
        if (cancelled) return
        if (isUnauthorized(error)) {
          clearAdminSession()
          setSession(null)
        } else {
          setPageError(error instanceof Error ? error.message : 'Unable to load shipment data.')
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    void loadFirstPage()
    return () => {
      cancelled = true
    }
  }, [session, reloadKey])

  const filteredShipments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return shipments.filter((shipment) => {
      const matchesQuery =
        query.length === 0 ||
        [
          shipment.trackingNumber,
          shipment.recipientName,
          shipment.city,
          shipment.state,
          shipment.postalCode,
          shipment.status,
        ].join(' ').toLowerCase().includes(query)
      const normalizedStatus = normalizeStatus(shipment.status)
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'needs-attention'
          ? ATTENTION_STATUSES.has(normalizedStatus)
          : normalizedStatus === normalizeStatus(statusFilter))
      return matchesQuery && matchesStatus
    })
  }, [searchQuery, shipments, statusFilter])

  const deliveredCount = shipments.filter(
    (shipment) => normalizeStatus(shipment.status) === 'delivered',
  ).length
  const inMotionCount = shipments.filter((shipment) =>
    ['intransit', 'outfordelivery'].includes(normalizeStatus(shipment.status)),
  ).length
  const failureCount = shipments.filter(
    (shipment) => normalizeStatus(shipment.status) === 'deliveryfailed',
  ).length
  const userName = `${session?.user.firstName ?? ''} ${session?.user.lastName ?? ''}`.trim()
  const metricsUnavailable = isLoading || (Boolean(pageError) && shipments.length === 0)

  async function handleLoadMore() {
    if (!hasMore || isLoadingMore) return
    setIsLoadingMore(true)
    setPageError(null)
    try {
      const nextPage = page + 1
      const pageShipments = await getAdminJson<Shipment[]>(
        `/api/shipments?page=${nextPage}&pageSize=${PAGE_SIZE}`,
      )
      const attemptResult = await loadAttempts(pageShipments)
      setShipments((current) => [...current, ...pageShipments])
      setAttemptsByShipment((current) => ({ ...current, ...attemptResult.attemptsByShipment }))
      setAttemptLoadErrors((current) => current + attemptResult.failedRequests)
      setPage(nextPage)
      setHasMore(pageShipments.length === PAGE_SIZE)
    } catch (error) {
      if (isUnauthorized(error)) {
        clearAdminSession()
        setSession(null)
      } else {
        setPageError(error instanceof Error ? error.message : 'Unable to load more shipments.')
      }
    } finally {
      setIsLoadingMore(false)
    }
  }

  async function handleSignOut() {
    const revokeError = await revokeAdminSession()
    setSignOutNotice(revokeError)
    setSession(null)
    setShipments([])
    setAttemptsByShipment({})
  }

  function handleReview(trackingNumber: string) {
    setStatusFilter(trackingNumber ? 'all' : 'needs-attention')
    setSearchQuery(trackingNumber)
    setActiveSection('shipments')
    document.getElementById('shipments')?.scrollIntoView({ behavior: 'smooth' })
  }

  if (!session) {
    return (
      <AdminLogin
        onLogin={(nextSession) => {
          setSignOutNotice(null)
          setSession(nextSession)
        }}
        notice={signOutNotice}
      />
    )
  }

  return (
    <TooltipProvider>
      <SidebarProvider className="min-h-svh bg-app-canvas">
        <AppSidebar
          activeSection={activeSection}
          onNavigate={setActiveSection}
          onOpenProfile={() => setIsProfileOpen(true)}
          onSignOut={() => void handleSignOut()}
          session={session}
        />
        <SidebarInset className="dashboard-inset">
          <header className="topbar">
            <div className="topbar-left">
              <SidebarTrigger aria-label="Toggle navigation" />
              <span className="topbar-divider" aria-hidden="true" />
              <span className="topbar-crumb">Operations</span>
              <span className="crumb-slash" aria-hidden="true">/</span>
              <span className="topbar-current">Overview</span>
            </div>
            <div className="topbar-right">
              <Badge variant="outline" className="source-badge">API-backed data</Badge>
              <Button
                variant="ghost"
                className="topbar-account"
                onClick={() => setIsProfileOpen(true)}
              >
                <Avatar className="size-8">
                  <AvatarFallback>{getInitials(session.user)}</AvatarFallback>
                </Avatar>
                <span className="topbar-user-name">{userName || session.user.email}</span>
              </Button>
            </div>
          </header>

          <main className="dashboard-main" id="overview">
            <div className="page-heading">
              <div>
                <p className="eyebrow">LATEST SHIPMENT DATA</p>
                <h1>Operations overview</h1>
                <p className="page-description">
                  Shipment records and delivery evidence from the connected backend services.
                </p>
              </div>
              <div className="page-actions">
                <Button
                  variant="outline"
                  className="action-button"
                  onClick={() => setReloadKey((current) => current + 1)}
                  disabled={isLoading}
                >
                  <RefreshCw data-icon="inline-start" />
                  Refresh data
                </Button>
                <Button
                  className="action-button"
                  onClick={() => setIsCreateShipmentOpen(true)}
                >
                  <PackagePlus data-icon="inline-start" />
                  Create shipment
                </Button>
              </div>
            </div>

            {pageError && (
              <Alert variant="destructive" className="data-alert">
                <TriangleAlert aria-hidden="true" />
                <AlertTitle>Backend data unavailable</AlertTitle>
                <AlertDescription>{pageError}</AlertDescription>
              </Alert>
            )}
            {attemptLoadErrors > 0 && (
              <Alert className="data-alert">
                <TriangleAlert aria-hidden="true" />
                <AlertTitle>Some attempt data could not be loaded</AlertTitle>
                <AlertDescription>
                  Attempt and evidence totals may be partial. Failed requests: {attemptLoadErrors}.
                </AlertDescription>
              </Alert>
            )}

            <section className="metrics-grid" aria-label="Shipment metrics">
              <MetricCard
                label="Shipments loaded"
                value={metricsUnavailable ? '—' : String(shipments.length)}
                detail={`Latest ${PAGE_SIZE} records per page`}
                icon={Truck}
                tone="violet"
              />
              <MetricCard
                label="Delivered"
                value={metricsUnavailable ? '—' : String(deliveredCount)}
                detail="In the loaded result set"
                icon={Check}
                tone="green"
              />
              <MetricCard
                label="In motion"
                value={metricsUnavailable ? '—' : String(inMotionCount)}
                detail="In transit or out for delivery"
                icon={Activity}
                tone="blue"
              />
              <MetricCard
                label="Delivery failures"
                value={metricsUnavailable ? '—' : String(failureCount)}
                detail="Marked failed by shipment service"
                icon={TriangleAlert}
                tone="amber"
              />
            </section>

            <section className="insights-grid" aria-label="Shipment status and delivery evidence">
              <StatusBreakdown
                shipments={shipments}
                unavailable={Boolean(pageError && shipments.length === 0)}
              />
              <div className="queue-stack">
                <DeliveryFailureQueue
                  shipments={shipments}
                  attemptsByShipment={attemptsByShipment}
                  onReview={handleReview}
                  unavailable={Boolean(pageError && shipments.length === 0)}
                />
                <AttemptEvidenceSummary
                  shipments={shipments}
                  attemptsByShipment={attemptsByShipment}
                  unavailable={Boolean(pageError && shipments.length === 0)}
                />
              </div>
            </section>

            <section className="tracking-section" aria-label="Public shipment tracking">
              <PublicTrackingLookup />
            </section>

            <section className="shipments-section" id="shipments">
              <Card className="shipments-card">
                <CardHeader className="shipments-header">
                  <div>
                    <CardTitle>Recent shipments</CardTitle>
                    <CardDescription>
                      Search the shipment records returned by ShipmentManagementService.
                    </CardDescription>
                  </div>
                  <div className="shipment-controls">
                    <div className="shipment-search">
                      <Search aria-hidden="true" />
                      <Input
                        aria-label="Search shipments, recipients, or destinations"
                        placeholder="Search shipments"
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                      />
                    </div>
                    <Select
                      items={statusFilterItems}
                      value={statusFilter}
                      onValueChange={(value) => setStatusFilter(value ?? 'all')}
                    >
                      <SelectTrigger aria-label="Filter shipments by status" className="status-filter">
                        <SelectValue placeholder="All statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {statusFilterItems.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                </CardHeader>
                <CardContent className="shipments-content">
                  <div className="table-scroll">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Shipment</TableHead>
                          <TableHead>Destination</TableHead>
                          <TableHead>Expected delivery</TableHead>
                          <TableHead>Created</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Evidence files</TableHead>
                          <TableHead className="sr-only">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredShipments.map((shipment) => {
                          const attemptList = attemptsByShipment[shipment.id]
                          const evidenceForShipment = attemptList?.reduce(
                            (total, attempt) => total + attempt.evidence.length,
                            0,
                          )
                          return (
                            <TableRow key={shipment.id}>
                              <TableCell>
                                <div className="shipment-identity">
                                  <span className="shipment-number">{shipment.trackingNumber}</span>
                                  <span className="shipment-recipient">{shipment.recipientName}</span>
                                </div>
                              </TableCell>
                              <TableCell>
                                <span className="route-text">
                                  {[shipment.city, shipment.state, shipment.postalCode]
                                    .filter(Boolean)
                                    .join(', ') || '—'}
                                </span>
                              </TableCell>
                              <TableCell><span className="update-time">{formatDate(shipment.expectedDeliveryDate)}</span></TableCell>
                              <TableCell><span className="update-time">{formatDate(shipment.createdAt)}</span></TableCell>
                              <TableCell><StatusBadge status={shipment.status} /></TableCell>
                              <TableCell>
                                <span className="evidence-state">
                                  <FileCheck2 aria-hidden="true" />
                                  {attemptList === undefined ? 'Unavailable' : evidenceForShipment}
                                </span>
                              </TableCell>
                              <TableCell className="shipment-row-action">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Open operations for ${shipment.trackingNumber}`}
                                  onClick={() => setSelectedShipment(shipment)}
                                >
                                  <ArrowUpRight data-icon="inline-start" aria-hidden="true" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          )
                        })}
                        {isLoading && (
                          <TableRow>
                            <TableCell colSpan={7}>
                              <div className="shipment-skeleton" role="status">
                                <span className="sr-only">Loading shipment data…</span>
                                <Skeleton className="h-4 w-44" />
                                <Skeleton className="h-4 w-28" />
                                <Skeleton className="h-4 w-20" />
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                        {!isLoading && filteredShipments.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={7}>
                              <Empty className="empty-table">
                                <EmptyHeader>
                                  <EmptyTitle>
                                    {shipments.length === 0
                                      ? 'No shipment records'
                                      : 'No matching shipments'}
                                  </EmptyTitle>
                                  <EmptyDescription>
                                    {shipments.length === 0
                                      ? 'ShipmentManagementService returned no records.'
                                      : 'Try adjusting the search or status filter.'}
                                  </EmptyDescription>
                                </EmptyHeader>
                                {shipments.length > 0 && (
                                  <EmptyContent>
                                    <Button
                                      variant="outline"
                                      onClick={() => {
                                        setSearchQuery('')
                                        setStatusFilter('all')
                                      }}
                                    >
                                      Clear filters
                                    </Button>
                                  </EmptyContent>
                                )}
                              </Empty>
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="table-footer">
                    <span>
                      Showing <strong>{filteredShipments.length}</strong> of {shipments.length} loaded
                      {shipments.length > 0 && ` · page ${page}`}
                    </span>
                    {hasMore && (
                      <Button
                        variant="link"
                        className="table-footer-link"
                        onClick={() => void handleLoadMore()}
                        disabled={isLoadingMore}
                      >
                        {isLoadingMore && <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />}
                        {isLoadingMore ? 'Loading…' : 'Load more'}
                        {!isLoadingMore && <ArrowRight data-icon="inline-end" />}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            </section>

            <footer className="dashboard-footer">
              <span><PackageCheck aria-hidden="true" /> Delivery operations</span>
              <span>Shipment and attempt counts reflect loaded records only</span>
            </footer>
          </main>
          <Suspense fallback={<span className="sr-only" role="status">Loading administrator workflows…</span>}>
            {isCreateShipmentOpen && (
              <CreateShipmentSheet
                open={isCreateShipmentOpen}
                onOpenChange={setIsCreateShipmentOpen}
                onCreated={() => {
                  setActiveSection('shipments')
                  setReloadKey((current) => current + 1)
                }}
                onUnauthorized={handleUnauthorized}
              />
            )}
            {isProfileOpen && (
              <AdminProfileSheet
                open={isProfileOpen}
                onOpenChange={setIsProfileOpen}
                onProfileUpdated={(profile) => {
                  setSession((current) => current
                    ? {
                        ...current,
                        user: {
                          ...current.user,
                          firstName: profile.firstName,
                          lastName: profile.lastName,
                        },
                      }
                    : current)
                }}
                onUnauthorized={handleUnauthorized}
              />
            )}
            {selectedShipment && (
              <ShipmentWorkspaceSheet
                shipment={selectedShipment}
                open
                onOpenChange={(open) => {
                  if (!open) setSelectedShipment(null)
                }}
                onShipmentChanged={() => setReloadKey((current) => current + 1)}
                onUnauthorized={handleUnauthorized}
              />
            )}
          </Suspense>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}

export default App
