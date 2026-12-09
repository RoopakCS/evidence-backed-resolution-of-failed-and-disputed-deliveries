import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, PackageCheck, Plus, Search } from 'lucide-react';
import { AuthApiError } from '../api/authApi';
import { getMyShipments } from '../api/shipmentApi';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '../components/ui/card';
import { InputGroup, InputGroupAddon, InputGroupInput } from '../components/ui/input-group';
import { PortalHeader } from '../components/PortalHeader';
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription } from '../components/ui/empty';
import { Skeleton } from '../components/ui/skeleton';
import { Separator } from '../components/ui/separator';
import type { LoginResponse } from '../types/auth';
import { type ShipmentStatus, type ShipmentSummary } from '../types/shipment';

const PAGE_SIZE = 20;

interface ShipmentsPageProps {
  session: LoginResponse;
  onSignOut: () => Promise<void>;
}

function formatStatus(status: ShipmentStatus): string {
  return status.replace(/([a-z])([A-Z])/g, '$1 $2');
}

function getStatusVariant(status: ShipmentStatus): 'default' | 'success' | 'muted' | 'outline' {
  if (status === 'Delivered' || status === 'Returned') return 'success';
  if (status === 'InTransit' || status === 'OutForDelivery') return 'default';
  if (status === 'DeliveryFailed' || status === 'Rescheduled' || status === 'ReturnInitiated') {
    return 'outline';
  }
  return 'muted';
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';

  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function ShipmentCard({ shipment }: { shipment: ShipmentSummary }) {
  return (
    <Card className="h-full min-w-0">
      <CardHeader className="pb-docket-md">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="break-all tabular-nums">
              {shipment.trackingNumber}
            </CardTitle>
            {shipment.callerRole && (shipment.callerRole === 'Sender' || shipment.callerRole === 'Receiver') && (
              <Badge variant={shipment.callerRole === 'Receiver' ? 'default' : 'muted'} className="mt-1.5">
                {shipment.callerRole}
              </Badge>
            )}
          </div>
          <Badge variant={getStatusVariant(shipment.status)}>{formatStatus(shipment.status)}</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-start gap-3">
          <MapPin className="mt-docket-xs size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-semibold wrap-anywhere">{shipment.recipientName}</p>
            <p className="text-sm text-muted-foreground wrap-anywhere">
              {[shipment.city, shipment.state].filter(Boolean).join(', ')}
            </p>
            <p className="text-xs text-muted-foreground">
              {[shipment.postalCode, shipment.country].filter(Boolean).join(' ')}
            </p>
          </div>
        </div>

        <Separator className="my-docket-md" />
        <div className="grid grid-cols-2 gap-docket-md tabular-nums">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Expected delivery</p>
            <p className="mt-1 text-sm font-semibold">{formatDate(shipment.expectedDeliveryDate)}</p>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">Shipment created</p>
            <p className="mt-1 text-sm font-semibold">{formatDate(shipment.createdAt)}</p>
          </div>
        </div>
      </CardContent>
      <CardFooter className="mt-auto flex-wrap justify-between gap-docket-sm border-t border-border pt-docket-md">
        <Button asChild variant="outline">
          <Link to={`/shipments/${shipment.id}`}>View details</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}

export function ShipmentsPage({ session, onSignOut }: ShipmentsPageProps) {
  const [shipments, setShipments] = useState<ShipmentSummary[]>([]);
  const [roleFilter, setRoleFilter] = useState<'all' | 'sender' | 'receiver'>('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'expected' | 'tracking'>('newest');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryRequest, setRetryRequest] = useState({ page: 1, append: false });

  const loadShipments = useCallback(async (requestedPage: number, append: boolean) => {
    setRetryRequest({ page: requestedPage, append });
    setError(null);
    if (append) {
      setIsLoadingMore(true);
    } else {
      setIsLoading(true);
    }

    try {
      const results = await getMyShipments(requestedPage, PAGE_SIZE);
      setShipments((current) => (append ? [...current, ...results] : results));
      setPage(requestedPage);
      setHasMore(results.length === PAGE_SIZE);
    } catch (loadError) {
      setError(
        loadError instanceof AuthApiError
          ? loadError.message
          : 'Unable to load your shipments. Please try again.',
      );
    } finally {
      setIsLoading(false);
      setIsLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const results = await getMyShipments(1, PAGE_SIZE);
        if (!active) return;
        setShipments(results);
        setHasMore(results.length === PAGE_SIZE);
      } catch (loadError) {
        if (!active) return;
        setError(
          loadError instanceof AuthApiError
            ? loadError.message
            : 'Unable to load your shipments. Please try again.',
        );
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const roleCounts = useMemo(() => {
    let sent = 0;
    let receiving = 0;
    for (const shipment of shipments) {
      if (shipment.callerRole === 'Receiver') receiving += 1;
      else sent += 1;
    }
    return { all: shipments.length, sent, receiving };
  }, [shipments]);

  const availableStatuses = useMemo(() => [...new Set(shipments.map(shipment => shipment.status))].sort(), [shipments]);

  const filteredShipments = useMemo(() => {
    const byRole = shipments.filter((shipment) => {
      if (roleFilter === 'sender') return shipment.callerRole !== 'Receiver';
      if (roleFilter === 'receiver') return shipment.callerRole === 'Receiver';
      return true;
    });

    const query = search.trim().toLocaleLowerCase();
    const bySearch = !query ? byRole : byRole.filter((shipment) =>
      [
        shipment.trackingNumber,
        shipment.recipientName,
        shipment.city,
        shipment.state,
        shipment.country,
      ]
        .join(' ')
        .toLocaleLowerCase()
        .includes(query),
    );
    const filtered = bySearch.filter(shipment => statusFilter === 'all' || shipment.status === statusFilter);
    return [...filtered].sort((a, b) => sortOrder === 'tracking'
      ? a.trackingNumber.localeCompare(b.trackingNumber)
      : sortOrder === 'expected'
        ? Date.parse(a.expectedDeliveryDate) - Date.parse(b.expectedDeliveryDate)
        : sortOrder === 'oldest'
          ? Date.parse(a.createdAt) - Date.parse(b.createdAt)
          : Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [roleFilter, search, shipments, statusFilter, sortOrder]);

  return (
    <div className="min-h-svh bg-page-background portal-shell">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-xl bg-background px-4 py-3 font-semibold text-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:ring-[3px] focus:ring-ring/20"
      >
        Skip to content
      </a>
      <PortalHeader
        session={session}
        activePage="shipments"
        onSignOut={onSignOut}
        mobileActions={(
          <Button asChild>
            <Link to="/shipments/new">
              <Plus data-icon="inline-start" aria-hidden="true" />
              Create shipment
            </Link>
          </Button>
        )}
      />

      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl px-docket-md pt-docket-sm pb-docket-lg sm:px-docket-lg lg:px-docket-2xl lg:py-docket-xl"
      >
        <div className="mb-docket-xl flex flex-col gap-docket-lg lg:flex-row-reverse lg:items-center lg:justify-between">
          <div className="hidden lg:flex">
            <Button asChild>
              <Link to="/shipments/new">
                <Plus data-icon="inline-start" aria-hidden="true" />
                Create shipment
              </Link>
            </Button>
          </div>
          <div className="flex flex-col gap-docket-sm">
            <h1 className="font-display text-2xl font-medium sm:text-3xl">
              My shipments
            </h1>
            <p className="text-sm text-muted-foreground">
              Delivery status, instructions, and proof for your parcels
            </p>
          </div>
            <p className="sr-only" aria-live="polite">
              {filteredShipments.length} {filteredShipments.length === 1 ? 'shipment' : 'shipments'} shown
            </p>
        </div>

        <section aria-label="Shipment list">
          <div className="mb-docket-lg flex flex-col gap-docket-md sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="Filter shipments by role"
              className="inline-flex w-full flex-wrap gap-1 rounded-xl border border-border bg-background p-1 sm:w-auto"
            >
              {([
                { id: 'all', label: 'All', count: roleCounts.all },
                { id: 'sender', label: 'Sent by me', count: roleCounts.sent },
                { id: 'receiver', label: 'Receiving', count: roleCounts.receiving },
              ] as const).map((tab) => {
                const selected = roleFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setRoleFilter(tab.id)}
                    className={`inline-flex min-h-9 flex-1 items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors sm:flex-initial ${
                      selected
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-xs tabular-nums ${
                        selected
                          ? 'bg-primary-foreground/20 text-primary-foreground'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-docket-sm">
              <label className="grid gap-docket-xs text-sm text-muted-foreground">Status
                <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="min-h-11 rounded-lg border border-border bg-background px-docket-sm text-foreground">
                  <option value="all">All statuses</option>{availableStatuses.map(status => <option key={status} value={status}>{formatStatus(status)}</option>)}
                </select>
              </label>
              <label className="grid gap-docket-xs text-sm text-muted-foreground">Sort
                <select value={sortOrder} onChange={event => setSortOrder(event.target.value as typeof sortOrder)} className="min-h-11 rounded-lg border border-border bg-background px-docket-sm text-foreground">
                  <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="expected">Expected delivery</option><option value="tracking">Tracking number</option>
                </select>
              </label>
            </div>
            <div className="w-full sm:max-w-sm">
              <label htmlFor="shipment-search" className="sr-only">
                Search shipments
              </label>
              <InputGroup className="h-11 rounded-xl border-border bg-background shadow-xs">
                <InputGroupAddon className="pl-docket-md"><Search aria-hidden="true" /></InputGroupAddon>
                <InputGroupInput
                className="h-full pr-docket-md py-docket-sm placeholder:text-muted-foreground"
                id="shipment-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Tracking number, recipient, or city"
                aria-describedby="shipment-search-help"
                />
              </InputGroup>
              <p id="shipment-search-help" className="sr-only">
                Search loaded shipments. Load more to include older shipments.
              </p>
            </div>
          </div>

          {error && (
            <Alert variant="destructive" role="alert" className="mb-6 flex items-center justify-between gap-4">
              <span>{error}</span>
              <Button
                type="button"
                variant="outline"
                onClick={() => void loadShipments(retryRequest.page, retryRequest.append)}
              >
                Retry
              </Button>
            </Alert>
          )}

          {isLoading ? (
            <div className="grid gap-docket-lg md:grid-cols-2" role="status">
              <span className="sr-only">Loading shipments…</span>
              {[0, 1].map(item => <Card key={item}><CardHeader><Skeleton className="h-5 w-2/3" /></CardHeader><CardContent className="flex flex-col gap-docket-md"><Skeleton className="h-12 w-full" /><Skeleton className="h-5 w-1/2" /></CardContent></Card>)}
            </div>
          ) : filteredShipments.length > 0 ? (
            <div className="grid grid-cols-1 gap-docket-lg md:grid-cols-2">
              {filteredShipments.map((shipment) => (
                <ShipmentCard key={shipment.id} shipment={shipment} />
              ))}
            </div>
          ) : shipments.length > 0 ? (
            <Empty className="py-docket-2xl">
              <EmptyHeader>
                <EmptyTitle>
                  {search.trim()
                    ? 'No shipments match that search'
                    : roleFilter === 'receiver'
                      ? 'No receiving shipments yet'
                      : 'No sent shipments yet'}
                </EmptyTitle>
                <EmptyDescription>
                  {search.trim()
                    ? 'Try a tracking number, recipient name, or destination city'
                    : roleFilter === 'receiver'
                      ? 'Shipments you claim via a sender share link will appear here'
                      : 'Shipments you create will appear here'}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : !error ? (
            <Empty className="py-docket-2xl"><EmptyHeader><EmptyMedia variant="icon"><PackageCheck aria-hidden="true" /></EmptyMedia><EmptyTitle>No shipments yet</EmptyTitle><EmptyDescription>Shipments for your account will appear here</EmptyDescription></EmptyHeader></Empty>
          ) : null}

          {hasMore && !error && (
            <div className="mt-6 flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => void loadShipments(page + 1, true)}
                disabled={isLoadingMore}
              >
                {isLoadingMore ? 'Loading shipments…' : 'Load more shipments'}
              </Button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
