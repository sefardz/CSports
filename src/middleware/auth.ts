import { and, eq, gt } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import { db } from '../db/index.ts';
import { userSessions, users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { hashToken, parseDeviceInfo, verifySignedSessionFormat } from '../lib/security.ts';

const OWNER_ADMIN_EMAIL = 'm7mood.lbd@gmail.com';

export type DbUser = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  authUser?: DbUser;
  authSessionId?: number;
}

async function resolveBearerUser(req: Request): Promise<{ user: DbUser; sessionId?: number } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;

  // 1. Custom signed CSPORTS session token (email/password & phone auth)
  if (token.startsWith('cs_') && verifySignedSessionFormat(token)) {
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
    // Update session activity timestamp non-blockingly
    db.update(userSessions)
      .set({ lastActiveAt: new Date() })
      .where(eq(userSessions.id, session.id))
      .catch(() => {});

    return { user, sessionId: session.id };
  }

  // 2. Firebase ID token (Google Sign-In)
  const decoded = await adminAuth.verifyIdToken(token);
  const email = (decoded.email || '').toLowerCase();
  const isOwner = email === OWNER_ADMIN_EMAIL;
  const fullName = decoded.name || email.split('@')[0] || 'CSPORTS Member';

  const existing = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
  let dbUser: DbUser;

  if (existing.length > 0) {
    const current = existing[0];
    const [updated] = await db
      .update(users)
      .set({
        email: email || current.email,
        fullName: current.fullName || fullName,
        avatarUrl: current.avatarUrl || decoded.picture || null,
        emailVerified: decoded.email_verified ? true : current.emailVerified,
        role: isOwner ? 'admin' : current.role,
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();
    dbUser = updated;
  } else {
    const [inserted] = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email: email || null,
        fullName,
        avatarUrl: decoded.picture || null,
        role: isOwner ? 'admin' : 'user',
        emailVerified: Boolean(decoded.email_verified),
        status: 'active',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: email || null,
          updatedAt: new Date(),
        },
      })
      .returning();
    dbUser = inserted;
  }

  // Track/update device session record for Firebase users
  const device = parseDeviceInfo(req.headers['user-agent']);
  const fbSessionHash = hashToken(`fb:${decoded.uid}:${device.deviceName}`);
  const existingSess = await db
    .select()
    .from(userSessions)
    .where(eq(userSessions.tokenHash, fbSessionHash))
    .limit(1);

  let sessionId: number | undefined;
  if (existingSess.length > 0) {
    sessionId = existingSess[0].id;
    db.update(userSessions)
      .set({ lastActiveAt: new Date(), isRevoked: false })
      .where(eq(userSessions.id, existingSess[0].id))
      .catch(() => {});
  } else {
    const [createdSess] = await db
      .insert(userSessions)
      .values({
        userId: dbUser.id,
        tokenHash: fbSessionHash,
        deviceName: device.deviceName,
        deviceType: device.deviceType,
        ipAddress: req.ip || null,
        userAgent: (req.headers['user-agent'] || '').slice(0, 240),
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      })
      .onConflictDoNothing()
      .returning();
    sessionId = createdSess?.id;
  }

  return { user: dbUser, sessionId };
}

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
  try {
    const resolved = await resolveBearerUser(req);
    if (resolved && resolved.user.status !== 'suspended') {
      req.authUser = resolved.user;
      req.authSessionId = resolved.sessionId;
    }
  } catch {
    // Ignore invalid optional tokens
  }
  next();
};

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const resolved = await resolveBearerUser(req);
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
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Invalid or expired authentication token' });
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
