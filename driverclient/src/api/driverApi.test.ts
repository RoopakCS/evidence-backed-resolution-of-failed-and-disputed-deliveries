import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getDriverAssignments,
  getDriverInstructions,
  loginDriver,
  recordDriverAttempt,
  recordInstructionDecision,
  getDriverProfile,
  type DriverSession,
} from './driverApi'

function createMemoryStorage(): Storage {
  const values = new Map<string, string>()

  return {
    get length() {
      return values.size
    },
    clear() {
      values.clear()
    },
    getItem(key) {
      return values.get(key) ?? null
    },
    key(index) {
      return Array.from(values.keys())[index] ?? null
    },
    removeItem(key) {
      values.delete(key)
    },
    setItem(key, value) {
      values.set(key, String(value))
    },
  }
}

function createDriverSession(
  overrides: Partial<DriverSession> = {},
): DriverSession {
  return {
    accessToken: 'access-token',
    accessTokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
    refreshToken: 'refresh-token',
    refreshTokenExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    user: {
      id: 'driver-id',
      firstName: 'Alex',
      lastName: 'Driver',
      email: 'alex@example.test',
      phoneNumber: '+15555550123',
      role: 'Driver',
      isActive: true,
    },
    ...overrides,
  }
}

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubGlobal('window', { sessionStorage: createMemoryStorage() })
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('driver workflow contracts', () => {
  beforeEach(() => {
    window.sessionStorage.setItem('docket_driver_session', JSON.stringify(createDriverSession()))
  })

  it('refreshes current instructions with media and the driver authorization', async () => {
    const instructions = [{ id: 'instruction', instructionType: 'Other', instructionText: '', status: 'Pending', photoUrl: 'https://media.example/photo.jpg', audioUrl: 'https://media.example/audio.webm', videoUrl: 'https://media.example/video.mp4' }]
    fetchMock.mockResolvedValue(new Response(JSON.stringify(instructions)))
    expect(await getDriverInstructions('shipment-id')).toEqual(instructions)
    expect(fetchMock.mock.calls[0][0]).toBe('/delivery/api/driver/assignments/shipment-id/instructions')
    expect(new Headers(fetchMock.mock.calls[0][1]!.headers).get('Authorization')).toBe('Bearer access-token')
  })

  it('sends the failure note, capture metadata and original idempotency key', async () => {
    const request = { assignmentId: 'assignment-id', shipmentId: 'shipment-id', result: 'Failed' as const, failureReason: 'AccessBlocked' as const, attemptNote: 'Gate locked.', latitude: 13, longitude: 80, capturedAt: '2026-12-03T09:00:00Z', idempotencyKey: 'stable-key' }
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ attemptId: 'attempt-id' }), { status: 201 }))
    await recordDriverAttempt(request)
    expect(fetchMock.mock.calls[0][0]).toBe('/delivery/api/attempts')
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual(request)
  })

  it('records declining an instruction separately from delivery outcome', async () => {
    const request = { instructionId: 'instruction-id', shipmentId: 'shipment-id', decision: 'Declined' as const, reason: 'Desk closed.', decidedAt: '2026-12-03T09:00:00Z', idempotencyKey: 'decision-key' }
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ decisionId: 'decision-id' }), { status: 201 }))
    await recordInstructionDecision(request)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('/delivery/api/driver/instructions/decision')
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual(request)
  })

  it('uses IdentityService with bearer authentication for the profile', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ verificationStatus: 'Verified' }), { status: 200 }))
    await getDriverProfile()
    expect(fetchMock.mock.calls[0][0]).toBe('/identity/api/drivers/me')
    expect(new Headers(fetchMock.mock.calls[0][1]!.headers).get('Authorization')).toBe('Bearer access-token')
  })
})

describe('driver API authentication', () => {
  it('stores an active Driver session after login', async () => {
    const session = createDriverSession()
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(session), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    await expect(loginDriver(session.user.email, 'password')).resolves.toEqual(
      session,
    )
    expect(
      window.sessionStorage.getItem('docket_driver_session'),
    ).toBe(JSON.stringify(session))
  })

  it('rejects non-driver roles without storing a session', async () => {
    const session = createDriverSession({
      user: { ...createDriverSession().user, role: 'Administrator' },
    })
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(session), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    await expect(
      loginDriver(session.user.email, 'password'),
    ).rejects.toMatchObject({ statusCode: 403 })
    expect(
      window.sessionStorage.getItem('docket_driver_session'),
    ).toBeNull()
  })

  it('refreshes an expiring access token before loading assignments', async () => {
    const session = createDriverSession({
      accessTokenExpiresAt: new Date(Date.now() - 1_000).toISOString(),
    })
    window.sessionStorage.setItem(
      'docket_driver_session',
      JSON.stringify(session),
    )
    const refreshedTokens = {
      accessToken: 'refreshed-access-token',
      accessTokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      refreshToken: 'refreshed-refresh-token',
      refreshTokenExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    }
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify(refreshedTokens), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response('[]', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )

    await expect(getDriverAssignments()).resolves.toEqual([])

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      '/identity/api/auth/refresh',
    )
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain(
      '/delivery/api/driver/assignments?date=',
    )
    expect(
      new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get('Authorization'),
    ).toBe('Bearer refreshed-access-token')
    expect(
      JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)),
    ).toEqual({ refreshToken: session.refreshToken })
    expect(
      JSON.parse(
        window.sessionStorage.getItem('docket_driver_session') ?? 'null',
      ).accessToken,
    ).toBe('refreshed-access-token')
  })
})
