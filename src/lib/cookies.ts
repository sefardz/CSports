import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'csports_session';
export const CSRF_COOKIE_NAME = 'csports_csrf';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_TTL_SECONDS = Math.floor(SESSION_TTL_MS / 1000);
export const SESSION_RENEW_THRESHOLD_MS = 15 * 24 * 60 * 60 * 1000;

export type CookieSecureMode = 'auto' | 'true' | 'false';

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export function isHttpsRequest(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || xfProto === 'https';
}

export function shouldUseSecureCookies(req: Request, modeOverride?: CookieSecureMode): boolean {
  const override = (modeOverride || '').trim().toLowerCase();
  const effective =
    override === 'true' || override === 'false'
      ? override
      : (process.env['COOKIE_SECURE'] || 'auto').trim().toLowerCase();
  if (effective === 'true' || effective === '1') return true;
  if (effective === 'false' || effective === '0') return false;
  return isHttpsRequest(req);
}

function appendSetCookie(res: Response, cookieValue: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieValue]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing.map(String), cookieValue]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieValue]);
  }
}

export function setSessionCookie(
  res: Response,
  req: Request,
  token: string,
  modeOverride?: CookieSecureMode,
): void {
  const secure = shouldUseSecureCookies(req, modeOverride);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${SESSION_TTL_SECONDS}`,
    'HttpOnly',
  ];
  if (secure) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  appendSetCookie(res, attrs.join('; '));
}

export function clearSessionCookie(
  res: Response,
  req: Request,
  modeOverride?: CookieSecureMode,
): void {
  const secure = shouldUseSecureCookies(req, modeOverride);
  const attrs = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'Max-Age=0', 'HttpOnly'];
  if (secure) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  appendSetCookie(res, attrs.join('; '));
}

export function setCsrfCookie(
  res: Response,
  req: Request,
  csrfToken: string,
  modeOverride?: CookieSecureMode,
): void {
  const secure = shouldUseSecureCookies(req, modeOverride);
  const attrs = [
    `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}`,
    'Path=/',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (secure) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  appendSetCookie(res, attrs.join('; '));
}

export function clearCsrfCookie(
  res: Response,
  req: Request,
  modeOverride?: CookieSecureMode,
): void {
  const secure = shouldUseSecureCookies(req, modeOverride);
  const attrs = [`${CSRF_COOKIE_NAME}=`, 'Path=/', 'Max-Age=0'];
  if (secure) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  appendSetCookie(res, attrs.join('; '));
}
