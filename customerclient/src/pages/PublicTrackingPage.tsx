import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { LoaderCircle, Package, Search } from 'lucide-react';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '../components/ui/input-group';
import { Skeleton } from '../components/ui/skeleton';
import { PortalHeader } from '../components/PortalHeader';
import { cn } from '../lib/utils';
import type { LoginResponse } from '../types/auth';
import { trackShipment } from '../api/shipmentApi';
import { AuthApiError } from '../api/authApi';
import type { PublicTrackingResponse, ShipmentStatus } from '../types/shipment';

function formatStatus(status: string): string {
  return status.replace(/([a-z])([A-Z])/g, '$1 $2');
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function statusBadgeVariant(
  status: ShipmentStatus,
): 'default' | 'success' | 'muted' | 'outline' {
  if (status === 'Delivered' || status === 'Returned') return 'success';
  if (status === 'InTransit' || status === 'OutForDelivery') return 'default';
  if (status === 'DeliveryFailed' || status === 'Rescheduled' || status === 'ReturnInitiated') {
    return 'outline';
  }
  return 'muted';
}

function getTrackingError(error: unknown): string {
  if (error instanceof AuthApiError && error.statusCode === 404) {
    return 'No shipment matched that tracking number. Check the number and try again.';
  }

  return error instanceof AuthApiError
    ? error.message
    : 'Tracking details could not be loaded. Please try again.';
}

function TrackingResult({ tracking }: { tracking: PublicTrackingResponse }) {
  const history = [...tracking.history].sort(
    (first, second) => Date.parse(second.occurredAt) - Date.parse(first.occurredAt),
  );

  return (
    <div className="flex flex-col gap-docket-lg" aria-live="polite">
      <Card>
        <CardHeader>
          <CardDescription>Tracking number</CardDescription>
          <CardTitle className="break-all font-mono text-xl">{tracking.trackingNumber}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-6 sm:grid-cols-3">
          <div>
            <p className="text-sm text-muted-foreground">Current status</p>
            <Badge className="mt-2" variant={statusBadgeVariant(tracking.status)}>
              {formatStatus(tracking.status)}
            </Badge>
            <p className="mt-2 text-sm text-muted-foreground">
              Updated {formatDateTime(tracking.statusUpdatedAt)}
            </p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Expected delivery</p>
            <p className="mt-2 font-semibold">{formatDateTime(tracking.expectedDeliveryDate)}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Destination</p>
            <p className="mt-2 font-semibold">
              {[tracking.city, tracking.state, tracking.country].filter(Boolean).join(', ')}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tracking history</CardTitle>
          <CardDescription>Latest shipment updates, newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No tracking updates have been recorded yet.</p>
          ) : (
            <ol className="flex flex-col">
              {history.map((item, index) => (
                <li key={item.id} className="relative flex gap-4 pb-6 last:pb-0">
                  <span className="relative flex w-3 shrink-0 justify-center">
                    {index < history.length - 1 && (
                      <span className="absolute top-3 h-full w-px bg-border" aria-hidden="true" />
                    )}
                    <span
                      className="relative mt-1 size-2.5 rounded-full bg-docket-accent ring-4 ring-background"
                      aria-hidden="true"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant={statusBadgeVariant(item.status)}>{formatStatus(item.status)}</Badge>
                      <time className="text-sm text-muted-foreground" dateTime={item.occurredAt}>
                        {formatDateTime(item.occurredAt)}
                      </time>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function PublicTrackingPage({ session, onSignOut }: {
  session: LoginResponse | null;
  onSignOut: () => Promise<void>;
}) {
  const [trackingNumber, setTrackingNumber] = useState('');
  const [tracking, setTracking] = useState<PublicTrackingResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedTrackingNumber = trackingNumber.trim();
    if (!normalizedTrackingNumber) {
      setError('Enter a tracking number to continue.');
      setTracking(null);
      return;
    }

    setHasSearched(true);
    setTracking(null);
    setError(null);
    setIsSearching(true);
    try {
      const result = await trackShipment(normalizedTrackingNumber);
      setTracking(result);
    } catch (requestError) {
      setError(getTrackingError(requestError));
    } finally {
      setIsSearching(false);
    }
  };

  const isCompactTop = hasSearched || isSearching || tracking !== null;

  return (
    <div className={cn('flex min-h-svh flex-col bg-page-background', session && 'portal-shell')}>
      <a
        href="#main-content"
        className="sr-only z-50 rounded-xl bg-background px-4 py-3 font-semibold text-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:ring-[3px] focus:ring-ring/20"
      >
        Skip to content
      </a>
      {session ? <PortalHeader session={session} activePage="track" onSignOut={onSignOut} /> : <header className="border-b border-border bg-background">
        <div className="mx-auto flex min-h-[76px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5 text-foreground no-underline">
            <span className="grid size-10 place-items-center rounded-xl bg-docket-accent font-display text-lg font-bold text-white">
              D
            </span>
            <span className="font-display text-xl font-bold tracking-tight">Docket</span>
          </Link>
          <Button asChild variant="outline">
            <Link to="/login">Sign in</Link>
          </Button>
        </div>
      </header>}

      <main
        id="main-content"
        className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-docket-md py-docket-xl sm:px-docket-lg lg:px-docket-xl"
      >
        <div
          aria-hidden="true"
          className={cn(
            'shrink-0 transition-[height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
            isCompactTop ? 'h-0' : 'h-[16svh] sm:h-[22svh]',
          )}
        />

        <section className="mx-auto flex w-full max-w-xl flex-col items-center text-center">
          <div className="mb-docket-md grid size-12 place-items-center rounded-2xl bg-secondary text-primary">
            <Search className="size-5" aria-hidden="true" />
          </div>

          <h1 className="font-display text-3xl font-bold tracking-[-0.04em] text-foreground sm:text-4xl">
            Track a shipment
          </h1>
          <p className="mt-docket-sm text-sm text-muted-foreground sm:text-base">
            Enter your tracking number to view real-time delivery status and updates.
          </p>

          <form onSubmit={handleSubmit} className="mt-docket-lg w-full" aria-label="Track a shipment">
            <InputGroup className="h-14 rounded-full border-border bg-background px-2 shadow-card">
              <InputGroupAddon align="inline-start" className="pl-3 text-muted-foreground">
                <Package className="size-5" aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                id="tracking-number"
                name="trackingNumber"
                type="search"
                aria-label="Tracking number"
                placeholder="DKT-XXXXXXXXXX"
                autoComplete="off"
                maxLength={50}
                value={trackingNumber}
                onChange={(event) => {
                  setTrackingNumber(event.target.value);
                  setError(null);
                }}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'tracking-error' : undefined}
                disabled={isSearching}
                className="h-full text-base [&::-webkit-search-cancel-button]:hidden"
              />
              <InputGroupAddon align="inline-end" className="pr-1">
                <Button
                  type="submit"
                  size="icon"
                  disabled={isSearching}
                  aria-label={isSearching ? 'Searching shipment' : 'Search shipment'}
                  className="size-10 rounded-full"
                >
                  {isSearching ? (
                    <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  ) : (
                    <Search className="size-4" aria-hidden="true" />
                  )}
                </Button>
              </InputGroupAddon>
            </InputGroup>

            {error && (
              <p id="tracking-error" className="mt-docket-sm text-sm font-medium text-destructive" role="alert">
                {error}
              </p>
            )}
          </form>
        </section>

        {isCompactTop && (
          <section className="mx-auto mt-docket-xl w-full max-w-3xl">
            {isSearching ? (
              <div className="tracking-result-enter flex flex-col gap-docket-lg" role="status" aria-label="Loading tracking details">
                <Skeleton className="h-44 w-full rounded-2xl" />
                <Skeleton className="h-56 w-full rounded-2xl" />
              </div>
            ) : tracking ? (
              <div key={tracking.trackingNumber} className="tracking-result-enter">
                <TrackingResult tracking={tracking} />
              </div>
            ) : null}
          </section>
        )}
      </main>
    </div>
  );
}
