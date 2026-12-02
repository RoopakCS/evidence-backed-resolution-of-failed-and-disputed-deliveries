import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getDriverAssignments,
  loginDriver,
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
