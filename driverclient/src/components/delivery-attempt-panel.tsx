import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clock3,
  FileCheck2,
  LoaderCircle,
  Upload,
  X,
} from 'lucide-react'
import {
  getDriverAttempts,
  loadDriverSession,
  recordDriverAttempt,
  uploadAttemptEvidence,
  type AttemptResult,
  type DeliveryAttempt,
  type EvidenceType,
  type FailureReason,
  type RecordDeliveryAttemptRequest,
} from '@/api/driverApi'
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/components/ui/alert'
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
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Separator } from '@/components/ui/separator'
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

const failureReasons: { value: FailureReason; label: string }[] = [
  { value: 'RecipientUnavailable', label: 'Recipient unavailable' },
  { value: 'AddressIssue', label: 'Address issue' },
  { value: 'AccessBlocked', label: 'Access blocked' },
  { value: 'RecipientRefused', label: 'Recipient refused' },
  { value: 'Other', label: 'Other' },
]

const evidenceTypes: { value: EvidenceType; label: string }[] = [
  { value: 'DeliveryPhoto', label: 'Delivery photo' },
  { value: 'LocationProof', label: 'Location proof' },
  { value: 'Signature', label: 'Signature' },
  { value: 'Audio', label: 'Audio' },
  { value: 'Other', label: 'Other' },
]

interface DeliveryAttemptPanelProps {
  shipmentId: string
  deliveryState: string
  onAttemptRecorded: () => void
  onSessionExpired: () => void
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Something went wrong. Please try again.'
}

function formatCapturedAt(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function sortAttempts(attempts: DeliveryAttempt[]): DeliveryAttempt[] {
  return [...attempts].sort(
    (left, right) =>
      Date.parse(right.capturedAt) - Date.parse(left.capturedAt),
  )
}

export function DeliveryAttemptPanel({
  shipmentId,
  deliveryState,
  onAttemptRecorded,
  onSessionExpired,
}: DeliveryAttemptPanelProps) {
  const [attempts, setAttempts] = useState<DeliveryAttempt[]>([])
  const [historyVersion, setHistoryVersion] = useState(0)
  const [isLoadingHistory, setIsLoadingHistory] = useState(true)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [showAllAttempts, setShowAllAttempts] = useState(false)
  const [result, setResult] = useState<AttemptResult>('Delivered')
  const [failureReason, setFailureReason] = useState<FailureReason | null>(null)
  const [failureReasonError, setFailureReasonError] = useState(false)
  const [pendingRequest, setPendingRequest] =
    useState<RecordDeliveryAttemptRequest | null>(null)
  const [attemptError, setAttemptError] = useState<string | null>(null)
  const [attemptSuccess, setAttemptSuccess] = useState(false)
  const [isRecordingAnotherAttempt, setIsRecordingAnotherAttempt] =
    useState(false)
  const [isSubmittingAttempt, setIsSubmittingAttempt] = useState(false)
  const [evidenceType, setEvidenceType] =
    useState<EvidenceType>('DeliveryPhoto')
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null)
  const [evidenceFileError, setEvidenceFileError] = useState<string | null>(null)
  const [evidenceError, setEvidenceError] = useState<string | null>(null)
  const [evidenceSuccess, setEvidenceSuccess] = useState(false)
  const [isUploadingEvidence, setIsUploadingEvidence] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const controller = new AbortController()

    getDriverAttempts(shipmentId, controller.signal)
      .then((loadedAttempts) => {
        setAttempts(sortAttempts(loadedAttempts))
        setHistoryError(null)
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return

        if (!loadDriverSession()) {
          onSessionExpired()
          return
        }

        setHistoryError(getErrorMessage(error))
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingHistory(false)
        }
      })

    return () => controller.abort()
  }, [historyVersion, onSessionExpired, shipmentId])

  const evidencePreviewUrl = useMemo(() => {
    if (!evidenceFile || !evidenceFile.type.startsWith('image/')) return null
    return URL.createObjectURL(evidenceFile)
  }, [evidenceFile])

  useEffect(() => {
    return () => {
      if (evidencePreviewUrl) {
        URL.revokeObjectURL(evidencePreviewUrl)
      }
    }
  }, [evidencePreviewUrl])

  const latestAttempt = attempts[0] ?? null
  const previousAttempts = attempts.slice(1)
  const confirmedEvidence =
    latestAttempt?.evidence.filter((evidence) => Boolean(evidence.contentHash)) ??
    []
  const hasDelivered =
    deliveryState.toLowerCase() === 'delivered' ||
    latestAttempt?.result === 'Delivered'

  const stepOneDone = Boolean(latestAttempt) && !isRecordingAnotherAttempt
  const stepTwoActive = Boolean(latestAttempt)

  function handleResultChange(value: readonly string[]) {
    const nextResult = value[0]
    if (nextResult !== 'Delivered' && nextResult !== 'Failed') return

    setResult(nextResult)
    setFailureReasonError(false)
    setAttemptError(null)
  }

  function retryHistory() {
    setHistoryError(null)
    setIsLoadingHistory(true)
    setHistoryVersion((version) => version + 1)
  }

  async function handleRecordAttempt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAttemptError(null)
    setAttemptSuccess(false)

    if (result === 'Failed' && !failureReason) {
      setFailureReasonError(true)
      return
    }

    const currentRequest: RecordDeliveryAttemptRequest = {
      shipmentId,
      result,
      ...(result === 'Failed' && failureReason ? { failureReason } : {}),
      capturedAt: new Date().toISOString(),
      idempotencyKey: '',
    }
    const canReuseRequest =
      pendingRequest?.shipmentId === currentRequest.shipmentId &&
      pendingRequest.result === currentRequest.result &&
      pendingRequest.failureReason === currentRequest.failureReason
    const request = canReuseRequest
      ? pendingRequest
      : {
          ...currentRequest,
          idempotencyKey: crypto.randomUUID(),
        }

    setPendingRequest(request)
    setIsSubmittingAttempt(true)

    try {
      const recordedAttempt = await recordDriverAttempt(request)
      setAttempts((current) => sortAttempts([recordedAttempt, ...current]))
      setPendingRequest(null)
      setAttemptSuccess(true)
      setIsRecordingAnotherAttempt(false)
      setFailureReason(null)
      onAttemptRecorded()
    } catch (error) {
      if (!loadDriverSession()) {
        onSessionExpired()
      } else {
        setAttemptError(getErrorMessage(error))
      }
    } finally {
      setIsSubmittingAttempt(false)
    }
  }

  function handleEvidenceFileChange(file: File | null) {
    setEvidenceFile(file)
    setEvidenceFileError(null)
    setEvidenceError(null)
    setEvidenceSuccess(false)
    if (file && (file.size < 1 || file.size > 100 * 1024 * 1024)) {
      setEvidenceFileError('Choose a file that is no larger than 100 MB.')
    }
  }

  function clearSelectedFile() {
    setEvidenceFile(null)
    setEvidenceFileError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function handleUploadEvidence(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setEvidenceError(null)
    setEvidenceSuccess(false)

    if (!evidenceFile) {
      setEvidenceFileError('Choose a photo or evidence file to upload.')
      return
    }
    if (evidenceFile.size < 1 || evidenceFile.size > 100 * 1024 * 1024) {
      setEvidenceFileError('Choose a file that is no larger than 100 MB.')
      return
    }
    if (!latestAttempt) return

    setIsUploadingEvidence(true)
    try {
      const uploadedEvidence = await uploadAttemptEvidence(
        latestAttempt.attemptId,
        evidenceFile,
        evidenceType,
      )
      setAttempts((current) =>
        current.map((attempt) =>
          attempt.attemptId === uploadedEvidence.attemptId
            ? {
                ...attempt,
                evidence: [...attempt.evidence, uploadedEvidence],
              }
            : attempt,
        ),
      )
      setEvidenceFile(null)
      setEvidenceType('DeliveryPhoto')
      setEvidenceSuccess(true)
      if (fileInputRef.current) fileInputRef.current.value = ''
    } catch (error) {
      if (!loadDriverSession()) {
        onSessionExpired()
      } else {
        setEvidenceError(getErrorMessage(error))
      }
    } finally {
      setIsUploadingEvidence(false)
    }
  }

  return (
    <section aria-labelledby="delivery-outcome-heading">
      <Separator />
      <div className="flex flex-col gap-docket-md pt-docket-md">
        <div className="space-y-3">
          <div>
            <h3
              id="delivery-outcome-heading"
              className="font-heading text-base font-semibold"
            >
              Delivery outcome
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Record what happened at this stop, then attach supporting proof.
            </p>
          </div>

          <ol
            aria-label="Delivery recording steps"
            className="grid grid-cols-2 gap-2"
          >
            <li
              className={cn(
                'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold',
                stepOneDone
                  ? 'border-success/30 bg-docket-green-tint text-success-foreground'
                  : 'border-primary/40 bg-secondary text-secondary-foreground',
              )}
            >
              <span
                className={cn(
                  'grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold',
                  stepOneDone
                    ? 'bg-success text-success-foreground'
                    : 'bg-primary text-primary-foreground',
                )}
                aria-hidden="true"
              >
                {stepOneDone ? <Check className="size-3" /> : '1'}
              </span>
              <span>Record outcome</span>
            </li>
            <li
              className={cn(
                'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold',
                stepTwoActive
                  ? confirmedEvidence.length > 0
                    ? 'border-success/30 bg-docket-green-tint text-success-foreground'
                    : 'border-primary/40 bg-secondary text-secondary-foreground'
                  : 'border-border bg-muted/40 text-muted-foreground',
              )}
            >
              <span
                className={cn(
                  'grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold',
                  stepTwoActive
                    ? confirmedEvidence.length > 0
                      ? 'bg-success text-success-foreground'
                      : 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground',
                )}
                aria-hidden="true"
              >
                {confirmedEvidence.length > 0 ? (
                  <Check className="size-3" />
                ) : (
                  '2'
                )}
              </span>
              <span>Attach proof</span>
            </li>
          </ol>
        </div>

        {isLoadingHistory ? (
          <p className="text-sm text-muted-foreground" role="status">
            Loading attempt history…
          </p>
        ) : historyError ? (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertTitle>Attempt history unavailable</AlertTitle>
            <AlertDescription className="flex flex-col items-start gap-3">
              <p>{historyError}</p>
              <Button
                type="button"
                variant="outline"
                onClick={retryHistory}
              >
                Refresh route
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <>
            {latestAttempt && (
              <div className="space-y-2">
                <Card size="sm">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <CardTitle className="text-sm">
                          Most recent attempt
                        </CardTitle>
                        <CardDescription className="mt-1 inline-flex items-center gap-1">
                          <Clock3
                            aria-hidden="true"
                            data-icon="inline-start"
                          />
                          {formatCapturedAt(latestAttempt.capturedAt)}
                        </CardDescription>
                      </div>
                      <Badge
                        variant={
                          latestAttempt.result === 'Delivered'
                            ? 'success'
                            : 'destructive'
                        }
                      >
                        {latestAttempt.result}
                      </Badge>
                    </div>
                  </CardHeader>
                  {latestAttempt.failureReason && (
                    <CardContent className="pt-0 text-sm text-muted-foreground">
                      Reason:{' '}
                      {failureReasons.find(
                        ({ value }) => value === latestAttempt.failureReason,
                      )?.label ?? latestAttempt.failureReason}
                    </CardContent>
                  )}
                </Card>

                {previousAttempts.length > 0 && (
                  <div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground"
                      aria-expanded={showAllAttempts}
                      onClick={() => setShowAllAttempts((prev) => !prev)}
                    >
                      {showAllAttempts ? (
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
                      {showAllAttempts
                        ? 'Hide previous attempts'
                        : `Show previous attempts (${previousAttempts.length})`}
                    </Button>

                    {showAllAttempts && (
                      <ul className="mt-2 flex flex-col gap-2">
                        {previousAttempts.map((attempt) => (
                          <li
                            key={attempt.attemptId}
                            className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-foreground">
                                {formatCapturedAt(attempt.capturedAt)}
                              </p>
                              {attempt.failureReason && (
                                <p className="text-muted-foreground">
                                  {failureReasons.find(
                                    ({ value }) =>
                                      value === attempt.failureReason,
                                  )?.label ?? attempt.failureReason}
                                </p>
                              )}
                            </div>
                            <Badge
                              variant={
                                attempt.result === 'Delivered'
                                  ? 'success'
                                  : 'destructive'
                              }
                            >
                              {attempt.result}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            {hasDelivered ? (
              <Alert>
                <Check aria-hidden="true" />
                <AlertTitle>
                  {attemptSuccess ? 'Delivery recorded' : 'Stop marked delivered'}
                </AlertTitle>
                <AlertDescription>
                  You can attach or review delivery proof for this stop below.
                </AlertDescription>
              </Alert>
            ) : attemptSuccess ? (
              <Alert>
                <Check aria-hidden="true" />
                <AlertTitle>Attempt recorded</AlertTitle>
                <AlertDescription>
                  The delivery outcome has been saved. Attach supporting proof below if needed.
                </AlertDescription>
              </Alert>
            ) : null}

            {!hasDelivered &&
              latestAttempt?.result === 'Failed' &&
              !isRecordingAnotherAttempt && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    setIsRecordingAnotherAttempt(true)
                    setAttemptSuccess(false)
                  }}
                >
                  Record another attempt
                </Button>
              )}

            {!hasDelivered &&
              (!latestAttempt || isRecordingAnotherAttempt) && (
                <form
                  className="flex flex-col gap-4"
                  onSubmit={handleRecordAttempt}
                >
                  <FieldGroup>
                    <Field>
                      <FieldLabel>What happened?</FieldLabel>
                      <ToggleGroup
                        value={[result]}
                        onValueChange={handleResultChange}
                        variant="outline"
                        aria-label="Delivery outcome"
                        className="w-full"
                      >
                        <ToggleGroupItem
                          value="Delivered"
                          aria-label="Mark as delivered"
                          className="flex-1"
                        >
                          <Check data-icon="inline-start" aria-hidden="true" />
                          Delivered
                        </ToggleGroupItem>
                        <ToggleGroupItem
                          value="Failed"
                          aria-label="Mark as failed"
                          className="flex-1"
                        >
                          <AlertCircle
                            data-icon="inline-start"
                            aria-hidden="true"
                          />
                          Failed
                        </ToggleGroupItem>
                      </ToggleGroup>
                    </Field>

                    {result === 'Failed' && (
                      <Field data-invalid={failureReasonError}>
                        <FieldLabel>Failure reason</FieldLabel>
                        <ToggleGroup
                          value={failureReason ? [failureReason] : []}
                          onValueChange={(value) => {
                            const nextReason = value[0]
                            const matchingReason = failureReasons.find(
                              ({ value: reason }) => reason === nextReason,
                            )
                            if (matchingReason) {
                              setFailureReason(matchingReason.value)
                              setFailureReasonError(false)
                              setAttemptError(null)
                            }
                          }}
                          variant="outline"
                          orientation="vertical"
                          aria-label="Failure reason"
                          className="w-full"
                        >
                          {failureReasons.map(({ value, label }) => (
                            <ToggleGroupItem
                              key={value}
                              value={value}
                              aria-label={label}
                              className="w-full justify-start"
                            >
                              {label}
                            </ToggleGroupItem>
                          ))}
                        </ToggleGroup>
                        {failureReasonError && (
                          <FieldError>
                            Select a reason for the failed delivery.
                          </FieldError>
                        )}
                      </Field>
                    )}
                  </FieldGroup>

                  {attemptError && (
                    <Alert variant="destructive">
                      <AlertCircle aria-hidden="true" />
                      <AlertTitle>Could not record this attempt</AlertTitle>
                      <AlertDescription>{attemptError}</AlertDescription>
                    </Alert>
                  )}

                  <div className="flex flex-col gap-2 sm:flex-row">
                    {isRecordingAnotherAttempt && (
                      <Button
                        type="button"
                        variant="outline"
                        className="sm:w-auto"
                        disabled={isSubmittingAttempt}
                        onClick={() => {
                          setIsRecordingAnotherAttempt(false)
                          setAttemptError(null)
                          setFailureReasonError(false)
                        }}
                      >
                        Cancel
                      </Button>
                    )}
                    <Button
                      type="submit"
                      className="flex-1"
                      disabled={isSubmittingAttempt}
                    >
                      {isSubmittingAttempt ? (
                        <>
                          <LoaderCircle
                            className="animate-spin"
                            data-icon="inline-start"
                            aria-hidden="true"
                          />
                          Saving attempt
                        </>
                      ) : (
                        'Save delivery outcome'
                      )}
                    </Button>
                  </div>
                </form>
              )}

            {latestAttempt && (
              <>
                <Separator />
                <div className="flex flex-col gap-4">
                  <div>
                    <h4 className="font-heading text-sm font-semibold">
                      Supporting evidence
                    </h4>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Attach a photo or proof for the latest attempt.
                    </p>
                  </div>

                  {confirmedEvidence.length > 0 && (
                    <ul className="flex flex-col gap-2">
                      {confirmedEvidence.map((evidence) => (
                        <li
                          key={evidence.evidenceId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 p-3 text-sm"
                        >
                          <span className="inline-flex items-center gap-2 font-medium text-foreground">
                            <FileCheck2
                              className="size-4 text-primary"
                              aria-hidden="true"
                            />
                            {evidenceTypes.find(
                              ({ value }) => value === evidence.evidenceType,
                            )?.label ?? evidence.evidenceType}
                          </span>
                          {evidence.downloadUrl && (
                            <a
                              className="font-semibold text-primary underline-offset-4 hover:underline"
                              href={evidence.downloadUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              View file
                            </a>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {evidenceSuccess && (
                    <Alert>
                      <Check aria-hidden="true" />
                      <AlertTitle>Evidence uploaded</AlertTitle>
                      <AlertDescription>
                        Your file has been saved and linked to this attempt.
                      </AlertDescription>
                    </Alert>
                  )}

                  {evidenceError && (
                    <Alert variant="destructive">
                      <AlertCircle aria-hidden="true" />
                      <AlertTitle>Evidence upload failed</AlertTitle>
                      <AlertDescription>{evidenceError}</AlertDescription>
                    </Alert>
                  )}

                  <form
                    className="flex flex-col gap-4"
                    onSubmit={handleUploadEvidence}
                    noValidate
                  >
                    <FieldGroup>
                      <Field>
                        <FieldLabel>Evidence type</FieldLabel>
                        <ToggleGroup
                          value={[evidenceType]}
                          onValueChange={(value) => {
                            const nextType = value[0]
                            const matchingType = evidenceTypes.find(
                              ({ value: type }) => type === nextType,
                            )
                            if (matchingType) {
                              setEvidenceType(matchingType.value)
                            }
                          }}
                          variant="outline"
                          aria-label="Evidence type"
                          className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3"
                        >
                          {evidenceTypes.map(({ value, label }) => (
                            <ToggleGroupItem
                              key={value}
                              value={value}
                              aria-label={label}
                              className="w-full justify-start"
                            >
                              {label}
                            </ToggleGroupItem>
                          ))}
                        </ToggleGroup>
                      </Field>

                      <Field data-invalid={Boolean(evidenceFileError)}>
                        <FieldLabel htmlFor={`evidence-file-${shipmentId}`}>
                          Photo or evidence file
                        </FieldLabel>

                        <input
                          ref={fileInputRef}
                          id={`evidence-file-${shipmentId}`}
                          type="file"
                          accept="image/*,audio/*,application/pdf"
                          capture="environment"
                          className="sr-only"
                          aria-invalid={Boolean(evidenceFileError)}
                          onChange={(event) =>
                            handleEvidenceFileChange(
                              event.target.files?.[0] ?? null,
                            )
                          }
                        />

                        {evidenceFile ? (
                          <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 p-3">
                            {evidencePreviewUrl ? (
                              <img
                                src={evidencePreviewUrl}
                                alt="Selected evidence preview"
                                className="size-14 shrink-0 rounded-lg border border-border object-cover"
                              />
                            ) : (
                              <span
                                className="grid size-14 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground"
                                aria-hidden="true"
                              >
                                <FileCheck2 className="size-6" />
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-foreground">
                                {evidenceFile.name}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {formatFileSize(evidenceFile.size)}
                              </p>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="Remove selected file"
                              disabled={isUploadingEvidence}
                              onClick={clearSelectedFile}
                            >
                              <X aria-hidden="true" />
                            </Button>
                          </div>
                        ) : (
                          <label
                            htmlFor={`evidence-file-${shipmentId}`}
                            className={cn(
                              'flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-muted/25 p-docket-md text-center transition-colors hover:border-primary/40 hover:bg-muted/40 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50',
                              evidenceFileError
                                ? 'border-destructive'
                                : 'border-border',
                            )}
                          >
                            <span
                              className="grid size-10 place-items-center rounded-xl bg-secondary text-secondary-foreground"
                              aria-hidden="true"
                            >
                              <Camera className="size-5" />
                            </span>
                            <div>
                              <p className="text-sm font-semibold text-foreground">
                                Tap to take a photo or choose a file
                              </p>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                Images, audio, or PDF · Maximum size 100 MB
                              </p>
                            </div>
                          </label>
                        )}

                        {evidenceFileError && (
                          <FieldError>{evidenceFileError}</FieldError>
                        )}
                      </Field>
                    </FieldGroup>

                    <Button
                      type="submit"
                      variant="outline"
                      className="w-full"
                      disabled={isUploadingEvidence}
                    >
                      {isUploadingEvidence ? (
                        <>
                          <LoaderCircle
                            className="animate-spin"
                            data-icon="inline-start"
                            aria-hidden="true"
                          />
                          Uploading evidence
                        </>
                      ) : (
                        <>
                          <Upload
                            data-icon="inline-start"
                            aria-hidden="true"
                          />
                          Upload evidence
                        </>
                      )}
                    </Button>
                  </form>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </section>
  )
}
