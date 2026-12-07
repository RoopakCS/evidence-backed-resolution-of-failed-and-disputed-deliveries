import { useState } from 'react'
import { LoaderCircle, Search } from 'lucide-react'
import {
  ApiError,
  getPublicJson,
  type PublicTracking,
} from '@/api/admin-api'
import { StatusBadge } from '@/components/status-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'

function formatDate(value: string) {
  const date = new Date(value)
  if (!value || Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function titleCase(value: string) {
  return value.replace(/([a-z])([A-Z])/g, '$1 $2')
}

export function PublicTrackingLookup() {
  const [trackingNumber, setTrackingNumber] = useState('')
  const [tracking, setTracking] = useState<PublicTracking | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const number = trackingNumber.trim()
    if (!number) return

    setError(null)
    setTracking(null)
    setIsLoading(true)
    try {
      const result = await getPublicJson<PublicTracking>(
        `/api/shipments/track/${encodeURIComponent(number)}`,
      )
      setTracking(result)
    } catch (lookupError) {
      setError(
        lookupError instanceof ApiError
          ? lookupError.message
          : 'Tracking details could not be loaded.',
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-docket-lg">
      <div className="flex flex-col gap-docket-xs">
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
          Tracking lookup
        </h1>
        <p className="text-sm text-muted-foreground">
          Look up the non-personal shipment status exposed by the public tracking API.
        </p>
      </div>

      <Card className="max-w-3xl rounded-2xl shadow-card">
        <CardHeader>
          <CardTitle className="font-heading text-lg font-semibold">
            Public tracking lookup
          </CardTitle>
          <CardDescription>
            Verify what a customer sees when checking a tracking number.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-docket-md">
          <form
            onSubmit={(event) => void handleSubmit(event)}
            className="flex flex-wrap items-end gap-docket-md"
          >
            <FieldGroup className="min-w-60 flex-1">
              <Field>
                <FieldLabel htmlFor="public-tracking-number">Tracking number</FieldLabel>
                <Input
                  id="public-tracking-number"
                  value={trackingNumber}
                  onChange={(event) => setTrackingNumber(event.target.value)}
                  placeholder="e.g. DKT-2026-0001"
                  autoComplete="off"
                  required
                  className="min-h-11"
                />
              </Field>
            </FieldGroup>
            <Button
              type="submit"
              disabled={isLoading || !trackingNumber.trim()}
              className="min-h-11"
            >
              {isLoading ? (
                <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
              ) : (
                <Search data-icon="inline-start" aria-hidden="true" />
              )}
              {isLoading ? 'Looking up…' : 'Track shipment'}
            </Button>
          </form>

          {error && (
            <Alert variant="destructive">
              <AlertTitle>Tracking lookup failed</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {tracking && (
            <div
              className="flex flex-col gap-docket-md rounded-xl border border-border bg-muted/30 p-docket-md"
              aria-live="polite"
            >
              <div className="flex flex-wrap items-center justify-between gap-docket-sm">
                <div>
                  <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                    Tracking number
                  </span>
                  <p className="font-heading text-lg font-bold text-foreground">
                    {tracking.trackingNumber}
                  </p>
                </div>
                <StatusBadge status={tracking.status} />
              </div>

              <dl className="grid gap-docket-md text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-muted-foreground">Expected delivery</dt>
                  <dd className="font-medium text-foreground">
                    {formatDate(tracking.expectedDeliveryDate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Last updated</dt>
                  <dd className="font-medium text-foreground">
                    {formatDate(tracking.statusUpdatedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Current location</dt>
                  <dd className="font-medium text-foreground">
                    {[tracking.city, tracking.state, tracking.country]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </dd>
                </div>
              </dl>

              {tracking.history.length > 0 && (
                <>
                  <Separator />
                  <ol className="flex flex-col gap-docket-sm border-l-2 border-border pl-4 text-sm">
                    {tracking.history.map((item) => (
                      <li key={item.id} className="flex flex-col gap-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-docket-sm">
                          <strong className="font-medium text-foreground">
                            {titleCase(item.status)}
                          </strong>
                          <time
                            dateTime={item.occurredAt}
                            className="text-xs text-muted-foreground"
                          >
                            {formatDate(item.occurredAt)}
                          </time>
                        </div>
                        {item.note && (
                          <p className="text-xs text-muted-foreground">{item.note}</p>
                        )}
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
