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

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const AUTH_STORAGE_KEY = 'docket_customer_auth';

let inFlightRefresh: Promise<LoginResponse | null> | null = null;
let sessionChangeListener: ((session: LoginResponse | null) => void) | null = null;

export function setSessionChangeListener(
  listener: ((session: LoginResponse | null) => void) | null
): void {
  sessionChangeListener = listener;
}

function notifySessionChange(session: LoginResponse | null): void {
  sessionChangeListener?.(session);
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

async function postAuth<TBody>(path: string, body: TBody): Promise<LoginResponse> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthApiError({
      statusCode: 0,
      message: 'Unable to reach IdentityService. Ensure the backend is running on http://localhost:5000.',
    });
  }

  if (!response.ok) {
    throw new AuthApiError(await parseErrorResponse(response));
  }

  const data = (await response.json()) as LoginResponse;
  if (data.user.role !== 'Customer') {
    await revokeTokenBestEffort(data.accessToken, data.refreshToken);
    throw new AuthApiError({
      statusCode: 403,
      message: 'This portal is for Customer accounts only.',
    });
  }

  saveAuthSession(data);
  notifySessionChange(data);
  return data;
}

async function revokeTokenBestEffort(accessToken: string, refreshToken: string): Promise<void> {
  try {
    const body: RevokeRefreshTokenRequest = { refreshToken };
    await fetch(`${API_BASE_URL}/api/auth/revoke`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
    });
  } catch {
    // Ignore network errors during best-effort revocation
  }
}

export async function registerCustomer(payload: Omit<RegisterRequest, 'role'>): Promise<LoginResponse> {
  const requestBody: RegisterRequest = {
    ...payload,
    role: 'Customer',
  };
  return postAuth('/api/auth/register', requestBody);
}

export async function loginCustomer(payload: LoginRequest): Promise<LoginResponse> {
  return postAuth('/api/auth/login', payload);
}

export async function refreshAuthSession(): Promise<LoginResponse | null> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    const current = loadAuthSession();
    if (!current?.refreshToken) {
      clearAuthSession();
      notifySessionChange(null);
      return null;
    }

    const requestBody: RefreshRequest = { refreshToken: current.refreshToken };
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(requestBody),
      });
    } catch {
      return null;
    }

    if (!response.ok) {
      clearAuthSession();
      notifySessionChange(null);
      return null;
    }

    const tokens = (await response.json()) as RefreshResponse;
    const updated: LoginResponse = {
      ...current,
      accessToken: tokens.accessToken,
      accessTokenExpiresAt: tokens.accessTokenExpiresAt,
      refreshToken: tokens.refreshToken,
      refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
    };
    saveAuthSession(updated);
    notifySessionChange(updated);
    return updated;
  })();

  try {
    return await inFlightRefresh;
  } finally {
    inFlightRefresh = null;
  }
}

export async function revokeAuthSession(): Promise<void> {
  const current = loadAuthSession();
  if (current?.accessToken && current?.refreshToken) {
    await revokeTokenBestEffort(current.accessToken, current.refreshToken);
  }
  clearAuthSession();
  notifySessionChange(null);
}

function isTokenExpiringSoon(expiresAtIso: string): boolean {
  const expiresMs = Date.parse(expiresAtIso);
  if (Number.isNaN(expiresMs)) return true;
  return expiresMs - Date.now() < 30_000;
}

export async function fetchWithAuth(path: string, init: RequestInit = {}): Promise<Response> {
  let session = loadAuthSession();
  if (!session) {
    throw new AuthApiError({ statusCode: 401, message: 'Session expired. Please sign in.' });
  }

  if (isTokenExpiringSoon(session.accessTokenExpiresAt)) {
    const refreshed = await refreshAuthSession();
    if (!refreshed) {
      throw new AuthApiError({ statusCode: 401, message: 'Session expired. Please sign in.' });
    }
    session = refreshed;
  }

  const execute = (token: string) => {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    headers.set('Accept', 'application/json');
    return fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  };

  let response: Response;
  try {
    response = await execute(session.accessToken);
  } catch {
    throw new AuthApiError({
      statusCode: 0,
      message: 'Unable to reach the API. Ensure the required backend service is running.',
    });
  }

  if (response.status === 401) {
    const refreshed = await refreshAuthSession();
    if (!refreshed) {
      throw new AuthApiError({ statusCode: 401, message: 'Session expired. Please sign in.' });
    }
    response = await execute(refreshed.accessToken);
  }

  return response;
}

export async function fetchPublic(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');

  try {
    return await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  } catch {
    throw new AuthApiError({
      statusCode: 0,
      message: 'Unable to reach the tracking service. Please try again.',
    });
  }
}

export function updateStoredUser(user: UserResponse): void {
  const current = loadAuthSession();
  if (!current) return;
  const updated: LoginResponse = { ...current, user };
  saveAuthSession(updated);
  notifySessionChange(updated);
}

export function saveAuthSession(session: LoginResponse): void {
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
}

export function loadAuthSession(): LoginResponse | null {
  const raw = localStorage.getItem(AUTH_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as LoginResponse;
    if (parsed?.user?.role !== 'Customer') {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }
}

export function clearAuthSession(): void {
  localStorage.removeItem(AUTH_STORAGE_KEY);
}
