import { AuthUser } from './types';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export const AI_BASE_URL =
  process.env.NEXT_PUBLIC_AI_URL || 'http://localhost:8000/api/v1';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const ACCESS_KEY = 'cs_access_token';
const REFRESH_KEY = 'cs_refresh_token';

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function getAccessToken(): string | null {
  if (inMemoryAccessToken) return inMemoryAccessToken;
  if (typeof window !== 'undefined') {
    inMemoryAccessToken = window.sessionStorage.getItem(ACCESS_KEY);
    return inMemoryAccessToken;
  }
  return null;
}

export function setSessionTokens(accessToken: string, refreshToken?: string): void {
  inMemoryAccessToken = accessToken;
  if (typeof window !== 'undefined') {
    window.sessionStorage.setItem(ACCESS_KEY, accessToken);
    if (refreshToken) {
      window.sessionStorage.setItem(REFRESH_KEY, refreshToken);
    }
  }
}

export function clearSessionTokens(): void {
  inMemoryAccessToken = null;
  if (typeof window !== 'undefined') {
    window.sessionStorage.removeItem(ACCESS_KEY);
    window.sessionStorage.removeItem(REFRESH_KEY);
  }
}

export function getStoredRefreshToken(): string | null {
  if (typeof window !== 'undefined') {
    return window.sessionStorage.getItem(REFRESH_KEY);
  }
  return null;
}

async function performRefresh(): Promise<string | null> {
  try {
    const refreshToken = getStoredRefreshToken();
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    });
    if (!res.ok) {
      clearSessionTokens();
      return null;
    }
    const json = (await res.json()) as {
      data: { accessToken: string; refreshToken: string; user: AuthUser };
    };
    setSessionTokens(json.data.accessToken, json.data.refreshToken);
    return json.data.accessToken;
  } catch {
    clearSessionTokens();
    return null;
  }
}

export async function refreshAccessTokenOnce(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = performRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {}
): Promise<T> {
  const { skipAuthRefresh, headers, ...rest } = options;
  const token = getAccessToken();

  const mergedHeaders = new Headers(headers || {});
  if (!mergedHeaders.has('Content-Type') && !(rest.body instanceof FormData)) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }

  let response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: mergedHeaders,
    credentials: 'include',
  });

  if (response.status === 401 && !skipAuthRefresh && !path.startsWith('/auth/login')) {
    const newToken = await refreshAccessTokenOnce();
    if (newToken) {
      mergedHeaders.set('Authorization', `Bearer ${newToken}`);
      response = await fetch(`${API_BASE_URL}${path}`, {
        ...rest,
        headers: mergedHeaders,
        credentials: 'include',
      });
    }
  }

  const text = await response.text();
  const payload = text ? JSON.parse(text) : {};

  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error?.code || 'REQUEST_FAILED',
      payload?.error?.message || `HTTP ${response.status}`,
      payload?.error?.details
    );
  }

  return payload.data as T;
}
