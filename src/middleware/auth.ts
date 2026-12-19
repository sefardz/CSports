import { and, eq, gt } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import { db } from '../db/index.ts';
import { userSessions, users } from '../db/schema.ts';
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_RENEW_THRESHOLD_MS,
  SESSION_TTL_MS,
  parseCookies,
  setSessionCookie,
} from '../lib/cookies.ts';
import { getRuntimeSettings } from '../lib/install-state.ts';
import { hashToken, timingSafeEqualStr, verifySignedSessionFormat } from '../lib/security.ts';

export type DbUser = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  authUser?: DbUser;
  authSessionId?: number;
  authMethod?: 'bearer' | 'cookie';
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function verifySameOriginOrCsrf(req: Request, cookies: Record<string, string>, allowedOrigins: Set<string>): boolean {
  // Custom header check (cannot be sent cross-origin without CORS preflight approval)
  const requestedWith = String(req.headers['x-requested-with'] || '').trim().toLowerCase();
  const csrfHeader = String(req.headers['x-csrf-token'] || '').trim();
  const csrfCookie = cookies[CSRF_COOKIE_NAME] || '';

  if (csrfHeader && csrfCookie && timingSafeEqualStr(csrfHeader, csrfCookie)) {
    return true;
  }

  // Verify Origin / Referer matches host or configured allowed origins
  const originHeader = String(req.headers.origin || '').trim();
  const refererHeader = String(req.headers.referer || '').trim();
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();

  const matchesAllowed = (candidate: string): boolean => {
    try {
      const parsed = new URL(candidate);
      const originClean = parsed.origin.replace(/\/+$/, '');
      if (allowedOrigins.has(originClean)) return true;
      if (expectedHost && parsed.host.toLowerCase() === expectedHost) return true;
      return false;
    } catch {
      return false;
    }
  };

  if (originHeader && matchesAllowed(originHeader)) {
    return true;
  }
  if (!originHeader && refererHeader && matchesAllowed(refererHeader)) {
    return true;
  }
  if (requestedWith === 'xmlhttprequest' && !originHeader) {
    return true;
  }
  return false;
}

function extractSessionToken(req: Request): { token: string; method: 'bearer' | 'cookie'; cookies: Record<string, string> } | null {
  const cookies = parseCookies(req.headers.cookie);

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer) return { token: bearer, method: 'bearer', cookies };
  }

  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return { token: cookieToken, method: 'cookie', cookies };
  }

  return null;
}

async function resolveSessionUser(
  req: Request,
  res: Response,
): Promise<{ user: DbUser; sessionId: number; method: 'bearer' | 'cookie' } | null> {
  const extracted = extractSessionToken(req);
  if (!extracted) return null;

  const { token, method, cookies } = extracted;
  if (!token.startsWith('cs_') || !verifySignedSessionFormat(token)) {
    return null;
  }

  const tokenHash = hashToken(token);
  const now = new Date();
  const rows = await db
    .select({
      session: userSessions,
      user: users,
    })
    .from(userSessions)
    .innerJoin(users, eq(userSessions.userId, users.id))
    .where(
      and(
        eq(userSessions.tokenHash, tokenHash),
        eq(userSessions.isRevoked, false),
        gt(userSessions.expiresAt, now),
      ),
    )
    .limit(1);

  if (rows.length === 0) return null;

  const { session, user } = rows[0];

  // For cookie-authenticated mutations, enforce CSRF / Origin validation
  if (method === 'cookie' && MUTATING_METHODS.has(req.method.toUpperCase())) {
    const runtime = await getRuntimeSettings();
    const allowedOrigins = new Set<string>([
      'https://csports.cloudzyro.app',
      ...(process.env['APP_URL'] ? [process.env['APP_URL'].replace(/\/+$/, '')] : []),
      ...(runtime.appUrl ? [runtime.appUrl.replace(/\/+$/, '')] : []),
      ...(process.env['CORS_ALLOWED_ORIGINS'] || '')
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean),
      ...runtime.corsAllowedOrigins,
      ...(process.env['NODE_ENV'] !== 'production' ? ['http://localhost:3000', 'http://127.0.0.1:3000'] : []),
    ]);

    if (!verifySameOriginOrCsrf(req, cookies, allowedOrigins)) {
      throw Object.assign(new Error('CSRF validation failed'), { status: 403, code: 'CSRF_INVALID' });
    }
  }

  // Sliding session renewal when less than 15 days remain
  const msRemaining = session.expiresAt.getTime() - now.getTime();
  if (msRemaining < SESSION_RENEW_THRESHOLD_MS) {
    const renewedExpiry = new Date(Date.now() + SESSION_TTL_MS);
    db.update(userSessions)
      .set({ lastActiveAt: now, expiresAt: renewedExpiry })
      .where(eq(userSessions.id, session.id))
      .catch(() => {});
    if (method === 'cookie') {
      const runtime = await getRuntimeSettings();
      setSessionCookie(res, req, token, runtime.cookieSecure);
    }
  } else {
    db.update(userSessions)
      .set({ lastActiveAt: now })
      .where(eq(userSessions.id, session.id))
      .catch(() => {});
  }

  return { user, sessionId: session.id, method };
}

export const optionalAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const resolved = await resolveSessionUser(req, res);
    if (resolved && resolved.user.status !== 'suspended') {
      req.authUser = resolved.user;
      req.authSessionId = resolved.sessionId;
      req.authMethod = resolved.method;
    }
  } catch {
    // Ignore invalid optional tokens / cookies
  }
  next();
};

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const resolved = await resolveSessionUser(req, res);
    if (!resolved) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (resolved.user.status === 'suspended') {
      res.status(403).json({ error: 'Account suspended. Contact platform support.' });
      return;
    }
    req.authUser = resolved.user;
    req.authSessionId = resolved.sessionId;
    req.authMethod = resolved.method;
    next();
  } catch (error) {
    const typed = error as Error & { status?: number; code?: string };
    if (typed.status === 403 && typed.code === 'CSRF_INVALID') {
      res.status(403).json({ error: 'Cross-site request blocked. Please refresh and try again.', code: 'CSRF_INVALID' });
      return;
    }
    console.error('Auth verification error:', typed.message);
    res.status(401).json({ error: 'Invalid or expired authentication session' });
  }
};

export const requireAdmin = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required' });
    return;
  }
  next();
};
