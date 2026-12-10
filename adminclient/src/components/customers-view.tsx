import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import {
  ArrowUpRight,
  Calendar,
  Camera,
  ChevronDown,
  ChevronUp,
  LifeBuoy,
  Mail,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Search,
  ShieldBan,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react'
import {
  ApiError,
  getAdminJson,
  mutateAdminJson,
  type Shipment,
  type UserProfile,
} from '@/api/admin-api'
import type { Ticket } from '@/api/ticket-api'
import { SeverityBadge, StatusBadge } from '@/components/status-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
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
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

type StatusFilter = 'all' | 'active' | 'inactive'
type SortOption = 'newest' | 'oldest' | 'name' | 'shipments'

function formatDate(value: string | undefined, includeTime = false) {
  if (!value) return '–'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return '–'
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    ...(includeTime ? { timeStyle: 'short' } : {}),
  }).format(parsed)
}

function getInitials(firstName: string, lastName: string) {
  const letters = `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase()
  return letters || 'CU'
}

export function CustomersView({
  shipments,
  tickets,
  onUnauthorized,
}: {
  shipments: Shipment[]
  tickets: Ticket[]
  onUnauthorized: () => void
}) {
  const navigate = useNavigate()
  const [customers, setCustomers] = useState<UserProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [sortBy, setSortBy] = useState<SortOption>('newest')

  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [confirmTarget, setConfirmTarget] = useState<UserProfile | null>(null)

  const loadCustomers = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const list = await getAdminJson<UserProfile[]>('/api/users?role=Customer')
      setCustomers(list)
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 401) {
        onUnauthorized()
        return
      }
      const msg =
        err instanceof Error ? err.message : 'Unable to load customer accounts.'
      setError(msg)
    } finally {
      setLoading(false)
    }
  }, [onUnauthorized])

  useEffect(() => {
    let current = true
    queueMicrotask(() => {
      if (current) void loadCustomers()
    })
    return () => {
      current = false
    }
  }, [loadCustomers])

  const shipmentsByCustomer = useMemo(() => {
    const map = new Map<string, Shipment[]>()
    for (const shipment of shipments) {
      if (shipment.customerId) {
        const list = map.get(shipment.customerId) ?? []
        list.push(shipment)
        map.set(shipment.customerId, list)
      }
      if (shipment.receiverId && shipment.receiverId !== shipment.customerId) {
        const list = map.get(shipment.receiverId) ?? []
        list.push(shipment)
        map.set(shipment.receiverId, list)
      }
    }
    return map
  }, [shipments])

  const ticketsByCustomer = useMemo(() => {
    const ticketsByShipment = new Map<string, Ticket[]>()
    for (const ticket of tickets) {
      const list = ticketsByShipment.get(ticket.shipmentId) ?? []
      list.push(ticket)
      ticketsByShipment.set(ticket.shipmentId, list)
    }

    const map = new Map<string, Ticket[]>()
    for (const [customerId, customerShipments] of shipmentsByCustomer.entries()) {
      const seen = new Set<string>()
      const collected: Ticket[] = []
      for (const shipment of customerShipments) {
        for (const ticket of ticketsByShipment.get(shipment.id) ?? []) {
          if (!seen.has(ticket.ticketId)) {
            seen.add(ticket.ticketId)
            collected.push(ticket)
          }
        }
      }
      map.set(customerId, collected)
    }
    return map
  }, [shipmentsByCustomer, tickets])

  const stats = useMemo(() => {
    const activeCount = customers.filter((c) => c.isActive).length
    const inactiveCount = customers.length - activeCount
    const withShipmentsCount = customers.filter(
      (c) => (shipmentsByCustomer.get(c.id)?.length ?? 0) > 0,
    ).length
    return {
      total: customers.length,
      active: activeCount,
      inactive: inactiveCount,
      withShipments: withShipmentsCount,
    }
  }, [customers, shipmentsByCustomer])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    const matching = customers.filter((customer) => {
      if (statusFilter === 'active' && !customer.isActive) return false
      if (statusFilter === 'inactive' && customer.isActive) return false
      if (!query) return true

      const haystack = [
        customer.id,
        customer.firstName,
        customer.lastName,
        customer.email,
        customer.phoneNumber,
        customer.address,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(query)
    })

    return [...matching].sort((a, b) => {
      if (sortBy === 'name') {
        return `${a.firstName} ${a.lastName}`.localeCompare(
          `${b.firstName} ${b.lastName}`,
        )
      }
      if (sortBy === 'shipments') {
        const diff =
          (shipmentsByCustomer.get(b.id)?.length ?? 0) -
          (shipmentsByCustomer.get(a.id)?.length ?? 0)
        if (diff !== 0) return diff
      }
      const timeA = a.createdAt ? Date.parse(a.createdAt) : 0
      const timeB = b.createdAt ? Date.parse(b.createdAt) : 0
      return sortBy === 'oldest' ? timeA - timeB : timeB - timeA
    })
  }, [customers, search, statusFilter, sortBy, shipmentsByCustomer])

  const toggleExpanded = (customerId: string) => {
    setExpandedId((prev) => (prev === customerId ? null : customerId))
  }

  async function toggleCustomerStatus(customer: UserProfile) {
    setBusy(true)
    setError('')
    const nextActive = !customer.isActive
    try {
      const updated = await mutateAdminJson<UserProfile>(
        `/api/users/${encodeURIComponent(customer.id)}/status`,
        'PUT',
        { isActive: nextActive },
      )
      setCustomers((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
      toast.success(
        `${updated.firstName} ${updated.lastName} is now ${updated.isActive ? 'active' : 'inactive'}.`,
      )
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 401) {
        onUnauthorized()
        return
      }
      const msg =
        err instanceof Error ? err.message : 'Unable to update customer status.'
      setError(msg)
      toast.error(msg)
    } finally {
      setBusy(false)
      setConfirmTarget(null)
    }
  }

  return (
    <div className="flex flex-col gap-docket-lg">
      <header className="flex flex-wrap items-start justify-between gap-docket-md">
        <div className="flex flex-col gap-docket-xs">
          <h1 className="font-heading text-2xl font-semibold tabular-nums tracking-tight text-foreground">
            Customers ({customers.length})
          </h1>
          <p className="text-sm text-muted-foreground">
            Inspect customer profiles, contact details, linked shipments, and account status
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={loading || busy}
          onClick={() => void loadCustomers()}
        >
          <RefreshCw
            data-icon="inline-start"
            className={loading ? 'animate-spin' : ''}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </Button>
      </header>

      {error && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Unable to complete request</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-docket-sm">
            <span>{error}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || busy}
              onClick={() => void loadCustomers()}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <section
        aria-label="Customer summary"
        className="grid gap-docket-md sm:grid-cols-2 lg:grid-cols-4"
      >
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total customers</CardDescription>
            <CardTitle className="font-heading text-2xl tabular-nums">
              {loading ? <Skeleton className="h-7 w-14" /> : stats.total}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active accounts</CardDescription>
            <CardTitle className="font-heading text-2xl tabular-nums text-status-success-dark">
              {loading ? <Skeleton className="h-7 w-14" /> : stats.active}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Inactive accounts</CardDescription>
            <CardTitle className="font-heading text-2xl tabular-nums text-muted-foreground">
              {loading ? <Skeleton className="h-7 w-14" /> : stats.inactive}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>With shipments</CardDescription>
            <CardTitle className="font-heading text-2xl tabular-nums">
              {loading ? <Skeleton className="h-7 w-14" /> : stats.withShipments}
            </CardTitle>
          </CardHeader>
        </Card>
      </section>

      <Card>
        <CardHeader className="gap-docket-md">
          <div className="flex flex-wrap items-center justify-between gap-docket-md">
            <div>
              <CardTitle className="font-heading text-lg font-semibold">
                Customer directory
              </CardTitle>
              <CardDescription>
                Select any customer to view full account details, shipments, and support tickets.
              </CardDescription>
            </div>
            <div className="flex w-full flex-wrap items-center gap-docket-sm sm:w-auto">
              <div className="relative min-w-60 flex-1 sm:w-64 sm:flex-initial">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  aria-label="Filter customers"
                  placeholder="Search name, email, phone, address…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="pl-9"
                />
              </div>
              <NativeSelect
                aria-label="Filter by account status"
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as StatusFilter)
                }
              >
                <NativeSelectOption value="all">All statuses</NativeSelectOption>
                <NativeSelectOption value="active">Active only</NativeSelectOption>
                <NativeSelectOption value="inactive">Inactive only</NativeSelectOption>
              </NativeSelect>
              <NativeSelect
                aria-label="Sort customers"
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as SortOption)}
              >
                <NativeSelectOption value="newest">Newest joined</NativeSelectOption>
                <NativeSelectOption value="oldest">Oldest joined</NativeSelectOption>
                <NativeSelectOption value="name">Name (A–Z)</NativeSelectOption>
                <NativeSelectOption value="shipments">Most shipments</NativeSelectOption>
              </NativeSelect>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="overflow-x-auto rounded-xl border border-border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/60">
                    <TableHead>Customer</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Shipments</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Joined</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[0, 1, 2, 3].map((row) => (
                    <TableRow key={row} aria-hidden="true">
                      <TableCell>
                        <Skeleton className="h-5 w-36" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-5 w-40" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-5 w-16" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-5 w-20" />
                      </TableCell>
                      <TableCell>
                        <Skeleton className="h-5 w-24" />
                      </TableCell>
                      <TableCell className="text-right">
                        <Skeleton className="ml-auto h-9 w-24" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : filtered.length === 0 ? (
            <Empty className="min-h-56 border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Users aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>No customers found</EmptyTitle>
                <EmptyDescription>
                  {search || statusFilter !== 'all'
                    ? 'Try clearing your search or status filter.'
                    : 'Registered Docket customers will appear here.'}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/60">
                    <TableHead>Customer</TableHead>
                    <TableHead>Contact &amp; Address</TableHead>
                    <TableHead>Shipments &amp; Tickets</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Joined</TableHead>
                    <TableHead className="text-right">Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((customer) => {
                    const customerShipments =
                      shipmentsByCustomer.get(customer.id) ?? []
                    const customerTickets =
                      ticketsByCustomer.get(customer.id) ?? []
                    const openTickets = customerTickets.filter(
                      (t) => t.status !== 'Resolved' && t.status !== 'Closed',
                    ).length
                    const isExpanded = expandedId === customer.id

                    return (
                      <Fragment key={customer.id}>
                        <TableRow
                          className="cursor-pointer transition-colors hover:bg-muted/40"
                          onClick={() => toggleExpanded(customer.id)}
                        >
                          <TableCell>
                            <div className="flex items-center gap-docket-sm">
                              <Avatar className="size-9 shrink-0 rounded-lg">
                                <AvatarFallback className="rounded-lg bg-secondary text-xs font-semibold text-secondary-foreground">
                                  {getInitials(customer.firstName, customer.lastName)}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <div className="font-semibold text-foreground">
                                  {customer.firstName} {customer.lastName}
                                </div>
                                <div className="truncate text-xs text-muted-foreground">
                                  {customer.email}
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="text-sm font-medium text-foreground">
                              {customer.phoneNumber || '–'}
                            </div>
                            <div className="max-w-xs truncate text-xs text-muted-foreground">
                              {customer.address || 'No address on file'}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-docket-xs">
                              <Badge variant="outline" className="tabular-nums">
                                {customerShipments.length}{' '}
                                {customerShipments.length === 1
                                  ? 'shipment'
                                  : 'shipments'}
                              </Badge>
                              {openTickets > 0 && (
                                <Badge
                                  variant="outline"
                                  className="border-warning/30 bg-(--warning-subtle) text-warning-foreground tabular-nums"
                                >
                                  {openTickets} open{' '}
                                  {openTickets === 1 ? 'ticket' : 'tickets'}
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <StatusBadge
                              status={customer.isActive ? 'Active' : 'Inactive'}
                            />
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                            {formatDate(customer.createdAt)}
                          </TableCell>
                          <TableCell
                            className="text-right"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <Button
                              type="button"
                              variant={isExpanded ? 'secondary' : 'outline'}
                              size="sm"
                              aria-expanded={isExpanded}
                              className="min-h-10"
                              onClick={() => toggleExpanded(customer.id)}
                            >
                              {isExpanded ? (
                                <ChevronUp
                                  data-icon="inline-start"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ChevronDown
                                  data-icon="inline-start"
                                  aria-hidden="true"
                                />
                              )}
                              <span>{isExpanded ? 'Hide' : 'View'}</span>
                            </Button>
                          </TableCell>
                        </TableRow>

                        {isExpanded && (
                          <TableRow className="bg-muted/30 hover:bg-muted/30">
                            <TableCell colSpan={6} className="p-docket-lg">
                              <div className="flex flex-col gap-docket-lg">
                                <div className="flex flex-wrap items-center justify-between gap-docket-md">
                                  <div className="flex flex-wrap items-center gap-docket-sm">
                                    <span className="font-heading text-base font-semibold text-foreground">
                                      {customer.firstName} {customer.lastName}
                                    </span>
                                    <StatusBadge
                                      status={customer.isActive ? 'Active' : 'Inactive'}
                                    />
                                    <Badge variant="outline">{customer.role}</Badge>
                                  </div>
                                  <Button
                                    type="button"
                                    variant={
                                      customer.isActive ? 'destructive' : 'default'
                                    }
                                    className="min-h-11"
                                    disabled={busy}
                                    onClick={() => setConfirmTarget(customer)}
                                  >
                                    {customer.isActive ? (
                                      <>
                                        <ShieldBan
                                          data-icon="inline-start"
                                          aria-hidden="true"
                                        />
                                        <span>Deactivate account</span>
                                      </>
                                    ) : (
                                      <>
                                        <ShieldCheck
                                          data-icon="inline-start"
                                          aria-hidden="true"
                                        />
                                        <span>Activate account</span>
                                      </>
                                    )}
                                  </Button>
                                </div>

                                <dl className="grid gap-docket-md rounded-xl border border-border bg-card p-docket-md text-sm sm:grid-cols-2 lg:grid-cols-3">
                                  <div>
                                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                      <UserCheck
                                        className="size-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Customer ID</span>
                                    </dt>
                                    <dd className="mt-1 font-mono text-xs break-all text-foreground">
                                      {customer.id}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                      <Mail
                                        className="size-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Email</span>
                                    </dt>
                                    <dd className="mt-1 font-medium break-all text-foreground">
                                      {customer.email}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                      <Phone
                                        className="size-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Phone number</span>
                                    </dt>
                                    <dd className="mt-1 font-medium text-foreground">
                                      {customer.phoneNumber || '–'}
                                    </dd>
                                  </div>
                                  <div className="sm:col-span-2 lg:col-span-1">
                                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                      <MapPin
                                        className="size-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Address</span>
                                    </dt>
                                    <dd className="mt-1 font-medium break-words text-foreground">
                                      {customer.address || 'No address on file'}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                      <Calendar
                                        className="size-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Joined</span>
                                    </dt>
                                    <dd className="mt-1 font-medium text-foreground">
                                      {formatDate(customer.createdAt, true)}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                      <Camera
                                        className="size-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Profile photo</span>
                                    </dt>
                                    <dd className="mt-1 font-medium text-foreground">
                                      {customer.profilePhotoVersion
                                        ? 'Uploaded'
                                        : 'Not uploaded'}
                                    </dd>
                                  </div>
                                </dl>

                                <Separator />

                                <div className="grid gap-docket-lg lg:grid-cols-2">
                                  <section className="space-y-docket-sm">
                                    <h3 className="flex items-center gap-2 font-heading text-sm font-semibold tracking-wide text-muted-foreground uppercase">
                                      <Package
                                        className="size-4"
                                        aria-hidden="true"
                                      />
                                      <span>
                                        Shipments ({customerShipments.length})
                                      </span>
                                    </h3>
                                    {customerShipments.length === 0 ? (
                                      <p className="rounded-xl border border-dashed border-border bg-card p-docket-md text-sm text-muted-foreground">
                                        No shipments associated with this customer yet.
                                      </p>
                                    ) : (
                                      <div className="space-y-docket-sm">
                                        {customerShipments.map((shipment) => {
                                          const isSender =
                                            shipment.customerId === customer.id
                                          return (
                                            <div
                                              key={shipment.id}
                                              className="flex flex-wrap items-center justify-between gap-docket-sm rounded-xl border border-border bg-card p-docket-md text-sm"
                                            >
                                              <div className="min-w-0 space-y-1">
                                                <div className="flex flex-wrap items-center gap-docket-xs">
                                                  <span className="font-mono font-semibold text-foreground">
                                                    {shipment.trackingNumber}
                                                  </span>
                                                  <Badge variant="outline">
                                                    {isSender
                                                      ? 'Sender'
                                                      : 'Receiver'}
                                                  </Badge>
                                                  <StatusBadge
                                                    status={shipment.status}
                                                  />
                                                </div>
                                                <div className="text-xs text-muted-foreground">
                                                  {shipment.recipientName} ·{' '}
                                                  {shipment.city},{' '}
                                                  {shipment.state} · Expected{' '}
                                                  {formatDate(
                                                    shipment.expectedDeliveryDate,
                                                  )}
                                                </div>
                                              </div>
                                              <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="min-h-10"
                                                onClick={() =>
                                                  navigate(
                                                    `/shipments/${encodeURIComponent(shipment.id)}`,
                                                  )
                                                }
                                              >
                                                <span>Inspect</span>
                                                <ArrowUpRight
                                                  data-icon="inline-end"
                                                  aria-hidden="true"
                                                />
                                              </Button>
                                            </div>
                                          )
                                        })}
                                      </div>
                                    )}
                                  </section>

                                  <section className="space-y-docket-sm">
                                    <div className="flex items-center justify-between">
                                      <h3 className="flex items-center gap-2 font-heading text-sm font-semibold tracking-wide text-muted-foreground uppercase">
                                        <LifeBuoy
                                          className="size-4"
                                          aria-hidden="true"
                                        />
                                        <span>
                                          Support Tickets ({customerTickets.length})
                                        </span>
                                      </h3>
                                      {customerTickets.length > 0 && (
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => navigate('/tickets')}
                                        >
                                          <span>Open ticket workspace</span>
                                          <ArrowUpRight
                                            data-icon="inline-end"
                                            aria-hidden="true"
                                          />
                                        </Button>
                                      )}
                                    </div>
                                    {customerTickets.length === 0 ? (
                                      <p className="rounded-xl border border-dashed border-border bg-card p-docket-md text-sm text-muted-foreground">
                                        No support tickets linked to this
                                        customer&apos;s shipments.
                                      </p>
                                    ) : (
                                      <div className="space-y-docket-sm">
                                        {customerTickets.map((ticket) => (
                                          <div
                                            key={ticket.ticketId}
                                            className="space-y-1.5 rounded-xl border border-border bg-card p-docket-md text-sm"
                                          >
                                            <div className="flex flex-wrap items-center justify-between gap-docket-xs">
                                              <span className="font-mono text-xs font-semibold text-muted-foreground">
                                                {ticket.ticketNumber}
                                              </span>
                                              <div className="flex flex-wrap items-center gap-docket-xs">
                                                <SeverityBadge
                                                  severity={ticket.severity}
                                                />
                                                <StatusBadge
                                                  status={ticket.status}
                                                />
                                              </div>
                                            </div>
                                            <div className="font-medium text-foreground">
                                              {ticket.title}
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </section>
                                </div>
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog
        open={Boolean(confirmTarget)}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirmTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmTarget?.isActive
                ? 'Deactivate customer account?'
                : 'Activate customer account?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmTarget?.isActive
                ? `Deactivating ${confirmTarget.firstName} ${confirmTarget.lastName} will immediately revoke their active sessions and block sign-in until reactivated.`
                : `Activating ${confirmTarget?.firstName} ${confirmTarget?.lastName} will restore their ability to sign in and manage shipments.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={confirmTarget?.isActive ? 'destructive' : 'default'}
              disabled={busy}
              onClick={() => {
                if (confirmTarget) void toggleCustomerStatus(confirmTarget)
              }}
            >
              {confirmTarget?.isActive ? 'Deactivate' : 'Activate'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
