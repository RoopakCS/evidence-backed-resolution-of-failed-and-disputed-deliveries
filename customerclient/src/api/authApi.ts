import type { ApiErrorDetail, LoginRequest, LoginResponse, RegisterRequest } from '../types/auth';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const AUTH_STORAGE_KEY = 'docket_customer_auth';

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

async function parseErrorResponse(response: Response): Promise<ApiErrorDetail> {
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
  saveAuthSession(data);
  return data;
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

export function saveAuthSession(session: LoginResponse): void {
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
}

export function loadAuthSession(): LoginResponse | null {
  const raw = localStorage.getItem(AUTH_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as LoginResponse;
  } catch {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }
}

export function clearAuthSession(): void {
  localStorage.removeItem(AUTH_STORAGE_KEY);
}
