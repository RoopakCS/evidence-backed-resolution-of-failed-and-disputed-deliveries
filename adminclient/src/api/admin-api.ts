export interface AdminUser {
  id: string
  firstName: string
  lastName: string
  email: string
  role: string
}

export interface AdminSession {
  accessToken: string
  accessTokenExpiresAt: string
  refreshToken: string
  refreshTokenExpiresAt: string
  user: AdminUser
}

export interface Shipment {
  id: string
  trackingNumber: string
  customerId?: string
  receiverId?: string | null
  isReceiverClaimed?: boolean
  recipientName: string
  city: string
  state: string
  postalCode: string
  country: string
  status: string
  expectedDeliveryDate: string
  createdAt: string
}

export interface ShipmentDetail extends Shipment {
  requireRecipientSignature: boolean
  requireRecipientIdVerification: boolean
  allowAlternateRecipient: boolean
  customerId: string
  recipientPhone: string
  addressLine1: string
  addressLine2: string | null
  latitude: number | null
  longitude: number | null
  updatedAt: string
  instructions: DeliveryInstruction[]
}

export interface ShipmentStatusUpdate {
  id: string
  status: string
  note: string | null
  location: string | null
  occurredAt: string
}

export interface DeliveryInstruction {
  id: string
  shipmentId: string
  type: string
  dropOffPlace: string
  gateOrAccessCode: string | null
  floor: string | null
  door: string | null
  text: string | null
  photoUrl: string | null
  status: string
  createdAt: string
  updatedAt: string
}

export interface ReturnRequest {
  returnId: string
  shipmentId: string
  returnReason: string
  returnStatus: string
  initiatedAt: string
  completedAt: string | null
  updatedAt: string
}

export interface RescheduleRequest {
  requestId: string
  shipmentId: string
  requestedDeliveryDate: string
  reason: string
  status: string
  requestedAt: string
  processedAt: string | null
  processedByUserId: string | null
}

export interface UserProfile {
  id: string
  firstName: string
  lastName: string
  email: string
  phoneNumber: string
  role: string
  isActive: boolean
  address: string | null
  profilePhotoVersion?: string | null
  createdAt?: string
}

export interface DriverProfile {
  id: string
  userId: string
  licenseNumber: string
  vehicleType: string
  vehicleRegistrationNumber: string
  verificationStatus: string
  availabilityStatus: string
  createdAt: string
  updatedAt: string
}

export interface InstructionDecision {
  decisionId: string
  instructionId: string
  shipmentId: string
  driverId: string
  decision: string
  reason: string | null
  decidedAt: string
  createdAt: string
}

export interface DriverAssignment {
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
  instructions: Array<{
    id: string
    instructionType: string
    instructionText: string
    status: string
  }>
}

export interface PublicTracking {
  trackingNumber: string
  status: string
  statusUpdatedAt: string
  statusAge: string
  expectedDeliveryDate: string
  city: string
  state: string
  country: string
  history: ShipmentStatusUpdate[]
}

export interface Evidence {
  evidenceId: string
  attemptId: string
  evidenceType: string
  mediaType: string
  contentHash: string
  uploadedAt: string
  downloadUrl: string | null
}

export interface DeliveryAttempt {
  failureSubReason: string | null
  verificationResult: string
  documentCategory: string | null
  verificationRecordedAt: string | null
  handover: string
  alternateRecipientName: string | null
  alternateRecipientRelationship: string | null
  contactAttemptMethod: string | null
  contactAttemptOutcome: string | null
  attemptId: string
  shipmentId: string
  driverId: string
  result: string
  failureReason: string | null
  attemptNote: string | null
  capturedAt: string
  receivedAt: string
  createdAt: string
  evidence: Evidence[]
}

export class ApiError extends Error {
  readonly statusCode: number

  constructor(message: string, statusCode: number) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
  }
}

const SESSION_KEY = 'docket.admin.session'
const REFRESH_WINDOW_MS = 30_000
let refreshInProgress: Promise<AdminSession | null> | null = null

function isAdminSession(value: unknown): value is AdminSession {
  if (!value || typeof value !== 'object') return false
  const session = value as Partial<AdminSession>
  return Boolean(
    session.accessToken &&
    session.refreshToken &&
    session.user?.id &&
    ['administrator', 'supportagent'].includes(session.user.role?.toLowerCase()),
  )
}

export function getAdminSession(): AdminSession | null {
  const stored = localStorage.getItem(SESSION_KEY)
  if (!stored) return null

  try {
    const session: unknown = JSON.parse(stored)
    if (isAdminSession(session)) return session
  } catch {
    // Discard malformed local session data and require a fresh sign-in.
  }

  localStorage.removeItem(SESSION_KEY)
  return null
}

function saveAdminSession(session: AdminSession) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearAdminSession() {
  localStorage.removeItem(SESSION_KEY)
}

async function fetchBackend(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(path, { ...init, cache: 'no-store' })
  } catch {
    const service = path.startsWith('/api/auth') ||
      path.startsWith('/api/users') ||
      path.startsWith('/api/drivers')
      ? 'IdentityService'
      : path.startsWith('/api/v1/tickets') ? 'TicketManagementService'
      : path.startsWith('/api/shipments')
        ? 'ShipmentManagementService'
        : 'DeliveryAttemptService'
    throw new ApiError(
      `Could not connect to ${service}. Check that it is running and the Vite proxy target is correct.`,
      0,
    )
  }
}

async function readError(response: Response): Promise<string> {
  const fallback = response.statusText || `Request failed (${response.status})`
  try {
    const body: unknown = await response.json()
    if (body && typeof body === 'object') {
      const errorBody = body as {
        message?: unknown
        title?: unknown
        detail?: unknown
        error?: unknown
      }
      for (const candidate of [
        errorBody.message,
        errorBody.title,
        errorBody.detail,
        errorBody.error,
      ]) {
        if (typeof candidate === 'string' && candidate.trim()) return candidate
      }
    }
  } catch {
    // Non-JSON error responses use the status text below.
  }
  return fallback
}

async function refreshAdminSession(): Promise<AdminSession | null> {
  if (refreshInProgress) return refreshInProgress

  refreshInProgress = (async () => {
    const current = getAdminSession()
    if (!current) return null

    const response = await fetchBackend('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: current.refreshToken }),
    })

    if (response.status === 401 || response.status === 403) {
      clearAdminSession()
      return null
    }
    if (!response.ok) {
      throw new ApiError(await readError(response), response.status)
    }

    const refreshed = await response.json() as Omit<AdminSession, 'user'>
    const nextSession = { ...current, ...refreshed }
    saveAdminSession(nextSession)
    return nextSession
  })()

  try {
    return await refreshInProgress
  } finally {
    refreshInProgress = null
  }
}

export async function loginAdmin(
  emailOrPhone: string,
  password: string,
): Promise<AdminSession> {
  const response = await fetchBackend('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ emailOrPhone, password }),
  })

  if (!response.ok) {
    throw new ApiError(await readError(response), response.status)
  }

  const session: unknown = await response.json()
  if (!isAdminSession(session)) {
    throw new ApiError('This account does not have Administrator or Support Agent access.', 403)
  }

  saveAdminSession(session)
  return session
}

async function fetchAuthenticated(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  let session = getAdminSession()
  if (!session) throw new ApiError('Please sign in with an Administrator account.', 401)

  if (Date.parse(session.accessTokenExpiresAt) <= Date.now() + REFRESH_WINDOW_MS) {
    session = await refreshAdminSession()
    if (!session) throw new ApiError('Your session expired. Sign in again to continue.', 401)
  }

  const send = (accessToken: string) => {
    const headers = new Headers(init?.headers)
    headers.set('Authorization', `Bearer ${accessToken}`)
    headers.set('Accept', 'application/json')
    return fetchBackend(path, { ...init, headers })
  }

  let response = await send(session.accessToken)
  if (response.status !== 401) return response

  session = await refreshAdminSession()
  if (!session) throw new ApiError('Your session expired. Sign in again to continue.', 401)
  response = await send(session.accessToken)
  return response
}

export async function getAdminJson<T>(path: string): Promise<T> {
  const response = await fetchAuthenticated(path)
  if (!response.ok) throw new ApiError(await readError(response), response.status)
  return await response.json() as T
}

export async function requestAdminJson<T>(
  path: string,
  init: RequestInit,
): Promise<T> {
  const response = await fetchAuthenticated(path, init)
  if (!response.ok) throw new ApiError(await readError(response), response.status)
  if (response.status === 204) return undefined as T
  return await response.json() as T
}

export async function mutateAdminJson<T>(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH',
  body: unknown,
  idempotencyKey?: string,
): Promise<T> {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey)
  return requestAdminJson<T>(path, {
    method,
    headers,
    body: JSON.stringify(body),
  })
}

export async function getPublicJson<T>(path: string): Promise<T> {
  const response = await fetchBackend(path)
  if (!response.ok) throw new ApiError(await readError(response), response.status)
  return await response.json() as T
}

export async function revokeAdminSession(): Promise<string | null> {
  const session = getAdminSession()
  clearAdminSession()
  if (!session) return null

  try {
    const response = await fetchBackend('/api/auth/revoke', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    })
    if (!response.ok) return await readError(response)
  } catch (error) {
    return error instanceof Error ? error.message : 'The session could not be revoked.'
  }

  return null
}

export async function getAdminBlob(path: string): Promise<Blob> {
  const response = await fetchAuthenticated(path)
  if (!response.ok) throw new ApiError(await readError(response), response.status)
  return await response.blob()
}
