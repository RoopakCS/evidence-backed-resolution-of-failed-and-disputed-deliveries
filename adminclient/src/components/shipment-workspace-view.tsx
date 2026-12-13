import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import {
  ArrowDownToLine,
  ArrowLeft,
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
  type ShipmentDetail,
  type ShipmentStatusUpdate,
} from '@/api/admin-api'
import { StatusBadge } from '@/components/status-badge'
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
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { LocationInput } from '@/components/location-input'
import { PhoneField } from '@/components/phone-field'
import { phoneWithCode } from '../../../pwa/form-options'
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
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
  if (!value) return '–'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '–'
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
      role={feedback.kind === 'error' ? 'alert' : 'status'}
    >
      <AlertTitle>{feedback.kind === 'error' ? 'Request failed' : 'Request completed'}</AlertTitle>
      <AlertDescription>{feedback.message}</AlertDescription>
    </Alert>
  )
}

function DataError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <Alert variant="destructive" role="alert">
      <AlertTitle>Backend data unavailable</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

export function ShipmentWorkspaceView({
  onShipmentChanged,
  onUnauthorized,
}: {
  onShipmentChanged: () => void
  onUnauthorized: () => void
}) {
  const { shipmentId = '' } = useParams<{ shipmentId: string }>()
  const navigate = useNavigate()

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
    if (!shipmentId) return
    let cancelled = false

    void Promise.resolve()
      .then(() => {
        if (cancelled) return null
        setIsLoading(true)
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

        return Promise.allSettled(requests)
      })
      .then((results) => {
        if (cancelled || !results) return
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
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [shipmentId, reloadKey, onUnauthorized])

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
      toast.success(successMessage)
      setReloadKey((current) => current + 1)
      onShipmentChanged()
      return result
    } catch (error) {
      if (isUnauthorized(error)) onUnauthorized()
      const msg = errorText(error, 'The request could not be completed.')
      setFeedback({ kind: 'error', message: msg })
      toast.error(msg)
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
        recipientPhone: phoneWithCode(formText(form, 'recipientPhoneCountryCode'), formText(form, 'recipientPhone')),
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
    const result = await save<DriverAssignment>(
      '/api/driver/assignments',
      'POST',
      { ...body, idempotencyKey: assignmentRequest.current.key },
      'New driver assignment created.',
    )
    if (result) {
      setAssignmentResult(result)
      assignmentRequest.current = null
    }
  }

  const [editCountry, setEditCountry] = useState('')
  const [editState, setEditState] = useState('')
  useEffect(() => {
    setEditCountry(detail?.country ?? '')
    setEditState(detail?.state ?? '')
  }, [detail?.country, detail?.state])

  const prefix = `shipment-${shipmentId}`

  return (
    <div className="flex flex-col gap-docket-lg">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-docket-md">
        <div className="flex flex-col gap-docket-xs">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2 w-fit text-muted-foreground"
            onClick={() => navigate('/dispatch')}
          >
            <ArrowLeft data-icon="inline-start" aria-hidden="true" />
            <span>Back to dispatch</span>
          </Button>
          <div className="flex flex-wrap items-center gap-docket-sm">
            <h1 className="font-heading text-2xl font-semibold tabular-nums tracking-tight text-foreground">
              {detail ? detail.trackingNumber : 'Shipment workspace'}
            </h1>
            {detail && <StatusBadge status={detail.status} />}
          </div>
          <p className="text-sm text-muted-foreground">
            {detail
              ? `${detail.recipientName} · ${detail.city}, ${detail.postalCode}`
              : 'Inspect shipment record, tracking events, delivery attempts, and customer requests'}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={isLoading || isSaving}
          onClick={() => setReloadKey((k) => k + 1)}
        >
          {isLoading ? (
            <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
          ) : (
            <RefreshCw data-icon="inline-start" aria-hidden="true" />
          )}
          <span>Refresh shipment</span>
        </Button>
      </div>

      <DataFeedback feedback={feedback} />
      {dataErrors.shipment && <DataError message={dataErrors.shipment} />}

      {isLoading && !detail ? (
        <div className="grid gap-docket-lg lg:grid-cols-12" role="status" aria-label="Loading shipment">
          <Skeleton className="h-72 rounded-xl lg:col-span-5" />
          <Skeleton className="h-72 rounded-xl lg:col-span-7" />
        </div>
      ) : (
        <Tabs defaultValue="overview" className="flex flex-col gap-docket-md">
          <TabsList className="w-fit flex-wrap">
            <TabsTrigger value="overview">Overview &amp; edit</TabsTrigger>
            <TabsTrigger value="tracking">Tracking ({history.length})</TabsTrigger>
            <TabsTrigger value="attempts">Attempts &amp; assignment ({attempts.length})</TabsTrigger>
            <TabsTrigger value="instructions">Instructions ({instructions.length})</TabsTrigger>
            <TabsTrigger value="requests">Returns &amp; reschedules ({returns.length + reschedules.length})</TabsTrigger>
          </TabsList>

          {/* 1. Overview & Edit */}
          <TabsContent value="overview">
            {detail && (
              <div className="grid gap-docket-lg lg:grid-cols-12">
                <Card className="h-fit lg:col-span-5">
                  <CardHeader>
                    <CardTitle className="font-heading text-lg font-semibold">
                      Shipment record
                    </CardTitle>
                    <CardDescription>
                      Updated {formatDate(detail.updatedAt)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-docket-md">
                    <dl className="grid gap-docket-sm text-sm">
                      <div className="flex items-baseline justify-between gap-docket-sm">
                        <dt className="text-muted-foreground">Tracking</dt>
                        <dd className="font-medium tabular-nums text-foreground">{detail.trackingNumber}</dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-docket-sm">
                        <dt className="text-muted-foreground">Recipient</dt>
                        <dd className="font-medium text-foreground">{detail.recipientName}</dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-docket-sm">
                        <dt className="text-muted-foreground">Phone</dt>
                        <dd className="font-medium tabular-nums text-foreground">{detail.recipientPhone}</dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-docket-sm">
                        <dt className="text-muted-foreground">Expected delivery</dt>
                        <dd className="font-medium tabular-nums text-foreground">{formatDate(detail.expectedDeliveryDate)}</dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-docket-sm">
                        <dt className="text-muted-foreground">Customer ID</dt>
                        <dd className="truncate font-mono text-xs text-muted-foreground">{detail.customerId}</dd>
                      </div>
                    </dl>

                    <Separator />

                    <div className="flex items-start gap-docket-sm text-sm">
                      <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="text-foreground">
                        {[detail.addressLine1, detail.addressLine2, detail.city, detail.state, detail.postalCode, detail.country]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    </div>

                    <Separator />

                    <dl className="grid gap-docket-xs text-sm">
                      <div className="flex items-baseline justify-between gap-docket-sm">
                        <dt className="text-muted-foreground">Signature</dt>
                        <dd className="font-medium text-foreground">
                          {detail.requireRecipientSignature ? 'Required' : 'Not required'}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-docket-sm">
                        <dt className="text-muted-foreground">ID verification</dt>
                        <dd className="font-medium text-foreground">
                          {detail.requireRecipientIdVerification ? 'Required' : 'Not required'}
                        </dd>
                      </div>
                      <div className="flex items-baseline justify-between gap-docket-sm">
                        <dt className="text-muted-foreground">Alternate recipient</dt>
                        <dd className="font-medium text-foreground">
                          {detail.allowAlternateRecipient && !detail.requireRecipientIdVerification ? 'Permitted' : 'Not permitted'}
                        </dd>
                      </div>
                    </dl>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-7">
                  <CardHeader>
                    <CardTitle className="font-heading text-lg font-semibold">
                      Edit shipment
                    </CardTitle>
                    <CardDescription>
                      Update recipient, destination, coordinates, or expected delivery date
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={(event) => void handleShipmentUpdate(event)}>
                      <FieldGroup className="grid gap-docket-md sm:grid-cols-2">
                        <Field>
                          <FieldLabel htmlFor={`${prefix}-recipient-name`}>Recipient name</FieldLabel>
                          <Input id={`${prefix}-recipient-name`} name="recipientName" defaultValue={detail.recipientName} maxLength={150} required />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor={`${prefix}-recipient-phone`}>Recipient phone</FieldLabel>
                          <PhoneField id={`${prefix}-recipient-phone`} name="recipientPhone" defaultValue={detail.recipientPhone} />
                        </Field>
                        <Field className="sm:col-span-2">
                          <FieldLabel htmlFor={`${prefix}-address-1`}>Address line 1</FieldLabel>
                          <Input id={`${prefix}-address-1`} name="addressLine1" defaultValue={detail.addressLine1} maxLength={200} required />
                        </Field>
                        <Field className="sm:col-span-2">
                          <FieldLabel htmlFor={`${prefix}-address-2`}>Address line 2</FieldLabel>
                          <Input id={`${prefix}-address-2`} name="addressLine2" defaultValue={detail.addressLine2 ?? ''} maxLength={200} />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor={`${prefix}-city`}>City</FieldLabel>
                          <LocationInput id={`${prefix}-city`} name="city" kind="city" country={editCountry} state={editState} defaultValue={detail.city} maxLength={100} required />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor={`${prefix}-state`}>State</FieldLabel>
                          <LocationInput id={`${prefix}-state`} name="state" kind="state" country={editCountry} value={editState} onValueChange={setEditState} maxLength={100} required />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor={`${prefix}-postal-code`}>Postal code</FieldLabel>
                          <Input id={`${prefix}-postal-code`} name="postalCode" defaultValue={detail.postalCode} maxLength={20} required />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor={`${prefix}-country`}>Country</FieldLabel>
                          <LocationInput id={`${prefix}-country`} name="country" kind="country" value={editCountry} onValueChange={setEditCountry} maxLength={100} required />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor={`${prefix}-latitude`}>Latitude</FieldLabel>
                          <Input id={`${prefix}-latitude`} name="latitude" type="number" step="any" min="-90" max="90" defaultValue={detail.latitude ?? ''} />
                        </Field>
                        <Field>
                          <FieldLabel htmlFor={`${prefix}-longitude`}>Longitude</FieldLabel>
                          <Input id={`${prefix}-longitude`} name="longitude" type="number" step="any" min="-180" max="180" defaultValue={detail.longitude ?? ''} />
                        </Field>
                        <Field className="sm:col-span-2">
                          <FieldLabel htmlFor={`${prefix}-expected-delivery`}>Expected delivery</FieldLabel>
                          <Input id={`${prefix}-expected-delivery`} name="expectedDeliveryDate" type="datetime-local" defaultValue={localDateTime(detail.expectedDeliveryDate)} required />
                        </Field>
                        <div className="sm:col-span-2">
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
              </div>
            )}
          </TabsContent>

          {/* 2. Tracking */}
          <TabsContent value="tracking">
            <div className="grid gap-docket-lg lg:grid-cols-12">
              <Card className="lg:col-span-7">
                <CardHeader>
                  <CardTitle className="font-heading text-lg font-semibold">
                    Status history
                  </CardTitle>
                  <CardDescription>
                    Events returned by the shipment history endpoint
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <DataError message={dataErrors.history} />
                  {history.length === 0 && !dataErrors.history ? (
                    <Empty className="min-h-40 border">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <Clock3 aria-hidden="true" />
                        </EmptyMedia>
                        <EmptyTitle>No status history</EmptyTitle>
                        <EmptyDescription>
                          {isLoading ? 'Loading history…' : 'No tracking events have been recorded yet'}
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  ) : (
                    <ol className="flex flex-col gap-docket-md border-l-2 border-border pl-4">
                      {history.map((event) => (
                        <li key={event.id} className="flex flex-col gap-0.5 text-sm">
                          <div className="flex flex-wrap items-center justify-between gap-docket-sm">
                            <span className="font-medium text-foreground">{humanize(event.status)}</span>
                            <time dateTime={event.occurredAt} className="text-xs tabular-nums text-muted-foreground">
                              {formatDate(event.occurredAt)}
                            </time>
                          </div>
                          {event.location && (
                            <span className="text-xs text-muted-foreground">{event.location}</span>
                          )}
                          {event.note && (
                            <p className="text-xs text-foreground">{event.note}</p>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                </CardContent>
              </Card>

              {detail && (
                <Card className="h-fit lg:col-span-5">
                  <CardHeader>
                    <CardTitle className="font-heading text-lg font-semibold">
                      Record tracking update
                    </CardTitle>
                    <CardDescription>
                      Add a status event to the shipment&apos;s tracking history
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={(event) => void handleTrackingUpdate(event)}>
                      <FieldGroup className="gap-docket-md">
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
                        <Button type="submit" disabled={isSaving} className="w-fit">
                          {isSaving
                            ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                            : <Send data-icon="inline-start" aria-hidden="true" />}
                          {isSaving ? 'Recording…' : 'Record update'}
                        </Button>
                      </FieldGroup>
                    </form>
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>

          {/* 3. Attempts & Assignment */}
          <TabsContent value="attempts" className="flex flex-col gap-docket-lg">
            <DataError message={dataErrors.attempts} />

            <div className="grid gap-docket-lg lg:grid-cols-12">
              <Card className="lg:col-span-7">
                <CardHeader>
                  <CardTitle className="font-heading text-lg font-semibold">
                    Delivery attempts
                  </CardTitle>
                  <CardDescription>
                    Attempt records and captured proof associated with this shipment
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-docket-md">
                  {attempts.length === 0 && !dataErrors.attempts ? (
                    <Empty className="min-h-40 border">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <Truck aria-hidden="true" />
                        </EmptyMedia>
                        <EmptyTitle>No delivery attempts</EmptyTitle>
                        <EmptyDescription>
                          {isLoading ? 'Loading attempts…' : 'No delivery attempts have been recorded yet'}
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  ) : (
                    attempts.map((attempt) => {
                      const detailed = attemptDetails[attempt.attemptId] ?? attempt
                      const evidence = attemptEvidence[attempt.attemptId] ?? attempt.evidence
                      const isExpanded = Boolean(attemptEvidence[attempt.attemptId])
                      return (
                        <article
                          className="flex flex-col gap-docket-sm rounded-lg border border-border p-docket-md"
                          key={attempt.attemptId}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-docket-sm">
                            <div className="flex flex-col">
                              <span className="font-medium text-foreground">{humanize(detailed.result)}</span>
                              <span className="text-xs tabular-nums text-muted-foreground">{formatDate(detailed.createdAt)}</span>
                            </div>
                            <StatusBadge status={detailed.result} />
                          </div>

                          <dl className="grid gap-docket-xs text-xs sm:grid-cols-2">
                            <div>
                              <dt className="text-muted-foreground">Attempt ID</dt>
                              <dd className="truncate font-mono text-foreground">{attempt.attemptId}</dd>
                            </div>
                            <div>
                              <dt className="text-muted-foreground">Driver ID</dt>
                              <dd className="truncate font-mono text-foreground">{detailed.driverId}</dd>
                            </div>
                            {detailed.failureReason && (
                              <div>
                                <dt className="text-muted-foreground">Failure reason</dt>
                                <dd className="text-foreground">{humanize(detailed.failureReason)}</dd>
                              </div>
                            )}
                            {detailed.failureSubReason && (
                              <div>
                                <dt className="text-muted-foreground">Situation</dt>
                                <dd className="text-foreground">{humanize(detailed.failureSubReason)}</dd>
                              </div>
                            )}
                            {detailed.verificationResult && detailed.verificationResult !== 'NotPerformed' && (
                              <div className="sm:col-span-2">
                                <dt className="text-muted-foreground">Recipient verification</dt>
                                <dd className="text-foreground">
                                  {humanize(detailed.verificationResult)}
                                  {detailed.documentCategory ? ' · ' + humanize(detailed.documentCategory) : ''}
                                  {detailed.verificationRecordedAt ? ' · ' + formatDate(detailed.verificationRecordedAt) : ''}
                                </dd>
                              </div>
                            )}
                            {detailed.alternateRecipientName && (
                              <div className="sm:col-span-2">
                                <dt className="text-muted-foreground">Authorized alternate recipient</dt>
                                <dd className="text-foreground">
                                  {detailed.alternateRecipientName} · {detailed.alternateRecipientRelationship}
                                </dd>
                              </div>
                            )}
                            {detailed.contactAttemptMethod && (
                              <div className="sm:col-span-2">
                                <dt className="text-muted-foreground">Contact attempt</dt>
                                <dd className="text-foreground">
                                  {humanize(detailed.contactAttemptMethod)} · {humanize(detailed.contactAttemptOutcome ?? '')}
                                </dd>
                              </div>
                            )}
                            {detailed.attemptNote && (
                              <div className="sm:col-span-2">
                                <dt className="text-muted-foreground">Note</dt>
                                <dd className="text-foreground">{detailed.attemptNote}</dd>
                              </div>
                            )}
                          </dl>

                          {attemptErrors[attempt.attemptId] && (
                            <DataError message={attemptErrors[attempt.attemptId]} />
                          )}

                          <div>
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
                          </div>

                          {isExpanded && (
                            <ul className="flex flex-col gap-docket-sm border-t border-border pt-docket-sm">
                              {evidence.length === 0 && (
                                <li className="text-xs text-muted-foreground">No evidence files returned.</li>
                              )}
                              {evidence.map((item) => (
                                <li
                                  key={item.evidenceId}
                                  className="flex flex-wrap items-center justify-between gap-docket-sm rounded-md bg-muted/40 p-2 text-xs"
                                >
                                  <div className="flex min-w-0 flex-col">
                                    <span className="font-medium text-foreground">{humanize(item.evidenceType)}</span>
                                    <span className="text-muted-foreground">
                                      {item.mediaType} · {formatDate(item.uploadedAt)}
                                    </span>
                                    <code className="truncate font-mono text-[11px] text-muted-foreground">
                                      {item.contentHash}
                                    </code>
                                  </div>
                                  {item.downloadUrl && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      render={
                                        <a href={item.downloadUrl} target="_blank" rel="noreferrer" />
                                      }
                                    >
                                      <ArrowDownToLine data-icon="inline-start" aria-hidden="true" />
                                      <span>Download</span>
                                    </Button>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </article>
                      )
                    })
                  )}
                </CardContent>
              </Card>

              <div className="flex flex-col gap-docket-lg lg:col-span-5">
                {detail && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="font-heading text-lg font-semibold">
                        Assign shipment to a driver
                      </CardTitle>
                      <CardDescription>
                        Assign by driver account ID using shipment and instruction data from this record
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-docket-md">
                      <form onSubmit={(event) => void handleAssignment(event)}>
                        <FieldGroup className="gap-docket-md">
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
                          <Button type="submit" disabled={isSaving} className="w-fit">
                            {isSaving
                              ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                              : <Truck data-icon="inline-start" aria-hidden="true" />}
                            {isSaving ? 'Assigning…' : 'Save assignment'}
                          </Button>
                        </FieldGroup>
                      </form>
                      {assignmentResult && (
                        <Alert role="status">
                          <AlertTitle>Assignment returned by DeliveryAttemptService</AlertTitle>
                          <AlertDescription>
                            {assignmentResult.trackingNumber} · {assignmentResult.recipientName} · {humanize(assignmentResult.deliveryState)}
                          </AlertDescription>
                        </Alert>
                      )}
                    </CardContent>
                  </Card>
                )}

                <Card>
                  <CardHeader>
                    <CardTitle className="font-heading text-lg font-semibold">
                      Driver instruction decisions
                    </CardTitle>
                    <CardDescription>
                      Driver responses recorded for this shipment&apos;s instructions
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-docket-sm">
                    <DataError message={dataErrors.decisions} />
                    {decisions.length === 0 && !dataErrors.decisions ? (
                      <p className="text-sm text-muted-foreground">
                        {isLoading ? 'Loading decisions…' : 'No driver decisions returned.'}
                      </p>
                    ) : (
                      decisions.map((decision) => (
                        <article
                          className="flex flex-col gap-1 rounded-lg border border-border p-docket-sm text-sm"
                          key={decision.decisionId}
                        >
                          <div className="flex items-center justify-between gap-docket-sm">
                            <span className="font-medium text-foreground">{humanize(decision.decision)}</span>
                            <time dateTime={decision.decidedAt} className="text-xs tabular-nums text-muted-foreground">
                              {formatDate(decision.decidedAt)}
                            </time>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Instruction {decision.instructionId} · Driver {decision.driverId}
                          </p>
                          {decision.reason && <p className="text-xs text-foreground">{decision.reason}</p>}
                        </article>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>

          {/* 4. Instructions */}
          <TabsContent value="instructions">
            <div className="grid gap-docket-lg lg:grid-cols-12">
              <Card className="h-fit lg:col-span-5">
                <CardHeader>
                  <CardTitle className="font-heading text-lg font-semibold">
                    Add delivery instruction
                  </CardTitle>
                  <CardDescription>
                    Attach a new delivery instruction to this shipment
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={(event) => void handleInstructionCreate(event)}>
                    <FieldGroup className="gap-docket-md">
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-instruction-type`}>Instruction type</FieldLabel>
                        <NativeSelect id={`${prefix}-instruction-type`} name="instructionType" defaultValue="DeliveryLocation">
                          {instructionTypes.map((type) => (
                            <NativeSelectOption key={type} value={type}>{humanize(type)}</NativeSelectOption>
                          ))}
                        </NativeSelect>
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-dropoff-place`}>Drop-off place</FieldLabel>
                        <Input id={`${prefix}-dropoff-place`} name="dropOffPlace" maxLength={100} required />
                      </Field>
                      <div className="grid gap-docket-md sm:grid-cols-3">
                        <Field>
                          <FieldLabel htmlFor={`${prefix}-gate-code`}>Gate code</FieldLabel>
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
                      </div>
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-instruction-text`}>Instruction text</FieldLabel>
                        <Textarea id={`${prefix}-instruction-text`} name="instructionText" maxLength={500} rows={2} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-instruction-photo`}>Photo URL (optional)</FieldLabel>
                        <Input id={`${prefix}-instruction-photo`} name="photoUrl" type="url" maxLength={2048} />
                        <FieldDescription>Provide a URL already accepted by the instruction API.</FieldDescription>
                      </Field>
                      <Button type="submit" disabled={isSaving} className="w-fit">
                        {isSaving
                          ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                          : <Send data-icon="inline-start" aria-hidden="true" />}
                        Add instruction
                      </Button>
                    </FieldGroup>
                  </form>
                </CardContent>
              </Card>

              <Card className="lg:col-span-7">
                <CardHeader>
                  <CardTitle className="font-heading text-lg font-semibold">
                    Attached instructions
                  </CardTitle>
                  <CardDescription>
                    Review or edit existing delivery instructions
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-docket-sm">
                  <DataError message={dataErrors.instructions} />
                  {instructions.length === 0 && !dataErrors.instructions ? (
                    <p className="text-sm text-muted-foreground">
                      {isLoading ? 'Loading instructions…' : 'No instructions returned.'}
                    </p>
                  ) : (
                    instructions.map((instruction) => (
                      <details
                        className="rounded-lg border border-border p-docket-md"
                        key={instruction.id}
                      >
                        <summary className="flex cursor-pointer items-center justify-between gap-docket-sm text-sm font-medium text-foreground">
                          <span>
                            {humanize(instruction.type)} · {instruction.dropOffPlace}
                          </span>
                          <Badge variant="outline">{humanize(instruction.status)}</Badge>
                        </summary>
                        <form
                          className="mt-docket-md border-t border-border pt-docket-md"
                          onSubmit={(event) => void handleInstructionUpdate(event, instruction.id)}
                        >
                          <FieldGroup className="grid gap-docket-md sm:grid-cols-2">
                            <Field>
                              <FieldLabel htmlFor={`${prefix}-edit-type-${instruction.id}`}>Instruction type</FieldLabel>
                              <NativeSelect id={`${prefix}-edit-type-${instruction.id}`} name="instructionType" defaultValue={instruction.type}>
                                {instructionTypes.map((type) => (
                                  <NativeSelectOption key={type} value={type}>{humanize(type)}</NativeSelectOption>
                                ))}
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
                              <FieldLabel htmlFor={`${prefix}-edit-photo-${instruction.id}`}>Photo URL</FieldLabel>
                              <Input id={`${prefix}-edit-photo-${instruction.id}`} name="photoUrl" type="url" defaultValue={instruction.photoUrl ?? ''} maxLength={2048} />
                            </Field>
                            <Field className="sm:col-span-2">
                              <FieldLabel htmlFor={`${prefix}-edit-text-${instruction.id}`}>Instruction text</FieldLabel>
                              <Textarea id={`${prefix}-edit-text-${instruction.id}`} name="instructionText" defaultValue={instruction.text ?? ''} maxLength={500} rows={2} />
                            </Field>
                            <div className="sm:col-span-2">
                              <Button
                                type="submit"
                                variant="outline"
                                disabled={isSaving || instruction.status.toLowerCase() === 'completed'}
                              >
                                {isSaving
                                  ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                                  : <Save data-icon="inline-start" aria-hidden="true" />}
                                Save instruction
                              </Button>
                            </div>
                          </FieldGroup>
                        </form>
                      </details>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* 5. Returns & Reschedules */}
          <TabsContent value="requests">
            <div className="grid gap-docket-lg lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="font-heading text-lg font-semibold">Returns</CardTitle>
                  <CardDescription>Initiate a return or update an existing return status</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-docket-md">
                  <DataError message={dataErrors.returns} />
                  <form onSubmit={(event) => void handleReturnCreate(event)}>
                    <FieldGroup className="gap-docket-md">
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-return-reason`}>Return reason</FieldLabel>
                        <Textarea id={`${prefix}-return-reason`} name="returnReason" maxLength={500} required rows={2} />
                      </Field>
                      <Button type="submit" disabled={isSaving} className="w-fit">
                        {isSaving
                          ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                          : <Send data-icon="inline-start" aria-hidden="true" />}
                        Initiate return
                      </Button>
                    </FieldGroup>
                  </form>

                  <Separator />

                  <div className="flex flex-col gap-docket-sm">
                    {returns.length === 0 && !dataErrors.returns && (
                      <p className="text-sm text-muted-foreground">
                        {isLoading ? 'Loading returns…' : 'No return requests returned.'}
                      </p>
                    )}
                    {returns.map((request) => (
                      <article
                        className="flex flex-col gap-docket-sm rounded-lg border border-border p-docket-md text-sm"
                        key={request.returnId}
                      >
                        <div className="flex items-center justify-between gap-docket-sm">
                          <span className="font-medium text-foreground">{humanize(request.returnStatus)}</span>
                          <span className="text-xs tabular-nums text-muted-foreground">{formatDate(request.initiatedAt)}</span>
                        </div>
                        <p className="text-muted-foreground">{request.returnReason}</p>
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
                          <div className="flex flex-wrap items-end gap-docket-sm">
                            <Field className="min-w-44 flex-1">
                              <FieldLabel htmlFor={`${prefix}-return-status-${request.returnId}`}>Update status</FieldLabel>
                              <NativeSelect id={`${prefix}-return-status-${request.returnId}`} name="returnStatus" defaultValue={request.returnStatus}>
                                {returnStatuses.map((status) => (
                                  <NativeSelectOption key={status} value={status}>{humanize(status)}</NativeSelectOption>
                                ))}
                              </NativeSelect>
                            </Field>
                            <Button type="submit" variant="outline" disabled={isSaving}>Update status</Button>
                          </div>
                        </form>
                      </article>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="font-heading text-lg font-semibold">Reschedule requests</CardTitle>
                  <CardDescription>Create a request or process a pending delivery-date change</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-docket-md">
                  <DataError message={dataErrors.reschedules} />
                  <form onSubmit={(event) => void handleRescheduleCreate(event)}>
                    <FieldGroup className="gap-docket-md">
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-requested-date`}>Requested delivery date</FieldLabel>
                        <Input
                          id={`${prefix}-requested-date`}
                          name="requestedDeliveryDate"
                          type="datetime-local"
                          min={localDateTime(new Date(Date.now() + 60_000).toISOString())}
                          required
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`${prefix}-reschedule-reason`}>Reason</FieldLabel>
                        <Textarea id={`${prefix}-reschedule-reason`} name="rescheduleReason" maxLength={500} rows={2} required />
                      </Field>
                      <Button type="submit" disabled={isSaving} className="w-fit">
                        {isSaving
                          ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden="true" />
                          : <Send data-icon="inline-start" aria-hidden="true" />}
                        Create request
                      </Button>
                    </FieldGroup>
                  </form>

                  <Separator />

                  <div className="flex flex-col gap-docket-sm">
                    {reschedules.length === 0 && !dataErrors.reschedules && (
                      <p className="text-sm text-muted-foreground">
                        {isLoading ? 'Loading reschedules…' : 'No reschedule requests returned.'}
                      </p>
                    )}
                    {reschedules.map((request) => (
                      <article
                        className="flex flex-col gap-docket-sm rounded-lg border border-border p-docket-md text-sm"
                        key={request.requestId}
                      >
                        <div className="flex items-center justify-between gap-docket-sm">
                          <span className="font-medium tabular-nums text-foreground">
                            {formatDate(request.requestedDeliveryDate)}
                          </span>
                          <StatusBadge status={request.status} />
                        </div>
                        <p className="text-muted-foreground">{request.reason}</p>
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
                            <FieldGroup className="gap-docket-sm">
                              <div className="grid gap-docket-sm sm:grid-cols-2">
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
                              </div>
                              <Button type="submit" variant="outline" disabled={isSaving} className="w-fit">
                                Process request
                              </Button>
                            </FieldGroup>
                          </form>
                        )}
                      </article>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      )}
    </div>
  )
}
