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
  status: string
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
  instructions: DriverInstruction[]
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

export async function getDriverAssignments(
  signal?: AbortSignal,
): Promise<DriverAssignment[]> {
  let session = loadDriverSession()
  if (!session) {
    throw new DriverApiError('Your session has expired. Sign in again.', 401)
  }

  if (tokenExpiresSoon(session.accessTokenExpiresAt)) {
    session = await refreshDriverSession()
  }
  let accessToken = session.accessToken

  const utcDate = new Date().toISOString().slice(0, 10)
  const path = `/api/driver/assignments?date=${encodeURIComponent(`${utcDate}T00:00:00Z`)}`
  const request = () =>
    fetchFromService(
      `${deliveryBaseUrl}${path}`,
      {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        signal,
      },
      'DeliveryAttemptService',
    )

  let response = await request()
  if (response.status === 401) {
    session = await refreshDriverSession()
    accessToken = session.accessToken
    response = await request()
  }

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
