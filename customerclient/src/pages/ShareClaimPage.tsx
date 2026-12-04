import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, LoaderCircle, Package, ShieldAlert, UserCheck } from 'lucide-react';
import { AuthApiError } from '../api/authApi';
import { claimShareLink, getSharePreview } from '../api/shipmentApi';
import { PortalHeader } from '../components/PortalHeader';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Skeleton } from '../components/ui/skeleton';
import { cn } from '../lib/utils';
import type { LoginResponse } from '../types/auth';
import type { PublicSharePreview, ShipmentStatus } from '../types/shipment';

interface ShareClaimPageProps {
  session: LoginResponse | null;
  onSignOut: () => Promise<void>;
}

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

function statusBadgeVariant(status: ShipmentStatus): 'default' | 'success' | 'muted' | 'outline' {
  if (status === 'Delivered' || status === 'Returned') return 'success';
  if (status === 'InTransit' || status === 'OutForDelivery') return 'default';
  if (status === 'DeliveryFailed' || status === 'Rescheduled' || status === 'ReturnInitiated') {
    return 'outline';
  }
  return 'muted';
}

export function ShareClaimPage({ session, onSignOut }: ShareClaimPageProps) {
  const { token = '' } = useParams();
  const navigate = useNavigate();

  const [preview, setPreview] = useState<PublicSharePreview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isClaiming, setIsClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError('This share link is missing a valid token.');
      setIsLoading(false);
      return;
    }

    let active = true;
    setIsLoading(true);
    setError(null);

    void getSharePreview(token)
      .then((data) => {
        if (active) setPreview(data);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof AuthApiError && err.statusCode === 404) {
          setError('This share link is invalid or has been revoked by the sender.');
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load shipment preview.');
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!session || !token || isLoading || error) return;

    let active = true;
    setIsClaiming(true);
    setClaimError(null);

    void claimShareLink(token)
      .then((shipment) => {
        if (!active) return;
        navigate(`/shipments/${encodeURIComponent(shipment.id)}?claimed=1`, { replace: true });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setClaimError(err instanceof Error ? err.message : 'Unable to claim this shipment.');
        setIsClaiming(false);
      });

    return () => {
      active = false;
    };
  }, [session, token, isLoading, error, navigate]);

  const encodedToken = encodeURIComponent(token);

  return (
    <div className={cn('flex min-h-svh flex-col bg-page-background', session && 'portal-shell')}>
      {session ? (
        <PortalHeader session={session} activePage="shipments" onSignOut={onSignOut} />
      ) : (
        <header className="border-b border-border bg-background">
          <div className="mx-auto flex min-h-[76px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <Link to="/" className="flex items-center gap-2.5 text-foreground no-underline">
              <span className="grid size-10 place-items-center rounded-xl bg-primary font-display text-lg font-bold text-primary-foreground">
                D
              </span>
              <span className="font-display text-xl font-semibold">Docket</span>
            </Link>
            <div className="flex items-center gap-2">
              <Button asChild variant="ghost">
                <Link to={`/login?claimToken=${encodedToken}`}>Sign in</Link>
              </Button>
              <Button asChild>
                <Link to={`/register?claimToken=${encodedToken}`}>Register</Link>
              </Button>
            </div>
          </div>
        </header>
      )}

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-docket-lg px-docket-md py-docket-xl sm:px-docket-lg">
        {isLoading ? (
          <div className="flex flex-col gap-docket-lg" role="status" aria-label="Loading shared shipment">
            <Skeleton className="h-44 w-full rounded-2xl" />
            <Skeleton className="h-52 w-full rounded-2xl" />
          </div>
        ) : error ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="size-5 text-destructive" aria-hidden="true" />
                Share link unavailable
              </CardTitle>
              <CardDescription>{error}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              <Button asChild variant="outline">
                <Link to="/track">Track by tracking number</Link>
              </Button>
              {session && (
                <Button asChild>
                  <Link to="/shipments">Go to my shipments</Link>
                </Button>
              )}
            </CardContent>
          </Card>
        ) : preview ? (
          <>
            {isClaiming && (
              <Alert className="flex items-center gap-3">
                <LoaderCircle className="size-4 animate-spin text-primary" aria-hidden="true" />
                <span>Confirming you as the receiver and opening shipment details...</span>
              </Alert>
            )}

            {claimError && (
              <Alert variant="destructive" className="flex flex-col gap-3">
                <p>{claimError}</p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/track?trackingNumber=${encodeURIComponent(preview.trackingNumber)}`}>
                      View public tracking
                    </Link>
                  </Button>
                  <Button asChild size="sm">
                    <Link to="/shipments">Go to my shipments</Link>
                  </Button>
                </div>
              </Alert>
            )}

            {!session && (
              <Card className="border-primary/30 bg-secondary/40">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-xl">
                    {preview.isClaimed ? (
                      <>
                        <UserCheck className="size-5 text-primary" aria-hidden="true" />
                        Shipment already claimed
                      </>
                    ) : (
                      <>
                        <Package className="size-5 text-primary" aria-hidden="true" />
                        You&apos;ve been invited to track &amp; manage this delivery
                      </>
                    )}
                  </CardTitle>
                  <CardDescription>
                    {preview.isClaimed
                      ? 'A receiver has already claimed this shipment. You can still view its public tracking status below.'
                      : 'Register or sign in to claim this shipment as the receiver. Once claimed, you can add delivery instructions, view delivery attempts and proof, open tickets, and chat with the AI assistant.'}
                  </CardDescription>
                </CardHeader>
                {!preview.isClaimed && (
                  <CardContent className="flex flex-wrap gap-3">
                    <Button asChild>
                      <Link to={`/register?claimToken=${encodedToken}`}>Register to claim shipment</Link>
                    </Button>
                    <Button asChild variant="outline">
                      <Link to={`/login?claimToken=${encodedToken}`}>Sign in to claim</Link>
                    </Button>
                  </CardContent>
                )}
              </Card>
            )}

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardDescription>Tracking number</CardDescription>
                    <CardTitle className="break-all font-mono text-xl">{preview.trackingNumber}</CardTitle>
                  </div>
                  {preview.isClaimed && (
                    <Badge variant="success" className="gap-1">
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      Receiver confirmed
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="grid gap-6 sm:grid-cols-3">
                <div>
                  <p className="text-sm text-muted-foreground">Current status</p>
                  <Badge className="mt-2" variant={statusBadgeVariant(preview.status)}>
                    {formatStatus(preview.status)}
                  </Badge>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Updated {formatDateTime(preview.statusUpdatedAt)}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Expected delivery</p>
                  <p className="mt-2 font-semibold">{formatDateTime(preview.expectedDeliveryDate)}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Destination</p>
                  <p className="mt-2 font-semibold">
                    {[preview.city, preview.state, preview.country].filter(Boolean).join(', ')}
                  </p>
                </div>
              </CardContent>
            </Card>
          </>
        ) : null}
      </main>
    </div>
  );
}
