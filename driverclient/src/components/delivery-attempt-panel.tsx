import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  Check,
  Clock3,
  FileCheck2,
  LoaderCircle,
  Upload,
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
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@/components/ui/toggle-group'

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

  const latestAttempt = attempts[0] ?? null
  const confirmedEvidence =
    latestAttempt?.evidence.filter((evidence) => Boolean(evidence.contentHash)) ??
    []
  const hasDelivered =
    deliveryState.toLowerCase() === 'delivered' ||
    latestAttempt?.result === 'Delivered'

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
    if (file && (file.size < 1 || file.size > 100 * 1024 * 1024)) {
      setEvidenceFileError('Choose a file that is no larger than 100 MB.')
    }
  }

  async function handleUploadEvidence(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setEvidenceError(null)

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
      <div className="flex flex-col gap-4 pt-5">
        <div>
          <h3
            id="delivery-outcome-heading"
            className="font-heading text-base font-semibold"
          >
            Delivery outcome
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Record what happened at this stop and attach supporting evidence.
          </p>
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
                className="min-h-11"
                onClick={retryHistory}
              >
                Refresh route
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <>
            {latestAttempt && (
              <Card size="sm">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-sm">
                        Most recent attempt
                      </CardTitle>
                      <CardDescription className="mt-1 inline-flex items-center gap-1">
                        <Clock3 aria-hidden="true" data-icon="inline-start" />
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
            )}

            {hasDelivered ? (
              <Alert>
                <Check aria-hidden="true" />
                <AlertTitle>Delivery recorded</AlertTitle>
                <AlertDescription>
                  This stop is marked delivered. You can still add evidence to
                  the latest attempt.
                </AlertDescription>
              </Alert>
            ) : null}

            {attemptSuccess && (
              <Alert>
                <Check aria-hidden="true" />
                <AlertTitle>Attempt recorded</AlertTitle>
                <AlertDescription>
                  The delivery outcome has been saved.
                </AlertDescription>
              </Alert>
            )}

            {!hasDelivered &&
              latestAttempt?.result === 'Failed' &&
              !isRecordingAnotherAttempt && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full"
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
                        <FieldError>Select a reason for the failed delivery.</FieldError>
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
                <Button
                  type="submit"
                  className="min-h-11 w-full"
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
              </form>
              )}

            {latestAttempt && (
              <>
                <Separator />
                <div className="flex flex-col gap-4">
                  <div>
                    <h4 className="text-sm font-semibold">Evidence</h4>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Upload a photo or other proof for the latest attempt.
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
                        <Input
                          ref={fileInputRef}
                          id={`evidence-file-${shipmentId}`}
                          type="file"
                          accept="image/*,audio/*,application/pdf"
                          className="min-h-11"
                          required
                          aria-invalid={Boolean(evidenceFileError)}
                          onChange={(event) =>
                            handleEvidenceFileChange(
                              event.target.files?.[0] ?? null,
                            )
                          }
                        />
                        <FieldDescription>
                          Images, audio, or PDF. Maximum file size: 100 MB.
                        </FieldDescription>
                        {evidenceFileError && (
                          <FieldError>{evidenceFileError}</FieldError>
                        )}
                      </Field>
                    </FieldGroup>

                    <Button
                      type="submit"
                      variant="outline"
                      className="min-h-11 w-full"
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
