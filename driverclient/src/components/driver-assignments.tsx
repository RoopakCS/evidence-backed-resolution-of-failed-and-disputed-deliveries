import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  Truck,
  UserRound,
} from 'lucide-react'
import type { DriverAssignment, DriverUser } from '@/api/driverApi'
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert'
import { DeliveryAttemptPanel } from '@/components/delivery-attempt-panel'
import {
  DriverPortalShell,
  type RouteFilter,
} from '@/components/driver-portal-shell'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

interface DriverAssignmentsProps {
  assignments: DriverAssignment[]
  user: DriverUser
  error: string | null
  isLoading: boolean
  onLogout: () => Promise<void> | void
  onRefresh: () => void
  onSessionExpired: () => void
}

function isDelivered(assignment: DriverAssignment): boolean {
  return assignment.deliveryState.toLowerCase() === 'delivered'
}

function isFailedAttempt(assignment: DriverAssignment): boolean {
  return assignment.deliveryState.toLowerCase() === 'attemptfailed'
}

function getPriorityRank(assignment: DriverAssignment): number {
  const state = assignment.deliveryState.toLowerCase()
  if (state === 'assigned') return 0
  if (state === 'attemptfailed') return 1
  if (state === 'delivered') return 3
  return 2
}

function getStatusLabel(state: string): string {
  switch (state.toLowerCase()) {
    case 'assigned':
      return 'Assigned'
    case 'delivered':
      return 'Delivered'
    case 'attemptfailed':
      return 'Attempt failed'
    default:
      return state || 'Status unavailable'
  }
}

function getStatusVariant(
  state: string,
): 'success' | 'destructive' | 'default' | 'outline' {
  switch (state.toLowerCase()) {
    case 'delivered':
      return 'success'
    case 'attemptfailed':
      return 'destructive'
    case 'assigned':
      return 'default'
    default:
      return 'outline'
  }
}

function getAddress(assignment: DriverAssignment): string {
  return [
    assignment.addressLine1,
    assignment.addressLine2,
    assignment.city,
    assignment.state,
    assignment.postalCode,
    assignment.country,
  ]
    .filter(Boolean)
    .join(', ')
}

function getMapUrl(assignment: DriverAssignment): string {
  const query =
    assignment.latitude !== null && assignment.longitude !== null
      ? `${assignment.latitude},${assignment.longitude}`
      : getAddress(assignment)
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

function formatRouteDate(): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date())
}

function AssignmentStatus({ state }: { state: string }) {
  return <Badge variant={getStatusVariant(state)}>{getStatusLabel(state)}</Badge>
}

function AssignmentCard({
  assignment,
  isSelected,
  isUpNext,
  onSelect,
}: {
  assignment: DriverAssignment
  isSelected: boolean
  isUpNext: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      className="group w-full rounded-xl text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      aria-pressed={isSelected}
      onClick={onSelect}
    >
      <Card
        className={cn(
          'transition-colors hover:border-primary/40',
          isSelected && 'border-primary ring-2 ring-primary/20',
          !isSelected && isUpNext && 'border-primary/35',
        )}
      >
        <CardHeader className="pb-docket-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="break-all font-heading text-base font-semibold">
                {assignment.trackingNumber}
              </CardTitle>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {isUpNext && <Badge variant="primary">Up next</Badge>}
              <AssignmentStatus state={assignment.deliveryState} />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-start gap-3">
            <span
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground"
              aria-hidden="true"
            >
              <MapPin className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground wrap-anywhere">
                {assignment.recipientName}
              </p>
              <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground wrap-anywhere">
                {getAddress(assignment)}
              </p>
            </div>
          </div>
        </CardContent>
        <CardFooter className="min-h-12 justify-between gap-3">
          <span className="text-xs font-medium text-muted-foreground">
            {assignment.instructions.length === 0
              ? 'No special instructions'
              : `${assignment.instructions.length} instruction${assignment.instructions.length === 1 ? '' : 's'}`}
          </span>
          {isDelivered(assignment) ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-success-foreground">
              <Check aria-hidden="true" className="size-3.5" />
              Complete
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
              Open stop
              <ChevronRight aria-hidden="true" className="size-3.5" />
            </span>
          )}
        </CardFooter>
      </Card>
    </button>
  )
}

function formatInstructionType(value: string): string {
  return value.replace(/([a-z])([A-Z])/g, '$1 $2')
}

function AssignmentDetails({
  assignment,
  onBack,
  onAttemptRecorded,
  onSessionExpired,
}: {
  assignment: DriverAssignment
  onBack: () => void
  onAttemptRecorded: () => void
  onSessionExpired: () => void
}) {
  const [copiedTracking, setCopiedTracking] = useState(false)
  const address = getAddress(assignment)

  useEffect(() => {
    if (!copiedTracking) return
    const timer = window.setTimeout(() => setCopiedTracking(false), 1800)
    return () => window.clearTimeout(timer)
  }, [copiedTracking])

  async function handleCopyTracking() {
    try {
      await navigator.clipboard.writeText(assignment.trackingNumber)
      setCopiedTracking(true)
    } catch {
      /* Clipboard API may be unavailable in restricted contexts. */
    }
  }

  return (
    <Card>
      <CardHeader className="border-b border-border pb-docket-md">
        <Button
          type="button"
          variant="ghost"
          className="mb-2 -ml-2 w-fit md:hidden"
          onClick={onBack}
        >
          <ArrowLeft data-icon="inline-start" aria-hidden="true" />
          Back to stops
        </Button>

        <div className="mb-1 flex items-center justify-between gap-3">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground">
            DELIVERY DETAILS
          </p>
          <AssignmentStatus state={assignment.deliveryState} />
        </div>

        <CardTitle className="font-display text-xl font-bold tracking-tight sm:text-2xl">
          {assignment.recipientName}
        </CardTitle>

        <CardDescription className="flex flex-wrap items-center gap-2">
          <span>
            Tracking{' '}
            <span className="font-semibold text-foreground">
              {assignment.trackingNumber}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              void handleCopyTracking()
            }}
            aria-label={
              copiedTracking
                ? 'Tracking number copied'
                : 'Copy tracking number'
            }
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {copiedTracking ? (
              <>
                <Check
                  className="size-3 text-success-foreground"
                  aria-hidden="true"
                />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="size-3" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-docket-md pt-docket-md">
        <div
          role="group"
          aria-label="Quick stop actions"
          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          <a
            className={cn(
              buttonVariants({ variant: 'outline' }),
              'w-full justify-center',
            )}
            href={getMapUrl(assignment)}
            target="_blank"
            rel="noreferrer"
          >
            <Navigation data-icon="inline-start" aria-hidden="true" />
            Directions
            <ArrowUpRight data-icon="inline-end" aria-hidden="true" />
          </a>

          {assignment.recipientPhone ? (
            <a
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'w-full justify-center',
              )}
              href={`tel:${assignment.recipientPhone}`}
            >
              <Phone data-icon="inline-start" aria-hidden="true" />
              Call {assignment.recipientPhone}
            </a>
          ) : (
            <Button
              type="button"
              variant="outline"
              disabled
              className="w-full justify-center"
            >
              <Phone data-icon="inline-start" aria-hidden="true" />
              No phone on file
            </Button>
          )}
        </div>

        {assignment.instructions.length > 0 ? (
          <section
            aria-labelledby="instructions-heading"
            className="space-y-3 rounded-xl border border-primary/25 bg-secondary/45 p-docket-md"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"
                  aria-hidden="true"
                >
                  <PackageCheck className="size-4" />
                </span>
                <h3
                  id="instructions-heading"
                  className="font-heading text-sm font-semibold text-foreground"
                >
                  Delivery instructions
                </h3>
              </div>
              <Badge>{assignment.instructions.length}</Badge>
            </div>

            <ul className="flex flex-col gap-2.5">
              {assignment.instructions.map((instruction) => (
                <li
                  className="flex flex-col gap-1 rounded-lg border border-border bg-background p-3"
                  key={instruction.id}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold tracking-wide text-secondary-foreground">
                      {formatInstructionType(instruction.instructionType)}
                    </span>
                    <Badge variant="outline">{instruction.status}</Badge>
                  </div>
                  <p className="text-sm leading-6 text-foreground">
                    {instruction.instructionText}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <div className="flex items-center gap-2.5 rounded-xl border border-border bg-muted/35 px-docket-md py-3 text-xs font-medium text-muted-foreground">
            <PackageCheck className="size-4 shrink-0" aria-hidden="true" />
            <span>No special delivery instructions for this stop.</span>
          </div>
        )}

        <section
          aria-labelledby="delivery-address-heading"
          className="grid gap-docket-md rounded-xl border border-border bg-muted/25 p-docket-md sm:grid-cols-2"
        >
          <div className="flex items-start gap-3">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground"
              aria-hidden="true"
            >
              <MapPin className="size-4" />
            </span>
            <div className="min-w-0">
              <h3
                id="delivery-address-heading"
                className="text-xs font-semibold tracking-wide text-muted-foreground"
              >
                DROP-OFF ADDRESS
              </h3>
              <p className="mt-1 text-sm leading-6 text-foreground wrap-anywhere">
                {address}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground"
              aria-hidden="true"
            >
              <UserRound className="size-4" />
            </span>
            <div className="min-w-0">
              <h3
                id="recipient-heading"
                className="text-xs font-semibold tracking-wide text-muted-foreground"
              >
                RECIPIENT
              </h3>
              <p className="mt-1 text-sm font-semibold text-foreground wrap-anywhere">
                {assignment.recipientName}
              </p>
              {assignment.recipientPhone && (
                <p className="text-xs text-muted-foreground">
                  {assignment.recipientPhone}
                </p>
              )}
            </div>
          </div>
        </section>

        <DeliveryAttemptPanel
          shipmentId={assignment.shipmentId}
          deliveryState={assignment.deliveryState}
          onAttemptRecorded={onAttemptRecorded}
          onSessionExpired={onSessionExpired}
        />
      </CardContent>
    </Card>
  )
}

function AssignmentListSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-label="Loading assigned stops">
      {Array.from({ length: 3 }, (_, index) => (
        <Card key={index}>
          <CardHeader>
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="mt-2 h-4 w-3/4" />
          </CardContent>
          <CardFooter>
            <Skeleton className="h-4 w-1/2" />
          </CardFooter>
        </Card>
      ))}
    </div>
  )
}

export function DriverAssignments({
  assignments,
  user,
  error,
  isLoading,
  onLogout,
  onRefresh,
  onSessionExpired,
}: DriverAssignmentsProps) {
  const [filter, setFilter] = useState<RouteFilter>('all')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false)

  const deliveredCount = assignments.filter(isDelivered).length
  const failedCount = assignments.filter(isFailedAttempt).length
  const remainingCount = assignments.length - deliveredCount
  const completionPct =
    assignments.length > 0
      ? Math.round((deliveredCount / assignments.length) * 100)
      : 0

  const prioritizedAssignments = useMemo(
    () =>
      [...assignments].sort(
        (left, right) => getPriorityRank(left) - getPriorityRank(right),
      ),
    [assignments],
  )

  const upNextId = useMemo(
    () =>
      prioritizedAssignments.find((assignment) => !isDelivered(assignment))
        ?.shipmentId ?? null,
    [prioritizedAssignments],
  )

  const visibleAssignments = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()

    return prioritizedAssignments.filter((assignment) => {
      if (filter === 'delivered' && !isDelivered(assignment)) return false
      if (filter === 'remaining' && isDelivered(assignment)) return false
      if (filter === 'failed' && !isFailedAttempt(assignment)) return false
      if (!normalizedQuery) return true

      return [
        assignment.recipientName,
        assignment.trackingNumber,
        assignment.city,
        assignment.addressLine1,
      ]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery)
    })
  }, [prioritizedAssignments, filter, query])

  const selectedAssignment =
    visibleAssignments.find((assignment) => assignment.shipmentId === selectedId) ??
    visibleAssignments[0] ??
    null

  function handleAttemptRecorded() {
    onRefresh()
  }

  const filterChips: {
    id: RouteFilter
    label: string
    count: number
    tone?: 'default' | 'destructive' | 'success'
  }[] = [
    { id: 'all', label: 'All stops', count: assignments.length },
    { id: 'remaining', label: 'To deliver', count: remainingCount },
    {
      id: 'failed',
      label: 'Needs retry',
      count: failedCount,
      tone: failedCount > 0 ? 'destructive' : 'default',
    },
    {
      id: 'delivered',
      label: 'Delivered',
      count: deliveredCount,
      tone: deliveredCount > 0 ? 'success' : 'default',
    },
  ]

  return (
    <DriverPortalShell
      user={user}
      activeFilter={filter}
      counts={{
        all: assignments.length,
        remaining: remainingCount,
        failed: failedCount,
        delivered: deliveredCount,
      }}
      onSelectFilter={(nextFilter) => {
        setFilter(nextFilter)
        setMobileDetailOpen(false)
      }}
      onSignOut={onLogout}
      mobileActions={
        <Button
          type="button"
          variant="outline"
          onClick={onRefresh}
          disabled={isLoading}
        >
          <RefreshCw
            data-icon="inline-start"
            aria-hidden="true"
            className={cn(isLoading && 'animate-spin')}
          />
          Refresh
        </Button>
      }
    >
      <main
        id="main-content"
        className="mx-auto flex w-full max-w-7xl flex-col gap-docket-lg px-docket-md pt-docket-md pb-docket-xl sm:px-docket-lg lg:px-docket-2xl lg:py-docket-xl"
      >
        <Card size="sm">
          <CardContent className="flex flex-col gap-docket-md py-1">
            <div className="flex flex-wrap items-start justify-between gap-docket-sm">
              <div className="flex items-center gap-docket-sm">
                <span
                  className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground"
                  aria-hidden="true"
                >
                  <Truck className="size-5" />
                </span>
                <div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                    Your route
                  </h1>
                  <p className="text-xs text-muted-foreground sm:text-sm">
                    {formatRouteDate()}{' '}
                    <span aria-label="Coordinated Universal Time">(UTC)</span>
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                className="hidden lg:inline-flex"
                onClick={onRefresh}
                disabled={isLoading}
              >
                <RefreshCw
                  data-icon="inline-start"
                  aria-hidden="true"
                  className={cn(isLoading && 'animate-spin')}
                />
                Refresh route
              </Button>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium sm:text-sm">
                <span className="text-foreground">
                  {assignments.length === 0
                    ? 'No stops assigned yet'
                    : `${deliveredCount} of ${assignments.length} stops delivered`}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {assignments.length === 0
                    ? '0%'
                    : remainingCount === 0
                      ? 'Route complete'
                      : `${remainingCount} remaining (${completionPct}%)`}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Route delivery progress"
                aria-valuemin={0}
                aria-valuemax={assignments.length || 1}
                aria-valuenow={deliveredCount}
                className="h-2 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none',
                    completionPct === 100 && assignments.length > 0
                      ? 'bg-success'
                      : 'bg-primary',
                  )}
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>

            <div
              role="group"
              aria-label="Filter assigned stops"
              className="flex flex-wrap gap-2"
            >
              {filterChips.map(({ id, label, count, tone = 'default' }) => {
                const isActive = filter === id
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setFilter(id)
                      setMobileDetailOpen(false)
                    }}
                    className={cn(
                      'inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                      isActive
                        ? 'border-primary/40 bg-secondary font-semibold text-secondary-foreground'
                        : 'border-border bg-background text-foreground hover:bg-muted',
                    )}
                  >
                    {id === 'failed' && count > 0 && (
                      <RotateCcw
                        className="size-3.5 text-destructive"
                        aria-hidden="true"
                      />
                    )}
                    <span>{label}</span>
                    <span
                      className={cn(
                        'rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums',
                        isActive
                          ? 'bg-background text-secondary-foreground'
                          : tone === 'destructive'
                            ? 'bg-destructive/10 text-destructive'
                            : tone === 'success'
                              ? 'bg-docket-green-tint text-success-foreground'
                              : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>
          </CardContent>
        </Card>

        {error && (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertTitle>We couldn’t load your route.</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              <p>{error}</p>
              <Button
                type="button"
                variant="outline"
                onClick={onRefresh}
                disabled={isLoading}
              >
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        )}

        <div className="grid items-start gap-docket-lg lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <section
            aria-labelledby="assigned-stops-heading"
            className={cn(
              'flex min-w-0 flex-col gap-docket-md',
              mobileDetailOpen && 'hidden md:flex',
            )}
          >
            <div className="flex flex-col gap-docket-sm">
              <div className="flex items-center justify-between gap-3">
                <h2
                  id="assigned-stops-heading"
                  className="font-heading text-lg font-semibold"
                >
                  {filterChips.find((chip) => chip.id === filter)?.label ??
                    'Assigned stops'}
                </h2>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {visibleAssignments.length} shown
                </span>
              </div>

              <div>
                <label htmlFor="assignment-search" className="sr-only">
                  Search stops
                </label>
                <InputGroup className="h-11 rounded-xl border-border bg-background shadow-xs">
                  <InputGroupAddon className="pl-docket-md">
                    <Search aria-hidden="true" />
                  </InputGroupAddon>
                  <InputGroupInput
                    id="assignment-search"
                    type="search"
                    placeholder="Recipient, tracking number, or city"
                    className="h-full py-docket-sm pr-docket-md placeholder:text-muted-foreground"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </InputGroup>
              </div>
            </div>

            {isLoading && assignments.length === 0 ? (
              <AssignmentListSkeleton />
            ) : visibleAssignments.length > 0 ? (
              <div className="flex flex-col gap-docket-md">
                {visibleAssignments.map((assignment) => (
                  <AssignmentCard
                    key={assignment.shipmentId}
                    assignment={assignment}
                    isUpNext={assignment.shipmentId === upNextId}
                    isSelected={
                      selectedAssignment?.shipmentId === assignment.shipmentId
                    }
                    onSelect={() => {
                      setSelectedId(assignment.shipmentId)
                      setMobileDetailOpen(true)
                    }}
                  />
                ))}
              </div>
            ) : (
              <Empty className="min-h-64 border border-dashed bg-background">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <PackageCheck aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>
                    {assignments.length === 0
                      ? 'No stops assigned today'
                      : 'No stops match this view'}
                  </EmptyTitle>
                  <EmptyDescription>
                    {assignments.length === 0
                      ? 'Your assigned deliveries will appear here when they are ready.'
                      : 'Try another filter or search term.'}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </section>

          <aside
            aria-label="Selected delivery details"
            className={cn(
              'min-w-0 md:sticky md:top-6',
              !mobileDetailOpen && 'hidden md:block',
            )}
          >
            {selectedAssignment ? (
              <AssignmentDetails
                key={selectedAssignment.shipmentId}
                assignment={selectedAssignment}
                onBack={() => setMobileDetailOpen(false)}
                onAttemptRecorded={handleAttemptRecorded}
                onSessionExpired={onSessionExpired}
              />
            ) : isLoading ? (
              <Card>
                <CardHeader>
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-6 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-11 w-40" />
                  <Skeleton className="h-20 w-full" />
                </CardContent>
              </Card>
            ) : (
              <Empty className="min-h-64 border border-dashed bg-background">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <MapPin aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>Select a stop</EmptyTitle>
                  <EmptyDescription>
                    Choose an assigned delivery to view its address and instructions.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </aside>
        </div>
      </main>
    </DriverPortalShell>
  )
}
