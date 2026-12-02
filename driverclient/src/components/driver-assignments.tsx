import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  MapPin,
  PackageCheck,
  Phone,
  RefreshCw,
  Search,
  Truck,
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
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@/components/ui/toggle-group'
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
  onSelect,
}: {
  assignment: DriverAssignment
  isSelected: boolean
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
        )}
      >
        <CardHeader className="pb-docket-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="break-all font-heading text-base font-semibold">
                {assignment.trackingNumber}
              </CardTitle>
            </div>
            <AssignmentStatus state={assignment.deliveryState} />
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
  const address = getAddress(assignment)

  return (
    <Card>
      <CardHeader>
        <div className="mb-1 flex items-center justify-between gap-3">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground">
            DELIVERY DETAILS
          </p>
          <AssignmentStatus state={assignment.deliveryState} />
        </div>
        <CardTitle className="font-display text-xl font-bold tracking-tight">
          {assignment.recipientName}
        </CardTitle>
        <CardDescription>
          Tracking number{' '}
          <span className="font-semibold text-foreground">
            {assignment.trackingNumber}
          </span>
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        <Button
          type="button"
          variant="outline"
          className="w-fit md:hidden"
          onClick={onBack}
        >
          <ArrowLeft data-icon="inline-start" aria-hidden="true" />
          Back to stops
        </Button>

        <section aria-labelledby="delivery-address-heading" className="space-y-3">
          <div className="flex items-center gap-3">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground"
              aria-hidden="true"
            >
              <MapPin className="size-4" />
            </span>
            <h3
              id="delivery-address-heading"
              className="font-heading text-sm font-semibold"
            >
              Delivery address
            </h3>
          </div>
          <p className="pl-12 text-sm leading-6 text-muted-foreground">
            {address}
          </p>
          <div className="pl-12">
            <a
              className={buttonVariants({ variant: 'outline' })}
              href={getMapUrl(assignment)}
              target="_blank"
              rel="noreferrer"
            >
              <MapPin data-icon="inline-start" aria-hidden="true" />
              Open directions
              <ArrowUpRight data-icon="inline-end" aria-hidden="true" />
            </a>
          </div>
        </section>

        <Separator />

        <section aria-labelledby="recipient-heading" className="space-y-3">
          <div className="flex items-center gap-3">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground"
              aria-hidden="true"
            >
              <Phone className="size-4" />
            </span>
            <h3
              id="recipient-heading"
              className="font-heading text-sm font-semibold"
            >
              Recipient
            </h3>
          </div>
          <p className="pl-12 text-sm font-medium text-foreground">
            {assignment.recipientName}
          </p>
          {assignment.recipientPhone && (
            <div className="pl-12">
              <a
                className={buttonVariants({ variant: 'outline' })}
                href={`tel:${assignment.recipientPhone}`}
              >
                <Phone data-icon="inline-start" aria-hidden="true" />
                {assignment.recipientPhone}
              </a>
            </div>
          )}
        </section>

        <Separator />

        <section aria-labelledby="instructions-heading" className="space-y-3">
          <div className="flex items-center gap-3">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground"
              aria-hidden="true"
            >
              <PackageCheck className="size-4" />
            </span>
            <h3
              id="instructions-heading"
              className="font-heading text-sm font-semibold"
            >
              Delivery instructions
            </h3>
          </div>
          {assignment.instructions.length > 0 ? (
            <ul className="flex flex-col gap-3 pl-12">
              {assignment.instructions.map((instruction) => (
                <li
                  className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/40 p-3"
                  key={instruction.id}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {instruction.instructionType}
                    </span>
                    <Badge variant="outline">{instruction.status}</Badge>
                  </div>
                  <p className="text-sm leading-6 text-muted-foreground">
                    {instruction.instructionText}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="pl-12 text-sm text-muted-foreground">
              No special instructions for this stop.
            </p>
          )}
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
  const remainingCount = assignments.length - deliveredCount
  const failedCount = assignments.filter(
    (assignment) => assignment.deliveryState.toLowerCase() === 'attemptfailed',
  ).length

  const visibleAssignments = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()

    return assignments.filter((assignment) => {
      if (filter === 'delivered' && !isDelivered(assignment)) return false
      if (filter === 'remaining' && isDelivered(assignment)) return false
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
  }, [assignments, filter, query])

  const selectedAssignment =
    visibleAssignments.find((assignment) => assignment.shipmentId === selectedId) ??
    visibleAssignments[0] ??
    null

  const handleFilterChange = (value: readonly string[]) => {
    const nextFilter = value[0] ?? 'all'
    if (
      nextFilter === 'all' ||
      nextFilter === 'remaining' ||
      nextFilter === 'delivered'
    ) {
      setFilter(nextFilter)
    }
  }

  function handleAttemptRecorded() {
    setFilter('all')
    onRefresh()
  }

  return (
    <DriverPortalShell
      user={user}
      activeFilter={filter}
      counts={{
        all: assignments.length,
        remaining: remainingCount,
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
        <div className="relative flex flex-col gap-docket-lg">
          <div className="hidden justify-end lg:absolute lg:right-0 lg:top-0 lg:flex">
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
              Refresh route
            </Button>
          </div>

          <div className="flex flex-col items-center gap-docket-sm text-center">
            <span
              className="grid size-12 place-items-center rounded-xl bg-secondary text-secondary-foreground"
              aria-hidden="true"
            >
              <Truck className="size-6" />
            </span>
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Your route
            </h1>
            <p className="text-sm text-muted-foreground">
              {formatRouteDate()}{' '}
              <span aria-label="Coordinated Universal Time">(UTC)</span> · Review
              assigned stops and capture delivery proof.
            </p>
          </div>
        </div>

        <section
          aria-label="Route summary"
          className="grid gap-docket-md sm:grid-cols-3"
        >
          <SummaryCard
            label="Assigned stops"
            value={assignments.length}
            icon={<Truck className="size-5" aria-hidden="true" />}
          />
          <SummaryCard
            label="Delivered"
            value={deliveredCount}
            tone="success"
            icon={<Check className="size-5" aria-hidden="true" />}
          />
          <SummaryCard
            label="Needs another attempt"
            value={failedCount}
            tone={failedCount > 0 ? 'destructive' : 'default'}
            icon={<AlertCircle className="size-5" aria-hidden="true" />}
          />
        </section>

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
                  Assigned stops
                </h2>
                <span className="text-sm text-muted-foreground">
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

              <ToggleGroup
                value={[filter]}
                onValueChange={handleFilterChange}
                variant="outline"
                aria-label="Filter assigned stops"
                className="w-full flex-wrap"
              >
                <ToggleGroupItem
                  value="all"
                  aria-label={`All stops, ${assignments.length}`}
                  className="flex-1"
                >
                  All{' '}
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {assignments.length}
                  </span>
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="remaining"
                  aria-label={`To deliver, ${remainingCount}`}
                  className="flex-1"
                >
                  To deliver{' '}
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {remainingCount}
                  </span>
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="delivered"
                  aria-label={`Delivered, ${deliveredCount}`}
                  className="flex-1"
                >
                  Delivered{' '}
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {deliveredCount}
                  </span>
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            {isLoading && assignments.length === 0 ? (
              <AssignmentListSkeleton />
            ) : visibleAssignments.length > 0 ? (
              <div className="flex flex-col gap-docket-md">
                {visibleAssignments.map((assignment) => (
                  <AssignmentCard
                    key={assignment.shipmentId}
                    assignment={assignment}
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

function SummaryCard({
  icon,
  label,
  value,
  tone = 'default',
}: {
  icon: ReactNode
  label: string
  value: number
  tone?: 'default' | 'success' | 'destructive'
}) {
  return (
    <Card size="sm">
      <CardContent className="flex items-center justify-between gap-3 py-1">
        <div>
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums text-foreground">
            {value}
          </p>
        </div>
        <div
          className={cn(
            'grid size-10 shrink-0 place-items-center rounded-xl',
            tone === 'success' && 'bg-docket-green-tint text-success-foreground',
            tone === 'destructive' && 'bg-destructive/10 text-destructive',
            tone === 'default' && 'bg-secondary text-secondary-foreground',
          )}
        >
          {icon}
        </div>
      </CardContent>
    </Card>
  )
}
