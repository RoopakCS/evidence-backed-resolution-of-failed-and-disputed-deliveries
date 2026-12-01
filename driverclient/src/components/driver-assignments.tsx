import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  LogOut,
  MapPin,
  PackageCheck,
  Phone,
  RefreshCw,
  Search,
  Truck,
} from 'lucide-react'
import type { DriverAssignment } from '@/api/driverApi'
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert'
import { DeliveryAttemptPanel } from '@/components/delivery-attempt-panel'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardAction,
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
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

type AssignmentFilter = 'all' | 'remaining' | 'delivered'

interface DriverAssignmentsProps {
  assignments: DriverAssignment[]
  driverName: string
  error: string | null
  isLoading: boolean
  onLogout: () => void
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
): 'success' | 'destructive' | 'secondary' | 'outline' {
  switch (state.toLowerCase()) {
    case 'delivered':
      return 'success'
    case 'attemptfailed':
      return 'destructive'
    case 'assigned':
      return 'secondary'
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
      className={cn(
        'w-full rounded-xl text-left outline-none transition focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        isSelected && 'ring-2 ring-primary ring-offset-2',
      )}
      aria-pressed={isSelected}
      onClick={onSelect}
    >
      <Card>
        <CardHeader>
          <CardTitle className="flex items-start justify-between gap-3">
            <span className="font-heading text-base font-semibold leading-snug">
              {assignment.recipientName}
            </span>
            <AssignmentStatus state={assignment.deliveryState} />
          </CardTitle>
          <CardDescription>
            <span className="font-medium text-foreground">
              {assignment.trackingNumber}
            </span>
          </CardDescription>
          <CardAction className="hidden sm:block">
            <ChevronRight aria-hidden="true" className="text-muted-foreground" />
          </CardAction>
        </CardHeader>
        <CardContent className="flex items-start gap-2.5 text-sm text-muted-foreground">
          <MapPin
            aria-hidden="true"
            className="mt-0.5 shrink-0 text-primary"
          />
          <span className="line-clamp-2">{getAddress(assignment)}</span>
        </CardContent>
        <CardFooter className="min-h-12 justify-between gap-3">
          <span className="text-sm text-muted-foreground">
            {assignment.instructions.length === 0
              ? 'No special instructions'
              : `${assignment.instructions.length} instruction${assignment.instructions.length === 1 ? '' : 's'}`}
          </span>
          {isDelivered(assignment) && (
            <span className="inline-flex items-center gap-1 text-sm font-medium text-status-success-dark">
              <Check aria-hidden="true" data-icon="inline-start" />
              Complete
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
        <CardTitle className="font-heading text-xl font-bold">
          {assignment.recipientName}
        </CardTitle>
        <CardDescription>
          Tracking number <span className="font-medium text-foreground">{assignment.trackingNumber}</span>
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 w-fit px-2 md:hidden"
          onClick={onBack}
        >
          <ArrowLeft data-icon="inline-start" aria-hidden="true" />
          Back to stops
        </Button>

        <section aria-labelledby="delivery-address-heading" className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <MapPin aria-hidden="true" className="text-primary" />
            <h3 id="delivery-address-heading">Delivery address</h3>
          </div>
          <p className="pl-7 text-sm leading-6 text-muted-foreground">{address}</p>
          <a
            className={buttonVariants({ variant: 'outline', size: 'lg' })}
            href={getMapUrl(assignment)}
            target="_blank"
            rel="noreferrer"
          >
            <MapPin data-icon="inline-start" aria-hidden="true" />
            Open directions
            <ArrowUpRight data-icon="inline-end" aria-hidden="true" />
          </a>
        </section>

        <Separator />

        <section aria-labelledby="recipient-heading" className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Phone aria-hidden="true" className="text-primary" />
            <h3 id="recipient-heading">Recipient</h3>
          </div>
          <p className="pl-7 text-sm text-foreground">{assignment.recipientName}</p>
          {assignment.recipientPhone && (
            <a
              className={cn(
                buttonVariants({ variant: 'outline', size: 'lg' }),
                'ml-7',
              )}
              href={`tel:${assignment.recipientPhone}`}
            >
              <Phone data-icon="inline-start" aria-hidden="true" />
              {assignment.recipientPhone}
            </a>
          )}
        </section>

        <Separator />

        <section aria-labelledby="instructions-heading" className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <PackageCheck aria-hidden="true" className="text-primary" />
            <h3 id="instructions-heading">Delivery instructions</h3>
          </div>
          {assignment.instructions.length > 0 ? (
            <ul className="flex flex-col gap-3 pl-7">
              {assignment.instructions.map((instruction) => (
                <li
                  className="flex flex-col gap-1.5 border-l-2 border-border pl-3"
                  key={instruction.id}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">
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
            <p className="pl-7 text-sm text-muted-foreground">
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
  driverName,
  error,
  isLoading,
  onLogout,
  onRefresh,
  onSessionExpired,
}: DriverAssignmentsProps) {
  const [filter, setFilter] = useState<AssignmentFilter>('all')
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
    <div className="min-h-screen bg-muted/40">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex min-h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <PackageCheck aria-hidden="true" />
            </div>
            <div className="flex min-w-0 items-baseline gap-2">
              <span className="font-heading text-lg font-bold tracking-tight text-foreground">
                docket
              </span>
              <span className="text-xs font-semibold tracking-[0.12em] text-muted-foreground">
                DRIVER
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-4">
            <span className="hidden max-w-48 truncate text-sm font-medium text-foreground sm:inline">
              {driverName}
            </span>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 px-2.5 sm:px-3"
              onClick={onLogout}
            >
              <LogOut data-icon="inline-start" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="mb-1 text-sm font-medium text-muted-foreground">
              {formatRouteDate()} <span aria-label="Coordinated Universal Time">(UTC)</span>
            </p>
            <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Your route
            </h1>
            <p className="mt-2 text-sm text-muted-foreground sm:text-base">
              Review your assigned stops and recipient instructions.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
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
        </section>

        <section
          aria-label="Route summary"
          className="grid gap-3 sm:grid-cols-3"
        >
          <SummaryCard
            label="Assigned stops"
            value={assignments.length}
            icon={<Truck aria-hidden="true" />}
          />
          <SummaryCard
            label="Delivered"
            value={deliveredCount}
            icon={<Check aria-hidden="true" />}
          />
          <SummaryCard
            label="Needs another attempt"
            value={failedCount}
            icon={<MapPin aria-hidden="true" />}
          />
        </section>

        {error && (
          <Alert variant="destructive">
            <AlertTitle>We couldn’t load your route.</AlertTitle>
            <AlertDescription>
              <p>{error}</p>
              <Button
                type="button"
                variant="outline"
                className="mt-3 min-h-11"
                onClick={onRefresh}
                disabled={isLoading}
              >
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        )}

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-6">
          <section
            aria-labelledby="assigned-stops-heading"
            className={cn(
              'flex min-w-0 flex-col gap-4',
              mobileDetailOpen && 'hidden md:flex',
            )}
          >
            <div className="flex flex-col gap-3">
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

              <FieldGroup>
                <Field>
                  <FieldLabel className="sr-only" htmlFor="assignment-search">
                    Search stops
                  </FieldLabel>
                  <div className="relative">
                    <Search
                      aria-hidden="true"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                      id="assignment-search"
                      type="search"
                      placeholder="Search recipient, tracking number or city"
                      className="min-h-11 pl-10"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </div>
                </Field>
              </FieldGroup>

              <ToggleGroup
                value={[filter]}
                onValueChange={handleFilterChange}
                aria-label="Filter assigned stops"
                className="w-full flex-wrap"
              >
                <ToggleGroupItem
                  value="all"
                  aria-label={`All stops, ${assignments.length}`}
                  className="min-h-11 flex-1"
                >
                  All <span className="text-muted-foreground">{assignments.length}</span>
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="remaining"
                  aria-label={`To deliver, ${remainingCount}`}
                  className="min-h-11 flex-1"
                >
                  To deliver <span className="text-muted-foreground">{remainingCount}</span>
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="delivered"
                  aria-label={`Delivered, ${deliveredCount}`}
                  className="min-h-11 flex-1"
                >
                  Delivered <span className="text-muted-foreground">{deliveredCount}</span>
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            {isLoading && assignments.length === 0 ? (
              <AssignmentListSkeleton />
            ) : visibleAssignments.length > 0 ? (
              <div className="flex flex-col gap-3">
                {visibleAssignments.map((assignment) => (
                  <AssignmentCard
                    key={assignment.shipmentId}
                    assignment={assignment}
                    isSelected={selectedAssignment?.shipmentId === assignment.shipmentId}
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
    </div>
  )
}

function SummaryCard({
  icon,
  label,
  value,
}: {
  icon: ReactNode
  label: string
  value: number
}) {
  return (
    <Card size="sm">
      <CardContent className="flex items-center justify-between gap-3 py-1">
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-1 font-heading text-2xl font-bold tabular-nums text-foreground">
            {value}
          </p>
        </div>
        <div className="flex size-10 items-center justify-center rounded-lg bg-secondary text-primary">
          {icon}
        </div>
      </CardContent>
    </Card>
  )
}
