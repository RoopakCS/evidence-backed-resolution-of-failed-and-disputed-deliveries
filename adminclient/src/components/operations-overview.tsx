import { useMemo } from 'react'
import {
  ArrowRight,
  LifeBuoy,
  Package,
  RotateCcw,
  Truck,
  Users,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Label,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts'
import type { DriverProfile, Shipment, UserProfile } from '@/api/admin-api'
import type { DispatchRecord } from '@/api/dispatch-api'
import type { Ticket } from '@/api/ticket-api'
import type { AdminViewId } from '@/components/admin-shell'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'

const pipelineConfig = {
  count: {
    label: 'Shipments',
    color: 'var(--chart-1)',
  },
} satisfies ChartConfig

const fleetConfig = {
  available: {
    label: 'Verified & Available',
    color: 'var(--chart-2)',
  },
  unavailable: {
    label: 'Verified & Unavailable',
    color: 'var(--chart-3)',
  },
  pending: {
    label: 'Pending / Incomplete',
    color: 'var(--chart-4)',
  },
} satisfies ChartConfig

export function OperationsOverview({
  shipments,
  dispatch,
  availableCount,
  hubReturnsCount,
  availableDriversCount,
  driverAccounts,
  tickets,
  loading,
  onNavigate,
}: {
  shipments: Shipment[]
  dispatch: DispatchRecord[]
  availableCount: number
  hubReturnsCount: number
  availableDriversCount: number
  driverAccounts: Array<UserProfile & { profile?: DriverProfile }>
  tickets: Ticket[]
  loading: boolean
  onNavigate: (view: AdminViewId) => void
}) {
  const pipelineData = useMemo(() => {
    const stageCounts = new Map<string, number>()
    for (const record of dispatch) {
      stageCounts.set(record.stage, (stageCounts.get(record.stage) ?? 0) + 1)
    }
    const deliveredFromShipments = shipments.filter(
      (s) => s.status === 'Delivered',
    ).length

    return [
      { stage: 'Ready', count: availableCount },
      {
        stage: 'Assigned',
        count:
          (stageCounts.get('Assigned') ?? 0) +
          (stageCounts.get('Reassigned') ?? 0),
      },
      { stage: 'Awaiting Return', count: stageCounts.get('AwaitingReturn') ?? 0 },
      { stage: 'At Hub', count: stageCounts.get('ReturnedToHub') ?? 0 },
      {
        stage: 'Delivered',
        count: Math.max(stageCounts.get('Delivered') ?? 0, deliveredFromShipments),
      },
    ]
  }, [dispatch, shipments, availableCount])

  const fleetData = useMemo(() => {
    let available = 0
    let unavailable = 0
    let pending = 0
    for (const account of driverAccounts) {
      if (account.profile?.verificationStatus === 'Verified') {
        if (account.profile.availabilityStatus === 'Available') available++
        else unavailable++
      } else {
        pending++
      }
    }
    return [
      { key: 'available', name: 'Verified & Available', value: available, fill: 'var(--color-available)' },
      { key: 'unavailable', name: 'Verified & Unavailable', value: unavailable, fill: 'var(--color-unavailable)' },
      { key: 'pending', name: 'Pending / Incomplete', value: pending, fill: 'var(--color-pending)' },
    ].filter((item) => item.value > 0)
  }, [driverAccounts])

  const ticketStats = useMemo(() => {
    let open = 0
    let underReview = 0
    let escalated = 0
    let resolved = 0
    let highPriority = 0

    for (const t of tickets) {
      if (t.status === 'Resolved' || t.status === 'Closed') {
        resolved++
      } else {
        if (t.severity === 'High' || t.severity === 'Critical') highPriority++
        if (t.status === 'Escalated') escalated++
        else if (t.status === 'UnderReview') underReview++
        else open++
      }
    }

    return {
      activeCount: open + underReview + escalated,
      highPriority,
      chart: [
        { status: 'Open / Waiting', count: open, fill: 'var(--chart-1)' },
        { status: 'Under Review', count: underReview, fill: 'var(--chart-4)' },
        { status: 'Escalated', count: escalated, fill: 'var(--chart-5)' },
        { status: 'Resolved', count: resolved, fill: 'var(--chart-2)' },
      ],
    }
  }, [tickets])

  if (loading && shipments.length === 0) {
    return (
      <div className="flex flex-col gap-docket-lg" role="status" aria-label="Loading operations overview">
        <div className="grid gap-docket-md sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="h-36 rounded-xl" />
          ))}
        </div>
        <div className="grid gap-docket-md lg:grid-cols-12">
          <Skeleton className="h-80 rounded-xl lg:col-span-8" />
          <Skeleton className="h-80 rounded-xl lg:col-span-4" />
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-docket-lg">
      <div className="flex flex-col gap-docket-xs">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-foreground">
          Operations overview
        </h1>
        <p className="text-sm text-muted-foreground">
          Live dispatch pipeline, driver readiness, and support triage across your active Docket records
        </p>
      </div>

      {/* KPI Cards */}
      <section aria-label="Key operational metrics" className="grid gap-docket-md sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-docket-sm pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Ready to assign
            </CardTitle>
            <Truck className="size-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="font-heading text-3xl font-semibold tabular-nums text-foreground">
              {availableCount}
            </div>
            <p className="mt-1 text-xs tabular-nums text-muted-foreground">
              {shipments.length} total shipments tracked
            </p>
          </CardContent>
          <CardFooter>
            <Button
              variant="ghost"
              size="sm"
              className="px-0 text-primary"
              onClick={() => onNavigate('dispatch')}
            >
              <span>Open dispatch</span>
              <ArrowRight data-icon="inline-end" aria-hidden="true" />
            </Button>
          </CardFooter>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-docket-sm pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Hub returns pending
            </CardTitle>
            <RotateCcw className="size-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="font-heading text-3xl font-semibold tabular-nums text-foreground">
              {hubReturnsCount}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Awaiting hub receipt or release
            </p>
          </CardContent>
          <CardFooter>
            <Button
              variant="ghost"
              size="sm"
              className="px-0 text-primary"
              onClick={() => onNavigate('hub-returns')}
            >
              <span>Process returns</span>
              <ArrowRight data-icon="inline-end" aria-hidden="true" />
            </Button>
          </CardFooter>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-docket-sm pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Available drivers
            </CardTitle>
            <Users className="size-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="font-heading text-3xl font-semibold tabular-nums text-foreground">
              {availableDriversCount}
            </div>
            <p className="mt-1 text-xs tabular-nums text-muted-foreground">
              of {driverAccounts.length} active driver accounts
            </p>
          </CardContent>
          <CardFooter>
            <Button
              variant="ghost"
              size="sm"
              className="px-0 text-primary"
              onClick={() => onNavigate('drivers')}
            >
              <span>Manage drivers</span>
              <ArrowRight data-icon="inline-end" aria-hidden="true" />
            </Button>
          </CardFooter>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-docket-sm pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Active tickets
            </CardTitle>
            <LifeBuoy className="size-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="font-heading text-3xl font-semibold tabular-nums text-foreground">
              {ticketStats.activeCount}
            </div>
            <p className="mt-1 text-xs tabular-nums text-muted-foreground">
              {ticketStats.highPriority} high or critical priority
            </p>
          </CardContent>
          <CardFooter>
            <Button
              variant="ghost"
              size="sm"
              className="px-0 text-primary"
              onClick={() => onNavigate('tickets')}
            >
              <span>Review tickets</span>
              <ArrowRight data-icon="inline-end" aria-hidden="true" />
            </Button>
          </CardFooter>
        </Card>
      </section>

      {/* Charts */}
      <section aria-label="Operational charts" className="grid gap-docket-md lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle className="font-heading text-base font-semibold">
              Shipment &amp; dispatch pipeline
            </CardTitle>
            <CardDescription>
              Distribution of shipments across assignment, active delivery, hub return, and completion stages
            </CardDescription>
          </CardHeader>
          <CardContent>
            {shipments.length === 0 && dispatch.length === 0 ? (
              <Empty className="min-h-60 border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Package aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No shipment data yet</EmptyTitle>
                  <EmptyDescription>
                    Create or load shipments in Dispatch to view pipeline metrics.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <ChartContainer config={pipelineConfig} className="h-64 w-full">
                <BarChart data={pipelineData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="stage" tickLine={false} axisLine={false} tickMargin={8} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="count" fill="var(--color-count)" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="font-heading text-base font-semibold">
              Driver fleet readiness
            </CardTitle>
            <CardDescription>
              Verification and live availability across active driver accounts
            </CardDescription>
          </CardHeader>
          <CardContent>
            {driverAccounts.length === 0 ? (
              <Empty className="min-h-60 border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Users aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No driver accounts</EmptyTitle>
                  <EmptyDescription>
                    Add a driver account to monitor fleet verification and availability.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <ChartContainer config={fleetConfig} className="mx-auto h-64 w-full max-w-xs">
                <PieChart>
                  <ChartTooltip content={<ChartTooltipContent hideLabel />} />
                  <Pie
                    data={fleetData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={80}
                    strokeWidth={2}
                  >
                    {fleetData.map((entry) => (
                      <Cell key={entry.key} fill={entry.fill} />
                    ))}
                    <Label
                      content={({ viewBox }) => {
                        if (viewBox && 'cx' in viewBox && 'cy' in viewBox) {
                          return (
                            <text
                              x={viewBox.cx}
                              y={viewBox.cy}
                              textAnchor="middle"
                              dominantBaseline="middle"
                            >
                              <tspan
                                x={viewBox.cx}
                                y={viewBox.cy}
                                className="fill-foreground font-heading text-2xl font-semibold tabular-nums"
                              >
                                {driverAccounts.length}
                              </tspan>
                              <tspan
                                x={viewBox.cx}
                                y={(viewBox.cy ?? 0) + 20}
                                className="fill-muted-foreground text-xs"
                              >
                                Drivers
                              </tspan>
                            </text>
                          )
                        }
                        return null
                      }}
                    />
                  </Pie>
                  <ChartLegend content={<ChartLegendContent />} />
                </PieChart>
              </ChartContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-12">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-docket-sm">
            <div>
              <CardTitle className="font-heading text-base font-semibold">
                Support ticket triage
              </CardTitle>
              <CardDescription>
                Current ticket workload by resolution stage from the latest loaded ticket page
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="px-0 text-primary"
              onClick={() => onNavigate('tickets')}
            >
              <span>Open tickets</span>
              <ArrowRight data-icon="inline-end" aria-hidden="true" />
            </Button>
          </CardHeader>
          <CardContent>
            {tickets.length === 0 ? (
              <Empty className="min-h-40 border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <LifeBuoy aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No tickets in queue</EmptyTitle>
                  <EmptyDescription>
                    Exception tickets and customer escalations appear here automatically
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="grid gap-docket-md sm:grid-cols-2 lg:grid-cols-4">
                {ticketStats.chart.map((item) => {
                  const pct = tickets.length > 0 ? Math.round((item.count / tickets.length) * 100) : 0
                  return (
                    <div key={item.status} className="flex flex-col gap-2">
                      <div className="flex items-baseline justify-between gap-docket-sm">
                        <span className="text-sm font-medium text-foreground">
                          {item.status}
                        </span>
                        <span className="text-sm font-semibold tabular-nums text-foreground">
                          {item.count}{' '}
                          <span className="text-xs font-normal text-muted-foreground">
                            ({pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: item.fill }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}
