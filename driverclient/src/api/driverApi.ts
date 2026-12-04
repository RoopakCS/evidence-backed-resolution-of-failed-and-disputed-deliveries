import { localDateKey } from '@/lib/date'

const identityBaseUrl = getBaseUrl(
  import.meta.env.VITE_IDENTITY_API_BASE_URL,
  '/identity',
)
const deliveryBaseUrl = getBaseUrl(
  import.meta.env.VITE_DELIVERY_API_BASE_URL,
  '/delivery',
)
const sessionStorageKey = 'docket_driver_session'

export interface DriverUser {
  id: string
  firstName: string
  lastName: string
  email: string
  phoneNumber: string
  role: string
  isActive: boolean
}

export interface DriverSession {
  accessToken: string
  accessTokenExpiresAt: string
  refreshToken: string
  refreshTokenExpiresAt: string
  user: DriverUser
}

export interface DriverInstruction {
  id: string
  instructionType: string
  instructionText: string
  photoUrl?: string | null
  audioUrl?: string | null
  videoUrl?: string | null
  status: string
}

export interface DriverAssignment {
  requireRecipientSignature: boolean
  requireRecipientIdVerification: boolean
  allowAlternateRecipient: boolean
  assignmentId: string
  assignmentStatus: 'Active' | 'Closed'
  closureReason: string | null
  closedAt: string | null
  shipmentId: string
  trackingNumber: string
  recipientName: string
  recipientPhone: string
  addressLine1: string
  addressLine2: string | null
  city: string
  state: string
  postalCode: string
  country: string
  latitude: number | null
  longitude: number | null
  deliveryState: string
  instructions: DriverInstruction[]
}

export type AttemptResult = 'Delivered' | 'Failed'
export type FailureReason =
  | 'RecipientUnavailable'
  | 'AddressIssue'
  | 'AccessBlocked'
  | 'RecipientRefused'
  | 'Other'
export type EvidenceType =
  | 'DeliveryPhoto'
  | 'Signature'
  | 'Audio'

export interface DeliveryEvidence {
  evidenceId: string
  attemptId: string
  evidenceType: EvidenceType
  mediaType: string
  contentHash: string
  uploadedAt: string
  downloadUrl: string | null
}

export interface DeliveryAttempt {
  assignmentId: string | null
  driverId: string
  latitude: number | null
  longitude: number | null
  attemptId: string
  shipmentId: string
  result: AttemptResult
  failureReason: FailureReason | null
  attemptNote: string | null
  capturedAt: string
  receivedAt: string
  createdAt: string
  evidence: DeliveryEvidence[]
}

export interface RecordDeliveryAttemptRequest {
  failureSubReason?: string
  handover?: 'NamedRecipient' | 'AlternateRecipient' | 'SafePlace'
  alternateRecipientName?: string
  alternateRecipientRelationship?: string
  verificationResult?: 'NotPerformed' | 'Verified' | 'Refused' | 'NoAcceptableId' | 'IdentityMismatch' | 'CouldNotComplete'
  documentCategory?: string
  contactAttemptMethod?: string
  contactAttemptOutcome?: string
  signatureStrokeCount?: number
  assignmentId: string
  attemptNote?: string
  latitude?: number
  longitude?: number
  shipmentId: string
  result: AttemptResult
  failureReason?: FailureReason
  capturedAt: string
  idempotencyKey: string
}

interface RefreshedTokens {
  accessToken: string
  accessTokenExpiresAt: string
  refreshToken: string
  refreshTokenExpiresAt: string
}

export class DriverApiError extends Error {
  readonly statusCode: number

  constructor(message: string, statusCode: number) {
    super(message)
    this.name = 'DriverApiError'
    this.statusCode = statusCode
  }
}

let refreshInFlight: Promise<DriverSession> | null = null

function getBaseUrl(configuredUrl: string | undefined, fallback: string): string {
  return (configuredUrl?.trim() || fallback).replace(/\/+$/, '')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

async function getResponseError(response: Response): Promise<DriverApiError> {
  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return new DriverApiError(
      `The request failed with status ${response.status}.`,
      response.status,
    )
  }

  if (isRecord(payload)) {
    if (typeof payload.error === 'string') {
      return new DriverApiError(payload.error, response.status)
    }

    if (typeof payload.title === 'string') {
      return new DriverApiError(payload.title, response.status)
    }

    if (isRecord(payload.errors)) {
      const firstError = Object.values(payload.errors).find(
        (messages) => Array.isArray(messages) && typeof messages[0] === 'string',
      )
      if (Array.isArray(firstError) && typeof firstError[0] === 'string') {
        return new DriverApiError(firstError[0], response.status)
      }
    }
  }

  return new DriverApiError(
    `The request failed with status ${response.status}.`,
    response.status,
  )
}

async function fetchFromService(
  url: string,
  init: RequestInit,
  serviceName: string,
): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }

    throw new DriverApiError(
      `Could not connect to ${serviceName}. Check that the backend is running and try again.`,
      0,
    )
  }
}

async function readJson<T>(response: Response, serviceName: string): Promise<T> {
  try {
    return (await response.json()) as T
  } catch {
    throw new DriverApiError(
      `${serviceName} returned an invalid response.`,
      response.status,
    )
  }
}

export function loadDriverSession(): DriverSession | null {
  const rawSession = window.sessionStorage.getItem(sessionStorageKey)
  if (!rawSession) return null

  try {
    const session = JSON.parse(rawSession) as DriverSession
    if (
      !session.accessToken ||
      !session.refreshToken ||
      session.user?.role !== 'Driver'
    ) {
      window.sessionStorage.removeItem(sessionStorageKey)
      return null
    }

    return session
  } catch {
    window.sessionStorage.removeItem(sessionStorageKey)
    return null
  }
}

function saveDriverSession(session: DriverSession): void {
  window.sessionStorage.setItem(sessionStorageKey, JSON.stringify(session))
}

export function clearDriverSession(): void {
  window.sessionStorage.removeItem(sessionStorageKey)
}

export async function loginDriver(
  emailOrPhone: string,
  password: string,
): Promise<DriverSession> {
  const response = await fetchFromService(
    `${identityBaseUrl}/api/auth/login`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ emailOrPhone, password }),
    },
    'IdentityService',
  )

  if (!response.ok) {
    throw await getResponseError(response)
  }

  const session = await readJson<DriverSession>(response, 'IdentityService')
  if (session.user?.role !== 'Driver') {
    throw new DriverApiError(
      'This app is for Driver accounts. Sign in with a driver account.',
      403,
    )
  }
  if (!session.user.isActive) {
    throw new DriverApiError(
      'This driver account is inactive. Contact support for help.',
      403,
    )
  }

  saveDriverSession(session)
  return session
}

async function refreshDriverSession(): Promise<DriverSession> {
  if (refreshInFlight) return refreshInFlight

  const currentSession = loadDriverSession()
  if (!currentSession) {
    throw new DriverApiError('Your session has expired. Sign in again.', 401)
  }

  refreshInFlight = (async () => {
    const response = await fetchFromService(
      `${identityBaseUrl}/api/auth/refresh`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refreshToken: currentSession.refreshToken }),
      },
      'IdentityService',
    )

    if (!response.ok) {
      clearDriverSession()
      throw await getResponseError(response)
    }

    const tokens = await readJson<RefreshedTokens>(response, 'IdentityService')
    const updatedSession = { ...currentSession, ...tokens }
    saveDriverSession(updatedSession)
    return updatedSession
  })()

  try {
    return await refreshInFlight
  } finally {
    refreshInFlight = null
  }
}

function tokenExpiresSoon(expiresAt: string): boolean {
  const expiration = Date.parse(expiresAt)
  return Number.isNaN(expiration) || expiration - Date.now() < 30_000
}

async function authenticatedDeliveryRequest(
  path: string,
  init: RequestInit = {},
  baseUrl = deliveryBaseUrl,
): Promise<Response> {
  let session = loadDriverSession()
  if (!session) {
    throw new DriverApiError('Your session has expired. Sign in again.', 401)
  }

  if (tokenExpiresSoon(session.accessTokenExpiresAt)) {
    session = await refreshDriverSession()
  }
  let accessToken = session.accessToken

  const request = () => {
    const headers = new Headers(init.headers)
    headers.set('Accept', 'application/json')
    headers.set('Authorization', `Bearer ${accessToken}`)

    return fetchFromService(
      `${baseUrl}${path}`,
      { ...init, headers },
      'DeliveryAttemptService',
    )
  }

  let response = await request()
  if (response.status === 401) {
    session = await refreshDriverSession()
    accessToken = session.accessToken
    response = await request()
  }

  return response
}

export async function getDriverAssignments(
  signal?: AbortSignal,
  includeAllDates = false,
): Promise<DriverAssignment[]> {
  const localDate = localDateKey()
  const path = includeAllDates ? '/api/driver/assignments?includeAllDates=true' : `/api/driver/assignments?date=${encodeURIComponent(`${localDate}T00:00:00Z`)}`
  const response = await authenticatedDeliveryRequest(path, { signal })

  if (!response.ok) {
    throw await getResponseError(response)
  }

  const assignments = await readJson<DriverAssignment[]>(
    response,
    'DeliveryAttemptService',
  )
  if (!Array.isArray(assignments)) {
    throw new DriverApiError(
      'DeliveryAttemptService returned an invalid assignment list.',
      response.status,
    )
  }

  return assignments
}

export const getDriverInstructions = (shipmentId: string, signal?: AbortSignal) =>
  serviceJson<DriverInstruction[]>(`/api/driver/assignments/${encodeURIComponent(shipmentId)}/instructions`, { signal })

export async function getDriverAttempts(
  shipmentId: string,
  signal?: AbortSignal,
): Promise<DeliveryAttempt[]> {
  const response = await authenticatedDeliveryRequest(
    `/api/attempts/shipment/${encodeURIComponent(shipmentId)}`,
    { signal },
  )

  if (!response.ok) {
    throw await getResponseError(response)
  }

  const attempts = await readJson<DeliveryAttempt[]>(
    response,
    'DeliveryAttemptService',
  )
  if (!Array.isArray(attempts)) {
    throw new DriverApiError(
      'DeliveryAttemptService returned an invalid attempt history.',
      response.status,
    )
  }

  return attempts
}

export async function recordDriverAttempt(
  request: RecordDeliveryAttemptRequest,
): Promise<DeliveryAttempt> {
  const response = await authenticatedDeliveryRequest('/api/attempts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })

  if (!response.ok) {
    throw await getResponseError(response)
  }

  return readJson<DeliveryAttempt>(response, 'DeliveryAttemptService')
}

export async function uploadAttemptEvidence(
  attemptId: string,
  file: File,
  evidenceType: EvidenceType,
  capture?: { id: string; capturedAt: string; latitude?: number; longitude?: number },
): Promise<DeliveryEvidence> {
  if (!globalThis.crypto?.subtle) {
    throw new DriverApiError(
      'Evidence upload requires HTTPS or localhost. Your captures remain saved on this device; reconnect using HTTPS to continue.',
      0,
    )
  }

  const fileBytes = await file.arrayBuffer()
  const digest = await globalThis.crypto.subtle.digest('SHA-256', fileBytes)
  const contentHash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
  const mediaType = file.type || 'application/octet-stream'

  const uploadUrlResponse = await authenticatedDeliveryRequest(
    '/api/evidence/upload-url',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attemptId,
        fileName: file.name,
        mediaType,
        fileSize: file.size,
        evidenceType,
        captureId: capture?.id,
        capturedAt: capture?.capturedAt,
        latitude: capture?.latitude,
        longitude: capture?.longitude,
      }),
    },
  )

  if (!uploadUrlResponse.ok) {
    throw await getResponseError(uploadUrlResponse)
  }

  const upload = await readJson<{
    evidenceId: string
    uploadUrl: string
    uploadMethod?: string
    requiredUploadHeaders?: Record<string, string>
    uploadFormFields?: Record<string, string>
  }>(uploadUrlResponse, 'DeliveryAttemptService')

  if (!upload.uploadUrl || !upload.evidenceId) {
    throw new DriverApiError(
      'DeliveryAttemptService returned incomplete upload details.',
      uploadUrlResponse.status,
    )
  }

  const formFields = upload.uploadFormFields ?? {}
  // A repeated capture gets the same ticket. Recover a lost upload/confirmation response
  // before sending another object to storage.
  if (capture) {
    try {
      return await serviceJson<DeliveryEvidence>('/api/evidence/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ evidenceId: upload.evidenceId, contentHash, uploadConfirmation: true }),
      })
    } catch (error) {
      if (!(error instanceof DriverApiError) || error.statusCode !== 409) throw error
    }
  }
  const hasFormFields = Object.keys(formFields).length > 0
  let uploadBody: BodyInit = file
  const uploadHeaders = { ...(upload.requiredUploadHeaders ?? {}) }

  if (hasFormFields) {
    const formData = new FormData()
    for (const [key, value] of Object.entries(formFields)) {
      formData.append(key, value)
    }
    formData.append('file', file)
    uploadBody = formData
  }

  const storageResponse = await fetchFromService(
    upload.uploadUrl,
    {
      method: upload.uploadMethod ?? (hasFormFields ? 'POST' : 'PUT'),
      headers: uploadHeaders,
      body: uploadBody,
    },
    'evidence storage',
  )

  if (!storageResponse.ok) {
    throw await getResponseError(storageResponse)
  }

  const confirmationResponse = await authenticatedDeliveryRequest(
    '/api/evidence/confirm',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        evidenceId: upload.evidenceId,
        contentHash,
        uploadConfirmation: true,
      }),
    },
  )

  if (!confirmationResponse.ok) {
    throw await getResponseError(confirmationResponse)
  }

  return readJson<DeliveryEvidence>(
    confirmationResponse,
    'DeliveryAttemptService',
  )
}

export async function logoutDriver(): Promise<void> {
  const session = loadDriverSession()
  clearDriverSession()
  if (!session) return

  const response = await fetchFromService(
    `${identityBaseUrl}/api/auth/revoke`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.accessToken}`,
      },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    },
    'IdentityService',
  )

  if (!response.ok) {
    throw await getResponseError(response)
  }
}

export interface InstructionDecisionRequest {
  instructionId: string
  shipmentId: string
  deliveryAttemptId?: string
  decision: 'Accepted' | 'Declined' | 'Followed' | 'NotFollowed'
  reason?: string
  decidedAt: string
  idempotencyKey: string
}

export interface InstructionDecision extends InstructionDecisionRequest {
  decisionId: string
  driverId: string
}

async function serviceJson<T>(path: string, init: RequestInit = {}, baseUrl = deliveryBaseUrl): Promise<T> {
  const response = await authenticatedDeliveryRequest(path, init, baseUrl)
  if (!response.ok) throw await getResponseError(response)
  return readJson<T>(response, 'Docket')
}

export const recordInstructionDecision = (request: InstructionDecisionRequest) =>
  serviceJson<InstructionDecision>('/api/driver/instructions/decision', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
  })

export const getInstructionDecisions = (shipmentId: string) =>
  serviceJson<InstructionDecision[]>(`/api/driver/instructions/shipment/${encodeURIComponent(shipmentId)}/decisions`)

export const getAttemptEvidence = (attemptId: string) =>
  serviceJson<DeliveryEvidence[]>(`/api/evidence/attempt/${encodeURIComponent(attemptId)}`)

export const getDriverAssignmentHistory = () => serviceJson<DriverAssignment[]>('/api/driver/assignments/history')

export interface EvidencePolicy {
  requirePhoto: boolean
  recommendPhoto: boolean
  requireGps: boolean
  requireSignature: boolean
  requireIdentityVerification: boolean
  requireContactAttempt: boolean
  allowAlternateRecipient: boolean
  failureReasons: { code: FailureReason; label: string; subReasons: { code: string; label: string }[] }[]
  documentCategories: string[]
  contactMethods: string[]
  contactOutcomes: string[]
  errors: string[]
  signatureRefusal: { failureReason: FailureReason; failureSubReason: string }
  verificationFailures: { result: NonNullable<RecordDeliveryAttemptRequest['verificationResult']>; label: string; failureReason: FailureReason; failureSubReason: string }[]
}
export interface PreparedAttempt {
  attemptId: string
  version: number
  submitted: boolean
  ready: boolean
  policy: EvidencePolicy
  evidence: { id: string; captureId: string | null; evidenceType: EvidenceType; isConfirmed: boolean; deletionRequested: boolean }[]
}
export const getEvidencePolicy = (request: Pick<RecordDeliveryAttemptRequest, 'assignmentId' | 'result' | 'failureReason' | 'failureSubReason' | 'handover'>) =>
  serviceJson<EvidencePolicy>('/api/attempts/evidence-policy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) })
export const prepareDriverAttempt = (request: RecordDeliveryAttemptRequest) => serviceJson<PreparedAttempt>('/api/attempts/drafts', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
})
export const updatePreparedAttempt = (id: string, request: RecordDeliveryAttemptRequest, draftVersion: number) => serviceJson<PreparedAttempt>(`/api/attempts/${encodeURIComponent(id)}/draft`, {
  method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...request, draftVersion }),
})
export const getPreparedAttempt = (id: string) => serviceJson<PreparedAttempt>(`/api/attempts/${encodeURIComponent(id)}/readiness`)
export const finalizeDriverAttempt = (id: string) => serviceJson<DeliveryAttempt>(`/api/attempts/${encodeURIComponent(id)}/submit`, { method: 'POST' })
export async function deleteTemporaryEvidence(id: string): Promise<void> {
  const response = await authenticatedDeliveryRequest(`/api/evidence/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!response.ok && response.status !== 404) throw await getResponseError(response)
}

export interface DriverProfile {
  licenseNumber: string
  vehicleType: string
  vehicleRegistrationNumber: string
  verificationStatus: string
  availabilityStatus: 'Available' | 'Unavailable'
}

export const getDriverProfile = () => serviceJson<DriverProfile>('/api/drivers/me', {}, identityBaseUrl)
export const updateDriverAvailability = (availabilityStatus: DriverProfile['availabilityStatus']) =>
  serviceJson<DriverProfile>('/api/drivers/me/availability', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ availabilityStatus }),
  }, identityBaseUrl)
