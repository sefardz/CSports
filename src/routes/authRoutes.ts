import crypto from 'crypto';
import { and, count, eq } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { ensureSeeded } from '../db/seed.ts';
import { notifications, userSessions, users } from '../db/schema.ts';
import {
  generateSessionToken,
  generateSixDigitCode,
  hashPassword,
  hashToken,
  parseDeviceInfo,
  sanitizePlainText,
  timingSafeEqualStr,
  verifyPassword,
} from '../lib/security.ts';
import { type AuthRequest, optionalAuth, requireAuth } from '../middleware/auth.ts';

export const authRouter = Router();

const MAX_CODE_ATTEMPTS = 5;

function isPreviewCodeAllowed(): boolean {
  return process.env['NODE_ENV'] !== 'production';
}

// In-memory phone OTP store (short-lived 10 minutes) and verification/reset attempt counters
const phoneOtpStore = new Map<string, { code: string; expiresAt: number; attempts: number }>();
const emailVerifyAttempts = new Map<number, number>();
const resetAttempts = new Map<string, number>();

export function toSafeUser(user: typeof users.$inferSelect) {
  return {
    id: user.id,
    uid: user.uid,
    email: user.email,
    phone: user.phone,
    fullName: user.fullName,
    avatarUrl: user.avatarUrl,
    role: user.role,
    status: user.status,
    emailVerified: user.emailVerified,
    preferredLang: user.preferredLang,
    preferredTheme: user.preferredTheme,
    country: user.country,
    canComment: user.canComment,
    isPrivate: user.isPrivate,
    createdAt: user.createdAt,
  };
}

async function createUserSession(userId: number, userAgent?: string, ip?: string) {
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const device = parseDeviceInfo(userAgent);
  const [session] = await db
    .insert(userSessions)
    .values({
      userId,
      tokenHash,
      deviceName: device.deviceName,
      deviceType: device.deviceType,
      ipAddress: ip || null,
      userAgent: (userAgent || '').slice(0, 240),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    })
    .returning();
  return { token, session };
}

authRouter.get('/me', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const [{ value: adminCount }] = await db
      .select({ value: count() })
      .from(users)
      .where(eq(users.role, 'admin'));

    res.json({
      user: req.authUser ? toSafeUser(req.authUser) : null,
      hasAdmin: adminCount > 0,
    });
  } catch (error) {
    console.error('Auth me error:', error);
    res.status(500).json({ error: 'Failed to check authentication state' });
  }
});

const registerSchema = z.object({
  fullName: z.string().min(2).max(80),
  email: z.string().email().max(160),
  password: z.string().min(8).max(128),
  country: z.string().min(2).max(4).optional().default('SA'),
  preferredLang: z.enum(['ar', 'en']).optional().default('ar'),
});

authRouter.post('/register', async (req, res) => {
  try {
    await ensureSeeded();
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid registration data', details: parsed.error.flatten() });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const verificationCode = generateSixDigitCode();
    const uid = `local_${crypto.randomUUID()}`;

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        passwordHash,
        fullName: sanitizePlainText(parsed.data.fullName),
        role: 'user',
        status: 'active',
        emailVerified: false,
        verificationCode,
        country: parsed.data.country.toUpperCase(),
        preferredLang: parsed.data.preferredLang,
      })
      .returning();

    await db.insert(notifications).values({
      userId: created.id,
      type: 'security',
      titleEn: 'Verify Your Email Address',
      titleAr: 'تأكيد عنوان بريدك الإلكتروني',
      messageEn: 'Enter your 6-digit verification code in your Account Dashboard to unlock live streaming.',
      messageAr: 'أدخل رمز التحقق المكون من 6 أرقام في لوحة حسابك لتفعيل مشاهدة البث المباشر.',
    });

    const { token } = await createUserSession(created.id, req.headers['user-agent'], req.ip);

    res.status(201).json({
      token,
      user: toSafeUser(created),
      ...(isPreviewCodeAllowed() ? { verificationPreviewCode: verificationCode } : {}),
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post('/login', async (req, res) => {
  try {
    await ensureSeeded();
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const user = rows[0];
    const passwordHash = user?.passwordHash;
    if (!user || !passwordHash) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (user.status === 'suspended') {
      res.status(403).json({ error: 'Account suspended. Contact support.' });
      return;
    }

    const valid = await verifyPassword(parsed.data.password, passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const { token } = await createUserSession(user.id, req.headers['user-agent'], req.ip);
    res.json({ token, user: toSafeUser(user) });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Sign in failed' });
  }
});

const phoneReqSchema = z.object({
  phone: z.string().regex(/^\+?[0-9]{8,15}$/, 'Valid phone number required'),
});

authRouter.post('/phone/request', async (req, res) => {
  try {
    await ensureSeeded();
    const parsed = phoneReqSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid international phone number (e.g. +966500000000)' });
      return;
    }

    const phone = parsed.data.phone.trim();
    const code = generateSixDigitCode();
    phoneOtpStore.set(phone, { code, expiresAt: Date.now() + 10 * 60 * 1000, attempts: 0 });

    res.json({
      sent: true,
      ...(isPreviewCodeAllowed() ? { previewOtp: code } : {}),
    });
  } catch (error) {
    console.error('Phone OTP request error:', error);
    res.status(500).json({ error: 'Failed to generate verification code' });
  }
});

const phoneVerifySchema = z.object({
  phone: z.string().regex(/^\+?[0-9]{8,15}$/),
  code: z.string().length(6),
  fullName: z.string().min(2).max(80).optional(),
  email: z.string().email().optional(),
  preferredLang: z.enum(['ar', 'en']).optional().default('ar'),
});

authRouter.post('/phone/verify', async (req, res) => {
  try {
    await ensureSeeded();
    const parsed = phoneVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid phone verification input' });
      return;
    }

    const phone = parsed.data.phone.trim();
    const record = phoneOtpStore.get(phone);
    if (!record || Date.now() > record.expiresAt) {
      phoneOtpStore.delete(phone);
      res.status(401).json({ error: 'Invalid or expired phone verification code' });
      return;
    }
    if (!timingSafeEqualStr(record.code, parsed.data.code)) {
      record.attempts += 1;
      if (record.attempts >= MAX_CODE_ATTEMPTS) {
        phoneOtpStore.delete(phone);
        res.status(429).json({ error: 'Too many invalid attempts. Please request a new OTP code.' });
        return;
      }
      res.status(401).json({ error: 'Invalid or expired phone verification code' });
      return;
    }
    phoneOtpStore.delete(phone);

    const existing = await db.select().from(users).where(eq(users.phone, phone)).limit(1);
    let user: typeof users.$inferSelect;

    if (existing.length > 0) {
      user = existing[0];
      if (user.status === 'suspended') {
        res.status(403).json({ error: 'Account suspended' });
        return;
      }
    } else {
      const verificationCode = parsed.data.email ? generateSixDigitCode() : null;
      const [created] = await db
        .insert(users)
        .values({
          uid: `phone_${crypto.randomUUID()}`,
          phone,
          email: parsed.data.email ? parsed.data.email.trim().toLowerCase() : null,
          fullName: sanitizePlainText(parsed.data.fullName || `Member ${phone.slice(-4)}`),
          role: 'user',
          status: 'active',
          emailVerified: !parsed.data.email, // Phone verified directly if no unverified email attached
          verificationCode,
          preferredLang: parsed.data.preferredLang,
        })
        .returning();
      user = created;
    }

    const { token } = await createUserSession(user.id, req.headers['user-agent'], req.ip);
    res.json({ token, user: toSafeUser(user) });
  } catch (error) {
    console.error('Phone verify error:', error);
    res.status(500).json({ error: 'Phone sign in failed' });
  }
});

authRouter.post('/logout', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.authSessionId) {
      await db
        .update(userSessions)
        .set({ isRevoked: true })
        .where(and(eq(userSessions.id, req.authSessionId), eq(userSessions.userId, req.authUser!.id)));
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Logout failed' });
  }
});

authRouter.post('/verify-email', requireAuth, async (req: AuthRequest, res) => {
  try {
    const code = String(req.body?.code || '').trim();
    const user = req.authUser!;
    if (user.emailVerified) {
      res.json({ user: toSafeUser(user) });
      return;
    }
    if (!code || !user.verificationCode || !timingSafeEqualStr(code, user.verificationCode)) {
      const nextAttempts = (emailVerifyAttempts.get(user.id) || 0) + 1;
      emailVerifyAttempts.set(user.id, nextAttempts);
      if (nextAttempts >= MAX_CODE_ATTEMPTS) {
        await db.update(users).set({ verificationCode: null }).where(eq(users.id, user.id));
        emailVerifyAttempts.delete(user.id);
        res.status(429).json({ error: 'Too many invalid attempts. Please request a new verification code.' });
        return;
      }
      res.status(400).json({ error: 'Invalid email verification code' });
      return;
    }
    emailVerifyAttempts.delete(user.id);

    const [updated] = await db
      .update(users)
      .set({ emailVerified: true, verificationCode: null, updatedAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();

    await db.insert(notifications).values({
      userId: user.id,
      type: 'security',
      titleEn: 'Email Verified',
      titleAr: 'تم توثيق البريد الإلكتروني',
      messageEn: 'Your email has been verified. Full live streaming access is now unlocked.',
      messageAr: 'تم توثيق بريدك الإلكتروني بنجاح. يمكنك الآن مشاهدة جميع القنوات المباشرة.',
    });

    res.json({ user: toSafeUser(updated) });
  } catch (error) {
    console.error('Verify email error:', error);
    res.status(500).json({ error: 'Email verification failed' });
  }
});

authRouter.post('/resend-verification', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    if (user.emailVerified) {
      res.json({ alreadyVerified: true });
      return;
    }
    const code = generateSixDigitCode();
    emailVerifyAttempts.delete(user.id);
    await db
      .update(users)
      .set({ verificationCode: code, updatedAt: new Date() })
      .where(eq(users.id, user.id));

    res.json({
      sent: true,
      ...(isPreviewCodeAllowed() ? { previewCode: code } : {}),
    });
  } catch (error) {
    console.error('Resend verification error:', error);
    res.status(500).json({ error: 'Could not resend verification code' });
  }
});

authRouter.post('/forgot-password', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Email address is required' });
      return;
    }

    const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (rows.length === 0) {
      // Avoid account enumeration
      res.json({ sent: true });
      return;
    }

    const code = generateSixDigitCode();
    resetAttempts.delete(email);
    await db
      .update(users)
      .set({
        resetCode: code,
        resetExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
      })
      .where(eq(users.id, rows[0].id));

    res.json({
      sent: true,
      ...(isPreviewCodeAllowed() ? { previewCode: code } : {}),
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Failed to process password recovery' });
  }
});

const resetSchema = z.object({
  email: z.string().email(),
  code: z.string().length(6),
  newPassword: z.string().min(8).max(128),
});

authRouter.post('/reset-password', async (req, res) => {
  try {
    const parsed = resetSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email, 6-digit code, and 8+ character password are required' });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (
      rows.length === 0 ||
      !rows[0].resetCode ||
      !rows[0].resetExpiresAt ||
      new Date() > rows[0].resetExpiresAt
    ) {
      res.status(400).json({ error: 'Invalid or expired password reset code' });
      return;
    }

    if (!timingSafeEqualStr(rows[0].resetCode, parsed.data.code)) {
      const nextAttempts = (resetAttempts.get(email) || 0) + 1;
      resetAttempts.set(email, nextAttempts);
      if (nextAttempts >= MAX_CODE_ATTEMPTS) {
        await db.update(users).set({ resetCode: null, resetExpiresAt: null }).where(eq(users.id, rows[0].id));
        resetAttempts.delete(email);
        res.status(429).json({ error: 'Too many invalid attempts. Please request a new reset code.' });
        return;
      }
      res.status(400).json({ error: 'Invalid or expired password reset code' });
      return;
    }
    resetAttempts.delete(email);

    const passwordHash = await hashPassword(parsed.data.newPassword);
    await db
      .update(users)
      .set({
        passwordHash,
        resetCode: null,
        resetExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, rows[0].id));

    // Revoke existing sessions on password reset
    await db.update(userSessions).set({ isRevoked: true }).where(eq(userSessions.userId, rows[0].id));

    res.json({ ok: true });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Password reset failed' });
  }
});

authRouter.post('/admin-bootstrap', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    if (user.role === 'admin') {
      res.json({ user: toSafeUser(user) });
      return;
    }

    const envPasscode = (process.env['ADMIN_PASSCODE'] || '').trim();
    const supplied = String(req.body?.passcode || '').trim();

    if (envPasscode) {
      const a = Buffer.from(supplied);
      const b = Buffer.from(envPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ error: 'Invalid administrator passcode' });
        return;
      }
    } else {
      const [{ value: adminCount }] = await db
        .select({ value: count() })
        .from(users)
        .where(eq(users.role, 'admin'));

      if (adminCount > 0) {
        res.status(403).json({ error: 'Administrator already claimed. Ask an existing administrator for access.' });
        return;
      }
    }

    const [updated] = await db
      .update(users)
      .set({ role: 'admin', emailVerified: true, updatedAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();

    res.json({ user: toSafeUser(updated) });
  } catch (error) {
    console.error('Admin bootstrap error:', error);
    res.status(500).json({ error: 'Administrator setup failed' });
  }
});
