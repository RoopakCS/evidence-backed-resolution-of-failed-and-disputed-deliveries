import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowDownToLine,
  Clock3,
  LoaderCircle,
  MapPin,
  RefreshCw,
  Save,
  Send,
  Truck,
} from 'lucide-react'
import {
  ApiError,
  getAdminJson,
  mutateAdminJson,
  type DeliveryAttempt,
  type DeliveryInstruction,
  type DriverAssignment,
  type Evidence,
  type InstructionDecision,
  type RescheduleRequest,
  type ReturnRequest,
  type Shipment,
  type ShipmentDetail,
  type ShipmentStatusUpdate,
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
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'

const shipmentStatuses = [
  'Created',
  'Pending',
  'InTransit',
  'OutForDelivery',
  'Delivered',
  'DeliveryFailed',
  'Rescheduled',
  'ReturnInitiated',
  'Returned',
  'Cancelled',
]
const returnStatuses = ['Initiated', 'Approved', 'InTransit', 'ReturnedToSender', 'Cancelled']
const instructionTypes = ['DeliveryLocation', 'ContactPreference', 'DeliveryTime', 'SpecialHandling', 'Other']

type Feedback = { kind: 'success' | 'error'; message: string }

function isUnauthorized(error: unknown) {
  return error instanceof ApiError && error.statusCode === 401
}

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

function formText(form: FormData, key: string) {
  return String(form.get(key) ?? '').trim()
}

function optionalNumber(value: string) {
  if (!value.trim()) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function humanize(value: string) {
  return value.replace(/([a-z])([A-Z])/g, '$1 $2')
}

function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function localDateTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16)
}

function DataFeedback({ feedback }: { feedback: Feedback | null }) {
  if (!feedback) return null
  return (
    <Alert
      variant={feedback.kind === 'error' ? 'destructive' : 'default'}
      className="workflow-alert"
      aria-live="polite"
    >
      <AlertTitle>{feedback.kind === 'error' ? 'Request failed' : 'Request completed'}</AlertTitle>
      <AlertDescription>{feedback.message}</AlertDescription>
    </Alert>
  )
}

function DataError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <Alert variant="destructive" className="workflow-alert">
      <AlertTitle>Backend data unavailable</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

export function ShipmentWorkspaceSheet({
  shipment,
  open,
  onOpenChange,
  onShipmentChanged,
  onUnauthorized,
}: {
  shipment: Shipment | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onShipmentChanged: () => void
  onUnauthorized: () => void
}) {
  const shipmentId = shipment?.id ?? ''
  const [detail, setDetail] = useState<ShipmentDetail | null>(null)
  const [history, setHistory] = useState<ShipmentStatusUpdate[]>([])
  const [attempts, setAttempts] = useState<DeliveryAttempt[]>([])
  const [returns, setReturns] = useState<ReturnRequest[]>([])
  const [reschedules, setReschedules] = useState<RescheduleRequest[]>([])
  const [instructions, setInstructions] = useState<DeliveryInstruction[]>([])
  const [decisions, setDecisions] = useState<InstructionDecision[]>([])
  const [dataErrors, setDataErrors] = useState<Record<string, string>>({})
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [attemptDetails, setAttemptDetails] = useState<Record<string, DeliveryAttempt>>({})
  const [attemptEvidence, setAttemptEvidence] = useState<Record<string, Evidence[]>>({})
  const [attemptErrors, setAttemptErrors] = useState<Record<string, string>>({})
  const [attemptLoading, setAttemptLoading] = useState<Record<string, boolean>>({})
  const assignmentRequest = useRef<{ fingerprint: string; key: string } | null>(null)
  const [assignmentResult, setAssignmentResult] = useState<DriverAssignment | null>(null)

  useEffect(() => {
    if (!open || !shipmentId) return
    let cancelled = false
    setIsLoading(true)
    setFeedback(null)
    setDataErrors({})
    setAttemptDetails({})
    setAttemptEvidence({})
    setAttemptErrors({})

    const requests = [
      getAdminJson<ShipmentDetail>(`/api/shipments/${encodeURIComponent(shipmentId)}`),
      getAdminJson<ShipmentStatusUpdate[]>(`/api/shipments/${encodeURIComponent(shipmentId)}/history`),
      getAdminJson<DeliveryAttempt[]>(`/api/attempts/shipment/${encodeURIComponent(shipmentId)}`),
      getAdminJson<ReturnRequest[]>(`/api/shipments/${encodeURIComponent(shipmentId)}/returns`),
      getAdminJson<RescheduleRequest[]>(`/api/shipments/${encodeURIComponent(shipmentId)}/reschedules`),
      getAdminJson<DeliveryInstruction[]>(`/api/shipments/${encodeURIComponent(shipmentId)}/instructions`),
      getAdminJson<InstructionDecision[]>(
        `/api/driver/instructions/shipment/${encodeURIComponent(shipmentId)}/decisions`,
      ),
    ] as const

    Promise.allSettled(requests).then((results) => {
      if (cancelled) return
      const errors: Record<string, string> = {}
      const setResult = <T,>(
        result: PromiseSettledResult<T>,
        key: string,
        setter: (value: T) => void,
      ) => {
        if (result.status === 'fulfilled') {
          setter(result.value)
        } else {
          errors[key] = errorText(result.reason, 'The request could not be completed.')
          if (isUnauthorized(result.reason)) onUnauthorized()
        }
      }

      setResult(results[0], 'shipment', setDetail)
      setResult(results[1], 'history', setHistory)
      setResult(results[2], 'attempts', setAttempts)
      setResult(results[3], 'returns', setReturns)
      setResult(results[4], 'reschedules', setReschedules)
      setResult(results[5], 'instructions', setInstructions)
      setResult(results[6], 'decisions', setDecisions)
      setDataErrors(errors)
    }).finally(() => {
      if (!cancelled) setIsLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [open, shipmentId, reloadKey, onUnauthorized])

  useEffect(() => {
    setAssignmentResult(null)
  }, [shipmentId])

  async function save<T>(
    path: string,
    method: 'POST' | 'PUT' | 'PATCH',
    body: unknown,
    successMessage: string,
    idempotent = false,
  ): Promise<T | null> {
    setFeedback(null)
    setIsSaving(true)
    try {
      const result = await mutateAdminJson<T>(
        path,
        method,
        body,
        idempotent ? crypto.randomUUID() : undefined,
      )
      setFeedback({ kind: 'success', message: successMessage })
      setReloadKey((current) => current + 1)
      onShipmentChanged()
      return result
    } catch (error) {
      if (isUnauthorized(error)) onUnauthorized()
      setFeedback({ kind: 'error', message: errorText(error, 'The request could not be completed.') })
      return null
    } finally {
      setIsSaving(false)
    }
  }

  async function loadAttemptDetails(attemptId: string) {
    setAttemptLoading((current) => ({ ...current, [attemptId]: true }))
    setAttemptErrors((current) => ({ ...current, [attemptId]: '' }))
    try {
      const [attempt, evidence] = await Promise.all([
        getAdminJson<DeliveryAttempt>(`/api/attempts/${encodeURIComponent(attemptId)}`),
        getAdminJson<Evidence[]>(`/api/evidence/attempt/${encodeURIComponent(attemptId)}`),
      ])
      setAttemptDetails((current) => ({ ...current, [attemptId]: attempt }))
      setAttemptEvidence((current) => ({ ...current, [attemptId]: evidence }))
    } catch (error) {
      if (isUnauthorized(error)) onUnauthorized()
      setAttemptErrors((current) => ({
        ...current,
        [attemptId]: errorText(error, 'Attempt details could not be loaded.'),
      }))
    } finally {
      setAttemptLoading((current) => ({ ...current, [attemptId]: false }))
    }
  }

  async function handleShipmentUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail) return
    const form = new FormData(event.currentTarget)
    await save<ShipmentDetail>(
      `/api/shipments/${encodeURIComponent(shipmentId)}`,
      'PUT',
      {
        recipientName: formText(form, 'recipientName'),
        recipientPhone: formText(form, 'recipientPhone'),
        addressLine1: formText(form, 'addressLine1'),
        addressLine2: formText(form, 'addressLine2') || null,
        city: formText(form, 'city'),
        state: formText(form, 'state'),
        postalCode: formText(form, 'postalCode'),
        country: formText(form, 'country'),
        latitude: optionalNumber(formText(form, 'latitude')),
        longitude: optionalNumber(formText(form, 'longitude')),
        expectedDeliveryDate: new Date(formText(form, 'expectedDeliveryDate')).toISOString(),
      },
      'Shipment details saved.',
    )
  }

  async function handleTrackingUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const occurredAt = formText(form, 'occurredAt')
    await save<ShipmentStatusUpdate>(
      `/api/shipments/${encodeURIComponent(shipmentId)}/tracking`,
      'POST',
      {
        status: formText(form, 'status'),
        note: formText(form, 'note') || null,
        location: formText(form, 'location') || null,
        occurredAt: occurredAt ? new Date(occurredAt).toISOString() : null,
      },
      'Tracking update recorded.',
    )
  }

  async function handleReturnCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const result = await save<ReturnRequest>(
      `/api/shipments/${encodeURIComponent(shipmentId)}/returns`,
      'POST',
      { returnReason: formText(form, 'returnReason') },
      'Return request initiated.',
      true,
    )
    if (result) formElement.reset()
  }

  async function handleRescheduleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const date = new Date(formText(form, 'requestedDeliveryDate'))
    if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
      setFeedback({ kind: 'error', message: 'Choose a requested delivery date in the future.' })
      return
    }
    const result = await save<RescheduleRequest>(
      `/api/shipments/${encodeURIComponent(shipmentId)}/reschedules`,
      'POST',
      {
        requestedDeliveryDate: date.toISOString(),
        reason: formText(form, 'rescheduleReason'),
      },
      'Reschedule request created.',
      true,
    )
    if (result) formElement.reset()
  }

  async function handleInstructionCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const result = await save<DeliveryInstruction>(
      `/api/shipments/${encodeURIComponent(shipmentId)}/instructions`,
      'POST',
      {
        instructionType: formText(form, 'instructionType'),
        dropOffPlace: formText(form, 'dropOffPlace'),
        gateOrAccessCode: formText(form, 'gateOrAccessCode') || null,
        floor: formText(form, 'floor') || null,
        door: formText(form, 'door') || null,
        instructionText: formText(form, 'instructionText') || null,
        photoUrl: formText(form, 'photoUrl') || null,
      },
      'Delivery instruction created.',
      true,
    )
    if (result) formElement.reset()
  }

  async function handleInstructionUpdate(
    event: FormEvent<HTMLFormElement>,
    instructionId: string,
  ) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    await save<DeliveryInstruction>(
      `/api/shipments/${encodeURIComponent(shipmentId)}/instructions/${encodeURIComponent(instructionId)}`,
      'PUT',
      {
        instructionType: formText(form, 'instructionType'),
        dropOffPlace: formText(form, 'dropOffPlace'),
        gateOrAccessCode: formText(form, 'gateOrAccessCode') || null,
        floor: formText(form, 'floor') || null,
        door: formText(form, 'door') || null,
        instructionText: formText(form, 'instructionText') || null,
        photoUrl: formText(form, 'photoUrl') || null,
      },
      'Delivery instruction updated.',
      true,
    )
  }

  async function handleAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail) return
    const form = new FormData(event.currentTarget)
    const scheduledDate = formText(form, 'scheduledDate')
    const body = {
        shipmentId: detail.id,
        driverId: formText(form, 'driverId'),
        customerId: detail.customerId,
        trackingNumber: detail.trackingNumber,
        recipientName: detail.recipientName,
        recipientPhone: detail.recipientPhone,
        addressLine1: detail.addressLine1,
        addressLine2: detail.addressLine2,
        city: detail.city,
        state: detail.state,
        postalCode: detail.postalCode,
        country: detail.country,
        latitude: detail.latitude,
        longitude: detail.longitude,
        scheduledDate: scheduledDate ? new Date(scheduledDate).toISOString() : null,
        deliveryState: detail.status,
        instructions: detail.instructions.map((instruction) => ({
          id: instruction.id,
          instructionType: instruction.type,
          instructionText: instruction.text ?? instruction.dropOffPlace,
          status: instruction.status,
        })),
      }
    const fingerprint = JSON.stringify(body)
    if (assignmentRequest.current?.fingerprint !== fingerprint) {
      assignmentRequest.current = { fingerprint, key: crypto.randomUUID() }
    }
    const result = await save<DriverAssignment>('/api/driver/assignments', 'POST',
      { ...body, idempotencyKey: assignmentRequest.current.key }, 'New driver assignment created.')
    if (result) { setAssignmentResult(result); assignmentRequest.current = null }
  }

  const prefix = `shipment-${shipmentId}`

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="admin-workflow-sheet sm:max-w-4xl">
        <SheetHeader>
          <SheetTitle>
            {shipment ? `${shipment.trackingNumber} · ${shipment.recipientName}` : 'Shipment operations'}
          </SheetTitle>
          <SheetDescription>
            Review shipment history, delivery evidence, and API-backed operations.
          </SheetDescription>
        </SheetHeader>

        <div className="workflow-form-scroll">
          <DataFeedback feedback={feedback} />
          {isLoading && !detail && (
            <div className="profile-loading" role="status" aria-label="Loading shipment">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          )}
          {dataErrors.shipment && <DataError message={dataErrors.shipment} />}

          <Tabs defaultValue="shipment">
            <TabsList className="workflow-tabs">
              <TabsTrigger value="shipment">Shipment</TabsTrigger>
              <TabsTrigger value="delivery">Delivery</TabsTrigger>
              <TabsTrigger value="requests">Returns & requests</TabsTrigger>
            </TabsList>

            <TabsContent value="shipment" className="workflow-tab-content">
              {detail && (
                <>
                  <Card className="workflow-card">
                    <CardHeader>
                      <CardTitle>Shipment record</CardTitle>
                      <CardDescription>
                        Customer {detail.customerId} · Updated {formatDate(detail.updatedAt)}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="shipment-record-grid">
                      <div><span>Status</span><Badge variant="outline">{humanize(detail.status)}</Badge></div>
                      <div><span>Tracking number</span><strong>{detail.trackingNumber}</strong></div>
                      <div><span>Recipient</span><strong>{detail.recipientName}</strong></div>
                      <div><span>Recipient phone</span><strong>{detail.recipientPhone}</strong></div>
                      <div><span>Customer-selected signature</span><strong>{detail.requireRecipientSignature ? 'Required' : 'Not required'}</strong></div>
                      <div><span>Customer-selected ID verification</span><strong>{detail.requireRecipientIdVerification ? 'Required' : 'Not required'}</strong></div>
                      <div><span>Alternate recipient</span><strong>{detail.allowAlternateRecipient && !detail.requireRecipientIdVerification ? 'Permitted' : 'Not permitted'}</strong></div>
                      <div className="shipment-record-address">
                        <MapPin aria-hidden="true" />
                        <strong>
                          {[detail.addressLine1, detail.addressLine2, detail.city, detail.state, detail.postalCode, detail.country]
                            .filter(Boolean)
                            .join(', ')}
                        </strong>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="workflow-card">
                    <CardHeader>
                      <CardTitle>Edit shipment</CardTitle>
                      <CardDescription>
                        Save recipient, destination, coordinates, or expected delivery through the shipment API.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <form onSubmit={(event) => void handleShipmentUpdate(event)}>
                        <FieldGroup className="workflow-form-grid">
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-recipient-name`}>Recipient name</FieldLabel>
                            <Input id={`${prefix}-recipient-name`} name="recipientName" defaultValue={detail.recipientName} maxLength={150} required />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-recipient-phone`}>Recipient phone</FieldLabel>
                            <Input id={`${prefix}-recipient-phone`} name="recipientPhone" type="tel" defaultValue={detail.recipientPhone} maxLength={20} required />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-address-1`}>Address line 1</FieldLabel>
                            <Input id={`${prefix}-address-1`} name="addressLine1" defaultValue={detail.addressLine1} maxLength={200} required />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-address-2`}>Address line 2</FieldLabel>
                            <Input id={`${prefix}-address-2`} name="addressLine2" defaultValue={detail.addressLine2 ?? ''} maxLength={200} />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-city`}>City</FieldLabel>
                            <Input id={`${prefix}-city`} name="city" defaultValue={detail.city} maxLength={100} required />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-state`}>State</FieldLabel>
                            <Input id={`${prefix}-state`} name="state" defaultValue={detail.state} maxLength={100} required />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-postal-code`}>Postal code</FieldLabel>
                            <Input id={`${prefix}-postal-code`} name="postalCode" defaultValue={detail.postalCode} maxLength={20} required />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-country`}>Country</FieldLabel>
                            <Input id={`${prefix}-country`} name="country" defaultValue={detail.country} maxLength={100} required />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-latitude`}>Latitude</FieldLabel>
                            <Input id={`${prefix}-latitude`} name="latitude" type="number" step="any" min="-90" max="90" defaultValue={detail.latitude ?? ''} />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-longitude`}>Longitude</FieldLabel>
                            <Input id={`${prefix}-longitude`} name="longitude" type="number" step="any" min="-180" max="180" defaultValue={detail.longitude ?? ''} />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-expected-delivery`}>Expected delivery</FieldLabel>
                            <Input id={`${prefix}-expected-delivery`} name="expectedDeliveryDate" type="datetime-local" defaultValue={localDateTime(detail.expectedDeliveryDate)} required />
                          </Field>
                          <div className="workflow-form-action">
                            <Button type="submit" disabled={isSaving}>
                              {isSaving
                                ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                                : <Save data-icon="inline-start" aria-hidden="true" />}
                              {isSaving ? 'Saving…' : 'Save shipment'}
                            </Button>
                          </div>
                        </FieldGroup>
                      </form>
                    </CardContent>
                  </Card>

                  <Card className="workflow-card">
                    <CardHeader>
                      <CardTitle>Record tracking update</CardTitle>
                      <CardDescription>
                        Add a status event to the shipment&apos;s tracking history.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <form onSubmit={(event) => void handleTrackingUpdate(event)}>
                        <FieldGroup className="workflow-form-grid">
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-tracking-status`}>Shipment status</FieldLabel>
                            <NativeSelect id={`${prefix}-tracking-status`} name="status" defaultValue={detail.status} required>
                              {shipmentStatuses.map((status) => (
                                <NativeSelectOption key={status} value={status}>{humanize(status)}</NativeSelectOption>
                              ))}
                            </NativeSelect>
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-tracking-location`}>Location</FieldLabel>
                            <Input id={`${prefix}-tracking-location`} name="location" maxLength={200} />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-tracking-time`}>Event time (optional)</FieldLabel>
                            <Input id={`${prefix}-tracking-time`} name="occurredAt" type="datetime-local" />
                          </Field>
                          <Field>
                            <FieldLabel htmlFor={`${prefix}-tracking-note`}>Note (optional)</FieldLabel>
                            <Textarea id={`${prefix}-tracking-note`} name="note" maxLength={500} rows={2} />
                          </Field>
                          <div className="workflow-form-action">
                            <Button type="submit" disabled={isSaving}>
                              {isSaving
                                ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                                : <Send data-icon="inline-start" aria-hidden="true" />}
                              {isSaving ? 'Recording…' : 'Record update'}
                            </Button>
                          </div>
                        </FieldGroup>
                      </form>
                    </CardContent>
                  </Card>

                  <Card className="workflow-card">
                    <CardHeader>
                      <CardTitle>Status history</CardTitle>
                      <CardDescription>Events returned by the shipment history endpoint.</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <DataError message={dataErrors.history} />
                      {history.length === 0 && !dataErrors.history && (
                        <p className="workflow-muted">{isLoading ? 'Loading history…' : 'No status history returned.'}</p>
                      )}
                      {history.length > 0 && (
                        <ol className="workflow-event-list">
                          {history.map((event) => (
                            <li key={event.id}>
                              <Clock3 aria-hidden="true" />
                              <div>
                                <strong>{humanize(event.status)}</strong>
                                <time dateTime={event.occurredAt}>{formatDate(event.occurredAt)}</time>
                                {event.location && <span>{event.location}</span>}
                                {event.note && <p>{event.note}</p>}
                              </div>
                            </li>
                          ))}
                        </ol>
                      )}
                    </CardContent>
                  </Card>
                </>
              )}
            </TabsContent>

            <TabsContent value="delivery" className="workflow-tab-content">
              <DataError message={dataErrors.attempts} />
              <Card className="workflow-card">
                <CardHeader>
                  <CardTitle>Delivery attempts</CardTitle>
                  <CardDescription>Attempt records and evidence associated with this shipment.</CardDescription>
                </CardHeader>
                <CardContent>
                  {attempts.length === 0 && !dataErrors.attempts && (
                    <p className="workflow-muted">{isLoading ? 'Loading attempts…' : 'No delivery attempts returned.'}</p>
                  )}
                  <div className="workflow-list">
                    {attempts.map((attempt) => {
                      const detailed = attemptDetails[attempt.attemptId] ?? attempt
                      const evidence = attemptEvidence[attempt.attemptId] ?? attempt.evidence
                      const isExpanded = Boolean(attemptEvidence[attempt.attemptId])
                      return (
                        <article className="workflow-list-item" key={attempt.attemptId}>
                          <div className="workflow-list-heading">
                            <div>
                              <strong>{humanize(detailed.result)}</strong>
                              <span>{formatDate(detailed.createdAt)}</span>
                            </div>
                            <Badge variant={detailed.result.toLowerCase() === 'success' ? 'secondary' : 'outline'}>
                              {humanize(detailed.result)}
                            </Badge>
                          </div>
                          <dl className="workflow-inline-facts">
                            <div><dt>Attempt ID</dt><dd>{attempt.attemptId}</dd></div>
                            <div><dt>Driver ID</dt><dd>{detailed.driverId}</dd></div>
                            {detailed.failureReason && <div><dt>Failure reason</dt><dd>{humanize(detailed.failureReason)}</dd></div>}
                            {detailed.failureSubReason && <div><dt>Situation</dt><dd>{humanize(detailed.failureSubReason)}</dd></div>}
                            {detailed.verificationResult && detailed.verificationResult !== 'NotPerformed' && <div><dt>Recipient verification</dt><dd>{humanize(detailed.verificationResult)}{detailed.documentCategory ? ' · ' + humanize(detailed.documentCategory) : ''}{detailed.verificationRecordedAt ? ' · ' + formatDate(detailed.verificationRecordedAt) : ''}</dd></div>}
                            {detailed.alternateRecipientName && <div><dt>Authorized alternate recipient</dt><dd>{detailed.alternateRecipientName} · {detailed.alternateRecipientRelationship}</dd></div>}
                            {detailed.contactAttemptMethod && <div><dt>Contact attempt</dt><dd>{humanize(detailed.contactAttemptMethod)} · {humanize(detailed.contactAttemptOutcome ?? '')}</dd></div>}
                            {detailed.attemptNote && <div><dt>Note</dt><dd>{detailed.attemptNote}</dd></div>}
                          </dl>
                          {attemptErrors[attempt.attemptId] && (
                            <DataError message={attemptErrors[attempt.attemptId]} />
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void loadAttemptDetails(attempt.attemptId)}
                            disabled={attemptLoading[attempt.attemptId]}
                          >
                            {attemptLoading[attempt.attemptId]
                              ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                              : <RefreshCw data-icon="inline-start" aria-hidden="true" />}
                            {isExpanded ? 'Refresh attempt and evidence' : 'Load attempt and evidence'}
                          </Button>
                          {isExpanded && (
                            <ul className="workflow-evidence-list">
                              {evidence.length === 0 && <li>No evidence files returned.</li>}
                              {evidence.map((item) => (
                                <li key={item.evidenceId}>
                                  <div>
                                    <strong>{humanize(item.evidenceType)}</strong>
                                    <span>{item.mediaType} · {formatDate(item.uploadedAt)}</span>
                                    <code>{item.contentHash}</code>
                                  </div>
                                  {item.downloadUrl && (
                                    <a href={item.downloadUrl} target="_blank" rel="noreferrer">
                                      <ArrowDownToLine aria-hidden="true" />
                                      Download
                                    </a>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </article>
                      )
                    })}
                  </div>
                </CardContent>
              </Card>

              {detail && (
                <Card className="workflow-card">
                  <CardHeader>
                    <CardTitle>Assign shipment to a driver</CardTitle>
                    <CardDescription>
                      The assignment endpoint requires an existing driver account ID; shipment and instruction data are populated from this record.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={(event) => void handleAssignment(event)}>
                      <FieldGroup className="workflow-form-grid">
                        <Field>
                          <FieldLabel htmlFor={`${prefix}-driver-id`}>Driver user ID</FieldLabel>
                          <Input
                            id={`${prefix}-driver-id`}
                            name="driverId"
                            autoComplete="off"
                            pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
                            title="Enter a valid user ID."
                            required
                          />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor={`${prefix}-scheduled-date`}>Scheduled date (optional)</FieldLabel>
                          <Input id={`${prefix}-scheduled-date`} name="scheduledDate" type="datetime-local" />
                        </Field>
                        <div className="workflow-form-action">
                          <Button type="submit" disabled={isSaving}>
                            {isSaving
                              ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                              : <Truck data-icon="inline-start" aria-hidden="true" />}
                            {isSaving ? 'Assigning…' : 'Save assignment'}
                          </Button>
                        </div>
                      </FieldGroup>
                    </form>
                    {assignmentResult && (
                      <Alert className="workflow-alert">
                        <AlertTitle>Assignment returned by DeliveryAttemptService</AlertTitle>
                        <AlertDescription>
                          {assignmentResult.trackingNumber} · {assignmentResult.recipientName} · {humanize(assignmentResult.deliveryState)}
                        </AlertDescription>
                      </Alert>
                    )}
                  </CardContent>
                </Card>
              )}

              <Card className="workflow-card">
                <CardHeader>
                  <CardTitle>Driver instruction decisions</CardTitle>
                  <CardDescription>Driver responses recorded for this shipment&apos;s instructions.</CardDescription>
                </CardHeader>
                <CardContent>
                  <DataError message={dataErrors.decisions} />
                  {decisions.length === 0 && !dataErrors.decisions && (
                    <p className="workflow-muted">{isLoading ? 'Loading decisions…' : 'No driver decisions returned.'}</p>
                  )}
                  <div className="workflow-list">
                    {decisions.map((decision) => (
                      <article className="workflow-list-item" key={decision.decisionId}>
                        <div className="workflow-list-heading">
                          <strong>{humanize(decision.decision)}</strong>
                          <time dateTime={decision.decidedAt}>{formatDate(decision.decidedAt)}</time>
                        </div>
                        <p>Instruction {decision.instructionId} · Driver {decision.driverId}</p>
                        {decision.reason && <p>{decision.reason}</p>}
                      </article>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="requests" className="workflow-tab-content">
              <Card className="workflow-card">
                <CardHeader>
                  <CardTitle>Returns</CardTitle>
                  <CardDescription>Initiate a return or update an existing return status.</CardDescription>
                </CardHeader>
                <CardContent>
                  <DataError message={dataErrors.returns} />
                  <form onSubmit={(event) => void handleReturnCreate(event)}>
                    <FieldGroup className="workflow-inline-form">
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-return-reason`}>Return reason</FieldLabel>
                        <Textarea id={`${prefix}-return-reason`} name="returnReason" maxLength={500} required rows={2} />
                      </Field>
                      <Button type="submit" disabled={isSaving}>
                        {isSaving ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : <Send data-icon="inline-start" aria-hidden="true" />}
                        Initiate return
                      </Button>
                    </FieldGroup>
                  </form>
                  <div className="workflow-list">
                    {returns.length === 0 && !dataErrors.returns && (
                      <p className="workflow-muted">{isLoading ? 'Loading returns…' : 'No return requests returned.'}</p>
                    )}
                    {returns.map((request) => (
                      <article className="workflow-list-item" key={request.returnId}>
                        <div className="workflow-list-heading">
                          <div><strong>{humanize(request.returnStatus)}</strong><span>{formatDate(request.initiatedAt)}</span></div>
                          <Badge variant="outline">{humanize(request.returnStatus)}</Badge>
                        </div>
                        <p>{request.returnReason}</p>
                        <form
                          onSubmit={(event) => {
                            event.preventDefault()
                            const form = new FormData(event.currentTarget)
                            void save<ReturnRequest>(
                              `/api/shipments/${encodeURIComponent(shipmentId)}/returns/${encodeURIComponent(request.returnId)}/status`,
                              'PATCH',
                              { status: formText(form, 'returnStatus') },
                              'Return status updated.',
                            )
                          }}
                        >
                          <FieldGroup className="workflow-inline-form">
                            <Field>
                              <FieldLabel htmlFor={`${prefix}-return-status-${request.returnId}`}>Update status</FieldLabel>
                              <NativeSelect id={`${prefix}-return-status-${request.returnId}`} name="returnStatus" defaultValue={request.returnStatus}>
                                {returnStatuses.map((status) => <NativeSelectOption key={status} value={status}>{humanize(status)}</NativeSelectOption>)}
                              </NativeSelect>
                            </Field>
                            <Button type="submit" variant="outline" disabled={isSaving}>Update status</Button>
                          </FieldGroup>
                        </form>
                      </article>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card className="workflow-card">
                <CardHeader>
                  <CardTitle>Reschedule requests</CardTitle>
                  <CardDescription>Create a request or process a pending delivery-date change.</CardDescription>
                </CardHeader>
                <CardContent>
                  <DataError message={dataErrors.reschedules} />
                  <form onSubmit={(event) => void handleRescheduleCreate(event)}>
                    <FieldGroup className="workflow-form-grid">
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-requested-date`}>Requested delivery date</FieldLabel>
                        <Input id={`${prefix}-requested-date`} name="requestedDeliveryDate" type="datetime-local" min={localDateTime(new Date(Date.now() + 60_000).toISOString())} required />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-reschedule-reason`}>Reason</FieldLabel>
                        <Textarea id={`${prefix}-reschedule-reason`} name="rescheduleReason" maxLength={500} rows={2} required />
                      </Field>
                      <div className="workflow-form-action">
                        <Button type="submit" disabled={isSaving}>
                          {isSaving ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : <Send data-icon="inline-start" aria-hidden="true" />}
                          Create request
                        </Button>
                      </div>
                    </FieldGroup>
                  </form>
                  <div className="workflow-list">
                    {reschedules.length === 0 && !dataErrors.reschedules && (
                      <p className="workflow-muted">{isLoading ? 'Loading reschedules…' : 'No reschedule requests returned.'}</p>
                    )}
                    {reschedules.map((request) => (
                      <article className="workflow-list-item" key={request.requestId}>
                        <div className="workflow-list-heading">
                          <div><strong>{formatDate(request.requestedDeliveryDate)}</strong><span>{formatDate(request.requestedAt)}</span></div>
                          <Badge variant="outline">{humanize(request.status)}</Badge>
                        </div>
                        <p>{request.reason}</p>
                        {request.status.toLowerCase() === 'pending' && (
                          <form
                            onSubmit={(event) => {
                              event.preventDefault()
                              const form = new FormData(event.currentTarget)
                              void save<RescheduleRequest>(
                                `/api/shipments/${encodeURIComponent(shipmentId)}/reschedules/${encodeURIComponent(request.requestId)}/process`,
                                'POST',
                                {
                                  decision: formText(form, 'decision'),
                                  reason: formText(form, 'decisionReason') || null,
                                },
                                'Reschedule request processed.',
                                true,
                              )
                            }}
                          >
                            <FieldGroup className="workflow-inline-form">
                              <Field>
                                <FieldLabel htmlFor={`${prefix}-decision-${request.requestId}`}>Decision</FieldLabel>
                                <NativeSelect id={`${prefix}-decision-${request.requestId}`} name="decision" defaultValue="Approve">
                                  <NativeSelectOption value="Approve">Approve</NativeSelectOption>
                                  <NativeSelectOption value="Reject">Reject</NativeSelectOption>
                                </NativeSelect>
                              </Field>
                              <Field>
                                <FieldLabel htmlFor={`${prefix}-decision-reason-${request.requestId}`}>Decision note (optional)</FieldLabel>
                                <Input id={`${prefix}-decision-reason-${request.requestId}`} name="decisionReason" maxLength={500} />
                              </Field>
                              <Button type="submit" variant="outline" disabled={isSaving}>Process request</Button>
                            </FieldGroup>
                          </form>
                        )}
                      </article>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card className="workflow-card">
                <CardHeader>
                  <CardTitle>Delivery instructions</CardTitle>
                  <CardDescription>Create or edit delivery instructions attached to the shipment.</CardDescription>
                </CardHeader>
                <CardContent>
                  <DataError message={dataErrors.instructions} />
                  <form onSubmit={(event) => void handleInstructionCreate(event)}>
                    <FieldGroup className="workflow-form-grid">
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-instruction-type`}>Instruction type</FieldLabel>
                        <NativeSelect id={`${prefix}-instruction-type`} name="instructionType" defaultValue="DeliveryLocation">
                          {instructionTypes.map((type) => <NativeSelectOption key={type} value={type}>{humanize(type)}</NativeSelectOption>)}
                        </NativeSelect>
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-dropoff-place`}>Drop-off place</FieldLabel>
                        <Input id={`${prefix}-dropoff-place`} name="dropOffPlace" maxLength={100} required />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-gate-code`}>Gate or access code</FieldLabel>
                        <Input id={`${prefix}-gate-code`} name="gateOrAccessCode" maxLength={50} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-floor`}>Floor</FieldLabel>
                        <Input id={`${prefix}-floor`} name="floor" maxLength={30} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-door`}>Door</FieldLabel>
                        <Input id={`${prefix}-door`} name="door" maxLength={30} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-instruction-text`}>Instruction text</FieldLabel>
                        <Textarea id={`${prefix}-instruction-text`} name="instructionText" maxLength={500} rows={2} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-instruction-photo`}>Photo URL (optional)</FieldLabel>
                        <Input id={`${prefix}-instruction-photo`} name="photoUrl" type="url" maxLength={2048} />
                        <FieldDescription>Provide a URL already accepted by the instruction API.</FieldDescription>
                      </Field>
                      <div className="workflow-form-action">
                        <Button type="submit" disabled={isSaving}>
                          {isSaving ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : <Send data-icon="inline-start" aria-hidden="true" />}
                          Add instruction
                        </Button>
                      </div>
                    </FieldGroup>
                  </form>
                  <div className="workflow-list">
                    {instructions.length === 0 && !dataErrors.instructions && (
                      <p className="workflow-muted">{isLoading ? 'Loading instructions…' : 'No instructions returned.'}</p>
                    )}
                    {instructions.map((instruction) => (
                      <details className="workflow-list-item workflow-edit-disclosure" key={instruction.id}>
                        <summary>
                          <span><strong>{humanize(instruction.type)} · {instruction.dropOffPlace}</strong><span>{humanize(instruction.status)}</span></span>
                          <span>Edit</span>
                        </summary>
                        <form onSubmit={(event) => void handleInstructionUpdate(event, instruction.id)}>
                          <FieldGroup className="workflow-form-grid">
                            <Field>
                              <FieldLabel htmlFor={`${prefix}-edit-type-${instruction.id}`}>Instruction type</FieldLabel>
                              <NativeSelect id={`${prefix}-edit-type-${instruction.id}`} name="instructionType" defaultValue={instruction.type}>
                                {instructionTypes.map((type) => <NativeSelectOption key={type} value={type}>{humanize(type)}</NativeSelectOption>)}
                              </NativeSelect>
                            </Field>
                            <Field>
                              <FieldLabel htmlFor={`${prefix}-edit-place-${instruction.id}`}>Drop-off place</FieldLabel>
                              <Input id={`${prefix}-edit-place-${instruction.id}`} name="dropOffPlace" defaultValue={instruction.dropOffPlace} maxLength={100} required />
                            </Field>
                            <Field>
                              <FieldLabel htmlFor={`${prefix}-edit-code-${instruction.id}`}>Gate or access code</FieldLabel>
                              <Input id={`${prefix}-edit-code-${instruction.id}`} name="gateOrAccessCode" defaultValue={instruction.gateOrAccessCode ?? ''} maxLength={50} />
                            </Field>
                            <Field>
                              <FieldLabel htmlFor={`${prefix}-edit-floor-${instruction.id}`}>Floor</FieldLabel>
                              <Input id={`${prefix}-edit-floor-${instruction.id}`} name="floor" defaultValue={instruction.floor ?? ''} maxLength={30} />
                            </Field>
                            <Field>
                              <FieldLabel htmlFor={`${prefix}-edit-door-${instruction.id}`}>Door</FieldLabel>
                              <Input id={`${prefix}-edit-door-${instruction.id}`} name="door" defaultValue={instruction.door ?? ''} maxLength={30} />
                            </Field>
                            <Field>
                              <FieldLabel htmlFor={`${prefix}-edit-text-${instruction.id}`}>Instruction text</FieldLabel>
                              <Textarea id={`${prefix}-edit-text-${instruction.id}`} name="instructionText" defaultValue={instruction.text ?? ''} maxLength={500} rows={2} />
                            </Field>
                            <Field>
                              <FieldLabel htmlFor={`${prefix}-edit-photo-${instruction.id}`}>Photo URL</FieldLabel>
                              <Input id={`${prefix}-edit-photo-${instruction.id}`} name="photoUrl" type="url" defaultValue={instruction.photoUrl ?? ''} maxLength={2048} />
                            </Field>
                            <div className="workflow-form-action">
                              <Button type="submit" variant="outline" disabled={isSaving || instruction.status.toLowerCase() === 'completed'}>
                                {isSaving ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" /> : <Save data-icon="inline-start" aria-hidden="true" />}
                                Save instruction
                              </Button>
                            </div>
                          </FieldGroup>
                        </form>
                      </details>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  )
}
