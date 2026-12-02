import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Package, PackageCheck, Pencil, Plus, Search } from 'lucide-react';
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
import type { LoginResponse } from '../types/auth';
import { isShipmentEditable, type ShipmentStatus, type ShipmentSummary } from '../types/shipment';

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
            <CardTitle className="break-all text-base">
              {shipment.trackingNumber}
            </CardTitle>
          </div>
          <Badge variant={getStatusVariant(shipment.status)}>{formatStatus(shipment.status)}</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground">
            <MapPin aria-hidden="true" />
          </span>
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

        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-4">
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
        {isShipmentEditable(shipment.status) && (
          <Button asChild variant="subtle">
            <Link to={`/shipments/${shipment.id}/edit`}>
              <Pencil data-icon="inline-start" aria-hidden="true" />
              Edit shipment
            </Link>
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}

export function ShipmentsPage({ session, onSignOut }: ShipmentsPageProps) {
  const [shipments, setShipments] = useState<ShipmentSummary[]>([]);
  const [search, setSearch] = useState('');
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

  const filteredShipments = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return shipments;

    return shipments.filter((shipment) =>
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
  }, [search, shipments]);

  return (
    <div className="min-h-svh bg-page-background lg:pl-[280px]">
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
        <div className="relative mb-docket-xl flex flex-col gap-docket-lg">
          <div className="hidden justify-end lg:absolute lg:right-0 lg:top-0 lg:flex">
            <Button asChild>
              <Link to="/shipments/new">
                <Plus data-icon="inline-start" aria-hidden="true" />
                Create shipment
              </Link>
            </Button>
          </div>
          <div className="flex flex-col items-center gap-docket-sm text-center">
            <span className="grid size-12 place-items-center rounded-xl bg-secondary text-secondary-foreground" aria-hidden="true">
              <Package className="size-6" />
            </span>
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
              My shipments
            </h1>
            <p className="text-sm text-muted-foreground">
              Check delivery status and review your recent shipments.
            </p>
          </div>
            <p className="sr-only" aria-live="polite">
              {filteredShipments.length} {filteredShipments.length === 1 ? 'shipment' : 'shipments'} shown
            </p>
        </div>

        <section aria-label="Shipment list">
          <div className="mx-auto mb-docket-xl w-full max-w-[425px]">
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
            <p className="py-12 text-center text-sm text-muted-foreground" role="status">
              Loading shipments…
            </p>
          ) : filteredShipments.length > 0 ? (
            <div className="grid grid-cols-1 gap-docket-lg md:grid-cols-2">
              {filteredShipments.map((shipment) => (
                <ShipmentCard key={shipment.id} shipment={shipment} />
              ))}
            </div>
          ) : shipments.length > 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="font-semibold">No shipments match that search</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Try a tracking number, recipient name, or destination city.
                </p>
              </CardContent>
            </Card>
          ) : !error ? (
            <Card>
              <CardContent className="flex flex-col items-center py-12 text-center">
                <span className="mb-4 grid size-12 place-items-center rounded-xl bg-secondary text-secondary-foreground">
                  <PackageCheck aria-hidden="true" />
                </span>
                <p className="font-semibold">No shipments yet</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Shipments for your account will appear here.
                </p>
              </CardContent>
            </Card>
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
