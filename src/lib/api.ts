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
  await auth.authStateReady();
  const fbUser = auth.currentUser;
  if (fbUser) {
    return fbUser.getIdToken();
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
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });
  const contentType = res.headers.get('content-type') || '';

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    if (contentType.includes('application/json')) {
      const errJson = (await res.json()) as { error?: string; code?: string };
      if (errJson.error) message = errJson.error;
      if (errJson.code) code = errJson.code;
    }
    const err = new Error(message) as Error & { status?: number; code?: string };
    err.status = res.status;
    err.code = code;
    throw err;
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}
