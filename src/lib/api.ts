// Session token stored strictly in JS memory as Bearer fallback alongside HttpOnly session cookie
let memorySessionToken: string | null = null;
let memoryCsrfToken: string | null = null;

export function setMemorySessionToken(token: string | null) {
  memorySessionToken = token;
}

export function getMemorySessionToken(): string | null {
  return memorySessionToken;
}

export function setMemoryCsrfToken(token: string | null) {
  memoryCsrfToken = token;
}

export function getCsrfToken(): string | null {
  if (memoryCsrfToken) return memoryCsrfToken;
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)csports_csrf=([^;]+)/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export async function getActiveBearerToken(): Promise<string | null> {
  return memorySessionToken;
}

export async function apiFetch<T = unknown>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  const method = (init.method || 'GET').toUpperCase();

  if (memorySessionToken) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('X-Requested-With', 'XMLHttpRequest');
    const csrf = getCsrfToken();
    if (csrf && !headers.has('X-CSRF-Token')) {
      headers.set('X-CSRF-Token', csrf);
    }
  }

  const res = await fetch(url, {
    ...init,
    credentials: init.credentials || 'include',
    headers,
  });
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
