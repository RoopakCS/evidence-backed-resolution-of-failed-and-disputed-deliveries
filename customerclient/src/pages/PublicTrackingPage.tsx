import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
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
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '../components/ui/field';
import { Input } from '../components/ui/input';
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
    <div className="mt-6 flex flex-col gap-6" aria-live="polite">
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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedTrackingNumber = trackingNumber.trim();
    if (!normalizedTrackingNumber) {
      setError('Enter a tracking number to continue.');
      setTracking(null);
      return;
    }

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

  return (
    <div className={cn('min-h-svh bg-page-background', session && 'lg:pl-[280px]')}>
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
        className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8"
      >
        <div className="mb-7">
          <p className="mb-2 text-sm font-semibold text-docket-accent">PUBLIC TRACKING</p>
          <h1 className="font-display text-3xl font-bold tracking-[-0.04em] sm:text-4xl">
            Track a shipment
          </h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Enter your tracking number to see delivery progress. Public tracking does not show recipient
            contact details or a street address.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Find your shipment</CardTitle>
            <CardDescription>Use the tracking number provided when the shipment was created.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit}>
              <FieldGroup className="sm:flex-row sm:items-end">
                <Field className="flex-1">
                  <FieldLabel htmlFor="tracking-number">Tracking number</FieldLabel>
                  <Input
                    id="tracking-number"
                    name="trackingNumber"
                    type="search"
                    placeholder="DKT-XXXXXXXXXX"
                    autoComplete="off"
                    maxLength={50}
                    value={trackingNumber}
                    onChange={(event) => {
                      setTrackingNumber(event.target.value);
                      setTracking(null);
                      setError(null);
                    }}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'tracking-error' : 'tracking-help'}
                    required
                    disabled={isSearching}
                  />
                  {!error && (
                    <FieldDescription id="tracking-help">
                      The number is not case-sensitive.
                    </FieldDescription>
                  )}
                  {error && (
                    <p id="tracking-error" className="text-sm font-medium text-destructive" role="alert">
                      {error}
                    </p>
                  )}
                </Field>
                <Button type="submit" className="w-full sm:w-auto" disabled={isSearching}>
                  {isSearching ? 'Searching…' : 'Track shipment'}
                </Button>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>

        {tracking && <TrackingResult tracking={tracking} />}
      </main>
    </div>
  );
}
