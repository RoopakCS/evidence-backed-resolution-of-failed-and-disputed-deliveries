import type {
  ApiErrorDetail,
  LoginRequest,
  LoginResponse,
  RefreshRequest,
  RefreshResponse,
  RegisterRequest,
  RevokeRefreshTokenRequest,
  UserResponse,
} from '../types/auth';

const API_BASE_URL = (import.meta.env?.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const AUTH_STORAGE_KEY = 'docket_customer_auth';

let inFlightRefresh: { epoch: number; token: string; promise: Promise<LoginResponse | null> } | null = null;
let sessionEpoch = 0;
let memorySession: LoginResponse | null = null;
let memoryOnly = false;
let sessionChangeListener: ((session: LoginResponse | null) => void) | null = null;

export function setSessionChangeListener(
  listener: ((session: LoginResponse | null) => void) | null
): void {
  sessionChangeListener = listener;
}

function notifySessionChange(session: LoginResponse | null): void {
  sessionChangeListener?.(session);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isTokens(value: unknown): value is RefreshResponse {
  if (!isRecord(value)) return false;
  return ['accessToken', 'refreshToken'].every((key) => typeof value[key] === 'string' && value[key].trim().length > 0)
    && ['accessTokenExpiresAt', 'refreshTokenExpiresAt'].every((key) => typeof value[key] === 'string' && Number.isFinite(Date.parse(value[key])));
}

function isSession(value: unknown): value is LoginResponse {
  if (!isTokens(value) || !isRecord(value) || !isRecord(value.user)) return false;
  const user = value.user;
  return user.role === 'Customer' && typeof user.isActive === 'boolean'
    && ['id', 'firstName', 'lastName', 'email', 'phoneNumber'].every((key) => typeof user[key] === 'string')
    && typeof user.id === 'string' && user.id.length > 0;
}

export function saveAuthSession(session: LoginResponse): void {
  memorySession = session;
  try { localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session)); memoryOnly = false; }
  catch { memoryOnly = true; }
}

export function clearAuthSession(): void {
  sessionEpoch += 1;
  memorySession = null;
  try { localStorage.removeItem(AUTH_STORAGE_KEY); memoryOnly = false; } catch { memoryOnly = true; }
  notifySessionChange(null);
}

export function loadAuthSession(): LoginResponse | null {
  const fromMemory = () => {
    if (memorySession && Date.parse(memorySession.refreshTokenExpiresAt) <= Date.now()) clearAuthSession();
    return memorySession;
  };
  if (memoryOnly) return fromMemory();
  let raw: string | null;
  try { raw = localStorage.getItem(AUTH_STORAGE_KEY); }
  catch { return fromMemory(); }
  if (!raw) { memorySession = null; return null; }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isSession(parsed) || Date.parse(parsed.refreshTokenExpiresAt) <= Date.now()) {
      clearAuthSession();
      return null;
    }
    memorySession = parsed;
    return parsed;
  } catch {
    clearAuthSession();
    return null;
  }
}

// Called by App's effect, not at module import, so StrictMode can clean up safely.
export function subscribeToAuthStorage(): () => void {
  const onStorage = (event: StorageEvent) => {
    try { if (event.storageArea !== localStorage) return; } catch { return; }
    if (event.key !== AUTH_STORAGE_KEY && event.key !== null) return;
    const previousUser = memorySession?.user.id;
    memoryOnly = false;
    memorySession = null;
    const next = loadAuthSession();
    if (!next || previousUser !== next.user.id) sessionEpoch += 1;
    notifySessionChange(next);
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

export class AuthApiError extends Error {
  statusCode: number;
  fieldErrors?: Record<string, string>;

  constructor(detail: ApiErrorDetail) {
    super(detail.message);
    this.name = 'AuthApiError';
    this.statusCode = detail.statusCode;
    this.fieldErrors = detail.fieldErrors;
  }
}

interface ValidationProblemPayload {
  title?: string;
  status?: number;
  errors?: Record<string, string[]>;
  error?: string;
  statusCode?: number;
}

function normalizeFieldKey(key: string): string {
  if (!key) return key;
  return key.charAt(0).toLowerCase() + key.slice(1);
}

export async function parseErrorResponse(response: Response): Promise<ApiErrorDetail> {
  const statusCode = response.status;
  let payload: ValidationProblemPayload;

  try {
    payload = (await response.json()) as ValidationProblemPayload;
  } catch {
    return {
      statusCode,
      message: `Request failed with status ${statusCode}.`,
    };
  }

  if (payload?.error) {
    return {
      statusCode: payload.statusCode ?? statusCode,
      message: payload.error,
    };
  }

  if (payload?.errors) {
    const fieldErrors: Record<string, string> = {};
    for (const [rawKey, messages] of Object.entries(payload.errors)) {
      if (messages && messages.length > 0) {
        fieldErrors[normalizeFieldKey(rawKey)] = messages[0];
      }
    }
    const firstFieldError = Object.values(fieldErrors)[0];
    return {
      statusCode: payload.status ?? statusCode,
      message: firstFieldError || payload.title || 'Please check the highlighted fields.',
      fieldErrors,
    };
  }

  return {
    statusCode,
    message: payload?.title || `Request failed with status ${statusCode}.`,
  };
}

async function readJson(response: Response): Promise<unknown> {
  try { return await response.json(); }
  catch { throw new AuthApiError({ statusCode: 502, message: 'The authentication service returned an invalid response. Please try again.' }); }
}

async function revokeTokenBestEffort(accessToken: string, refreshToken: string): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/api/auth/revoke`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ refreshToken } satisfies RevokeRefreshTokenRequest),
    });
  } catch { /* Local logout does not depend on revocation availability. */ }
}

async function postAuth<TBody>(path: string, body: TBody): Promise<LoginResponse> {
  const epoch = ++sessionEpoch;
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body),
    });
  } catch { throw new AuthApiError({ statusCode: 0, message: 'Unable to reach the authentication service. Please try again.' }); }
  if (!response.ok) throw new AuthApiError(await parseErrorResponse(response));
  const data = await readJson(response);
  if (!isSession(data)) {
    if (isTokens(data)) void revokeTokenBestEffort(data.accessToken, data.refreshToken);
    const wrongRole = isRecord(data) && isRecord(data.user) && typeof data.user.role === 'string' && data.user.role !== 'Customer';
    throw new AuthApiError({ statusCode: wrongRole ? 403 : 502, message: wrongRole ? 'This portal is for Customer accounts only.' : 'The authentication service returned an invalid session. Please try again.' });
  }
  if (epoch !== sessionEpoch) {
    void revokeTokenBestEffort(data.accessToken, data.refreshToken);
    throw expiredSession();
  }
  if (Date.parse(data.refreshTokenExpiresAt) <= Date.now() || Date.parse(data.accessTokenExpiresAt) <= Date.now()) {
    throw new AuthApiError({ statusCode: 502, message: 'The authentication service returned expired tokens. Please sign in again.' });
  }
  saveAuthSession(data);
  notifySessionChange(data);
  return data;
}

export function registerCustomer(payload: Omit<RegisterRequest, 'role'>): Promise<LoginResponse> {
  return postAuth('/api/auth/register', { ...payload, role: 'Customer' } satisfies RegisterRequest);
}

export function loginCustomer(payload: LoginRequest): Promise<LoginResponse> {
  return postAuth('/api/auth/login', payload);
}

function expiredSession(): AuthApiError {
  return new AuthApiError({ statusCode: 401, message: 'Session expired. Please sign in.' });
}

function isTokenExpiringSoon(expiresAt: string): boolean {
  return Date.parse(expiresAt) - Date.now() < 30_000;
}

function isCurrent(session: LoginResponse, epoch: number): boolean {
  const current = loadAuthSession();
  return epoch === sessionEpoch && current?.user.id === session.user.id && current.refreshToken === session.refreshToken;
}

export async function refreshAuthSession(): Promise<LoginResponse | null> {
  const original = loadAuthSession();
  if (!original) { clearAuthSession(); return null; }
  const epoch = sessionEpoch;
  if (inFlightRefresh?.epoch === epoch && inFlightRefresh.token === original.refreshToken) return inFlightRefresh.promise;

  const run = async (): Promise<LoginResponse | null> => {
    // Another tab may have rotated tokens while this tab waited for the lock.
    const current = loadAuthSession();
    if (!current || epoch !== sessionEpoch || current.user.id !== original.user.id) return null;
    if (current.refreshToken !== original.refreshToken && !isTokenExpiringSoon(current.accessTokenExpiresAt)) return current;
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken } satisfies RefreshRequest),
      });
    } catch {
      if (!isCurrent(current, epoch)) return null;
      throw new AuthApiError({ statusCode: 0, message: 'Unable to refresh your session while offline. Please try again.' });
    }
    if (!isCurrent(current, epoch)) return null;
    if (!response.ok) {
      if ([400, 401, 403].includes(response.status)) { clearAuthSession(); return null; }
      throw new AuthApiError({ statusCode: response.status, message: 'Session refresh is temporarily unavailable. Please try again.' });
    }
    let tokens: unknown;
    try { tokens = await readJson(response); }
    catch (error) { if (isCurrent(current, epoch)) clearAuthSession(); throw error; }
    if (!isCurrent(current, epoch)) return null;
    if (!isTokens(tokens) || Date.parse(tokens.accessTokenExpiresAt) <= Date.now() || Date.parse(tokens.refreshTokenExpiresAt) <= Date.now()) {
      clearAuthSession();
      throw new AuthApiError({ statusCode: 502, message: 'The authentication service returned invalid session tokens. Please sign in again.' });
    }
    const updated: LoginResponse = {
      ...current,
      accessToken: tokens.accessToken, accessTokenExpiresAt: tokens.accessTokenExpiresAt,
      refreshToken: tokens.refreshToken, refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
    };
    saveAuthSession(updated);
    notifySessionChange(updated);
    return updated;
  };
  const promise = typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('docket_customer_auth_refresh', run)
    : run(); // Unsupported browsers still share refresh requests within this tab.
  const flight = { epoch, token: original.refreshToken, promise };
  inFlightRefresh = flight;
  try { return await promise; }
  finally { if (inFlightRefresh === flight) inFlightRefresh = null; }
}

export async function restoreAuthSession(): Promise<LoginResponse | null> {
  const session = loadAuthSession();
  if (!session) return null;
  return isTokenExpiringSoon(session.accessTokenExpiresAt) ? refreshAuthSession() : session;
}

export async function revokeAuthSession(): Promise<void> {
  const current = loadAuthSession();
  // Invalidate immediately, before any network wait or outstanding refresh response.
  clearAuthSession();
  if (current) await revokeTokenBestEffort(current.accessToken, current.refreshToken);
}

export async function fetchWithAuth(path: string, init: RequestInit = {}): Promise<Response> {
  let session = loadAuthSession();
  if (!session) { clearAuthSession(); throw expiredSession(); }
  const epoch = sessionEpoch;
  const userId = session.user.id;
  if (isTokenExpiringSoon(session.accessTokenExpiresAt)) {
    const refreshed = await refreshAuthSession();
    if (!refreshed) throw expiredSession();
    session = refreshed;
  }
  const execute = async (token: string) => {
    if (init.signal?.aborted) throw new DOMException('Request cancelled', 'AbortError');
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (!headers.has('Accept')) headers.set('Accept', 'application/json');
    try { return await fetch(`${API_BASE_URL}${path}`, { ...init, headers }); }
    catch (error) {
      if (init.signal?.aborted) throw error;
      throw new AuthApiError({ statusCode: 0, message: 'Unable to reach the API. Please try again.' });
    }
  };
  const assertIdentity = () => {
    if (epoch !== sessionEpoch || loadAuthSession()?.user.id !== userId) throw expiredSession();
  };
  assertIdentity();
  let response = await execute(session.accessToken);
  assertIdentity();
  if (response.status === 401) {
    const latest = loadAuthSession();
    const refreshed = latest && latest.accessToken !== session.accessToken && !isTokenExpiringSoon(latest.accessTokenExpiresAt)
      ? latest : await refreshAuthSession();
    if (!refreshed) throw expiredSession();
    session = refreshed;
    assertIdentity();
    response = await execute(session.accessToken);
    assertIdentity();
    if (response.status === 401) {
      if (isCurrent(session, epoch)) clearAuthSession();
      throw expiredSession();
    }
  }
  return response;
}

export async function fetchPublic(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  try { return await fetch(`${API_BASE_URL}${path}`, { ...init, headers }); }
  catch (error) {
    if (init.signal?.aborted) throw error;
    throw new AuthApiError({ statusCode: 0, message: 'Unable to reach the tracking service. Please try again.' });
  }
}

export function updateStoredUser(user: UserResponse): void {
  const current = loadAuthSession();
  if (!current || current.user.id !== user.id) return;
  const updated = { ...current, user };
  saveAuthSession(updated);
  notifySessionChange(updated);
}
