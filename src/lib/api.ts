import { auth } from './firebase.ts';

// Custom email/phone session token stored strictly in JS memory (never localStorage/sessionStorage)
let memorySessionToken: string | null = null;

export function setMemorySessionToken(token: string | null) {
  memorySessionToken = token;
}

export function getMemorySessionToken(): string | null {
  return memorySessionToken;
}

export async function getActiveBearerToken(): Promise<string | null> {
  if (memorySessionToken) {
    return memorySessionToken;
  }
  try {
    await auth.authStateReady();
    const fbUser = auth.currentUser;
    if (fbUser) {
      return await fbUser.getIdToken();
    }
  } catch {
    // Ignore Firebase auth readiness error so public endpoints still function
  }
  return null;
}

export async function apiFetch<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const token = await getActiveBearerToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    if (contentType.includes('application/json')) {
      try {
        const errJson = (await res.json()) as { error?: string; code?: string };
        if (errJson?.error) message = errJson.error;
        if (errJson?.code) code = errJson.code;
      } catch {
        // ignore malformed error JSON
      }
    }
    const err = new Error(message) as Error & { status?: number; code?: string };
    err.status = res.status;
    err.code = code;
    throw err;
  }

  if (!contentType.includes('application/json')) {
    throw new Error(`Expected JSON response from ${url}, received ${contentType || 'unknown content-type'}`);
  }

  try {
    const data = (await res.json()) as T;
    if (data === null || typeof data !== 'object') {
      throw new Error(`Unexpected JSON payload shape from ${url}`);
    }
    return data;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Unexpected JSON')) {
      throw err;
    }
    throw new Error(`Failed to parse JSON response from ${url}`);
  }
}
