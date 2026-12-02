import { useState } from 'react'
import { ArrowRight, LoaderCircle, Search } from 'lucide-react'
import {
  ApiError,
  getPublicJson,
  type PublicTracking,
} from '@/api/admin-api'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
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
    <Card className="tracking-lookup-card">
      <CardHeader>
        <CardTitle>Public tracking lookup</CardTitle>
        <CardDescription>
          Look up the non-personal shipment status exposed by the tracking API.
        </CardDescription>
      </CardHeader>
      <CardContent className="tracking-lookup-content">
        <form onSubmit={(event) => void handleSubmit(event)} className="tracking-lookup-form">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="public-tracking-number">Tracking number</FieldLabel>
              <Input
                id="public-tracking-number"
                value={trackingNumber}
                onChange={(event) => setTrackingNumber(event.target.value)}
                autoComplete="off"
                required
              />
            </Field>
          </FieldGroup>
          <Button type="submit" disabled={isLoading || !trackingNumber.trim()}>
            {isLoading
              ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
              : <Search data-icon="inline-start" aria-hidden="true" />}
            {isLoading ? 'Looking up…' : 'Track shipment'}
          </Button>
        </form>

        {error && (
          <Alert variant="destructive" className="workflow-alert">
            <AlertTitle>Tracking lookup failed</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {tracking && (
          <div className="public-tracking-result" aria-live="polite">
            <div className="public-tracking-heading">
              <div>
                <span className="eyebrow">TRACKING NUMBER</span>
                <p className="public-tracking-number">{tracking.trackingNumber}</p>
              </div>
              <Badge variant="outline">{titleCase(tracking.status)}</Badge>
            </div>
            <dl className="public-tracking-facts">
              <div>
                <dt>Expected delivery</dt>
                <dd>{formatDate(tracking.expectedDeliveryDate)}</dd>
              </div>
              <div>
                <dt>Last updated</dt>
                <dd>{formatDate(tracking.statusUpdatedAt)}</dd>
              </div>
              <div>
                <dt>Current location</dt>
                <dd>{[tracking.city, tracking.state, tracking.country].filter(Boolean).join(', ') || '—'}</dd>
              </div>
            </dl>
            {tracking.history.length > 0 && (
              <ol className="public-tracking-history">
                {tracking.history.map((item) => (
                  <li key={item.id}>
                    <span className="status-dot" aria-hidden="true" />
                    <div>
                      <strong>{titleCase(item.status)}</strong>
                      {item.note && <p>{item.note}</p>}
                      <time dateTime={item.occurredAt}>{formatDate(item.occurredAt)}</time>
                    </div>
                    <ArrowRight aria-hidden="true" />
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
