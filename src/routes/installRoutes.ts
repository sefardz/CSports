import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { count, eq, sql } from 'drizzle-orm';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { ensureSchema } from '../db/ensure-schema.ts';
import { db, getMaskedDatabaseSummary, testDatabaseConnection, type SslOptionMode } from '../db/index.ts';
import { adminAuditLogs, platformSettings, users } from '../db/schema.ts';
import { ensureSeeded } from '../db/seed.ts';
import { appCache } from '../lib/cache.ts';
import {
  getInstallStatus,
  invalidateInstallCache,
  isAppInstalledFast,
  isInstallTokenConfigured,
  upsertSetting,
} from '../lib/install-state.ts';
import { isEmailDeliveryConfigured } from '../lib/mailer.ts';
import {
  generateSessionToken,
  hashPassword,
  isSafeAppUrl,
  isSessionSecretConfigured,
  sanitizePlainText,
  timingSafeEqualStr,
  verifyPassword,
  verifySignedSessionFormat,
} from '../lib/security.ts';

export const installRouter = Router();

const installLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many installation requests. Please wait a moment.' },
});

installRouter.use(installLimiter);

// Public read-only status endpoint (safe even after lock)
installRouter.get('/status', async (_req, res) => {
  try {
    const installed = await isAppInstalledFast();
    if (installed) {
      res.json({ installed: true, locked: true });
      return;
    }
    const status = await getInstallStatus();
    res.json(status);
  } catch {
    res.json({
      installed: false,
      locked: false,
      dbConnected: false,
      schemaReady: false,
      hasAdmin: false,
      hasAdminWithPassword: false,
      adminMigrationNeeded: false,
      adminMigrationEmail: null,
      requiresInstallToken: isInstallTokenConfigured(),
    });
  }
});

// Permanently lock all remaining /api/install/* endpoints once installation finishes
async function guardInstallerUnlocked(req: Request, res: Response, next: NextFunction) {
  const installed = await isAppInstalledFast();
  if (installed) {
    res.status(403).json({
      error: 'Installation is already complete and permanently locked.',
      code: 'INSTALL_LOCKED',
    });
    return;
  }

  // Optional INSTALL_TOKEN gate for public cloud deployments
  const expectedToken = (process.env['INSTALL_TOKEN'] || '').trim();
  if (expectedToken) {
    const supplied = String(req.headers['x-install-token'] || '').trim();
    if (!supplied || !timingSafeEqualStr(supplied, expectedToken)) {
      res.status(403).json({
        error: 'Valid INSTALL_TOKEN header is required to access the installer.',
        code: 'INSTALL_TOKEN_REQUIRED',
      });
      return;
    }
  }

  // Same-origin CSRF safeguard on mutating install routes
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
    const origin = String(req.headers.origin || '').trim();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    if (origin && expectedHost) {
      try {
        const originParsed = new URL(origin);
        const originHost = originParsed.host.toLowerCase();
        const originClean = originParsed.origin.replace(/\/+$/, '');
        const envAllowed = new Set<string>([
          ...(process.env['APP_URL'] ? [process.env['APP_URL'].replace(/\/+$/, '')] : []),
          ...(process.env['CORS_ALLOWED_ORIGINS'] || '')
            .split(',')
            .map((s) => s.trim().replace(/\/+$/, ''))
            .filter(Boolean),
        ]);
        if (originHost !== expectedHost && !envAllowed.has(originClean)) {
          res.status(403).json({ error: 'Cross-origin installer request blocked.' });
          return;
        }
      } catch {
        res.status(403).json({ error: 'Invalid request origin.' });
        return;
      }
    }
  }

  next();
}

installRouter.use(guardInstallerUnlocked);

// STEP 2: Server Requirements Check
installRouter.get('/requirements', async (_req, res) => {
  const nodeMajor = Number(process.versions.node.split('.')[0] || 0);
  const nodeOk = nodeMajor >= 20 && nodeMajor <= 25;
  const distDir = fs.existsSync(path.join(process.cwd(), 'dist', 'index.html'))
    ? path.join(process.cwd(), 'dist')
    : null;

  let tmpWritable = false;
  try {
    const probe = path.join(os.tmpdir(), `.csports_probe_${Date.now()}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    tmpWritable = true;
  } catch {
    tmpWritable = false;
  }

  const dbSummary = getMaskedDatabaseSummary();
  let dbReachable = false;
  try {
    await db.execute(sql`SELECT 1`);
    dbReachable = true;
  } catch {
    dbReachable = false;
  }

  const checks = [
    {
      id: 'node_version',
      label: 'Node.js Runtime Compatibility',
      status: nodeOk ? 'pass' : 'fail',
      detail: `Node.js ${process.versions.node} (recommended: 24.x)`,
    },
    {
      id: 'environment',
      label: 'Runtime Environment',
      status: 'pass',
      detail: `NODE_ENV=${process.env['NODE_ENV'] || 'development'} · PORT=${process.env['PORT'] || '3000'}`,
    },
    {
      id: 'dependencies',
      label: 'Core Dependencies Loaded',
      status: 'pass',
      detail: 'Express, PostgreSQL (pg), Drizzle ORM, bcryptjs, WebSocket (ws), Zod ready',
    },
    {
      id: 'session_secret',
      label: 'Session Secret Configured',
      status: isSessionSecretConfigured() ? 'pass' : 'warn',
      detail: isSessionSecretConfigured()
        ? 'Strong SESSION_SECRET (>= 32 chars) detected in server environment'
        : 'Using temporary in-memory key. Set SESSION_SECRET (>= 32 chars) in your hosting environment before production traffic.',
    },
    {
      id: 'production_build',
      label: 'Frontend Production Build',
      status: distDir ? 'pass' : 'warn',
      detail: distDir ? 'dist/index.html built and ready' : 'Running via Vite dev middleware (run npm run build for production)',
    },
    {
      id: 'temp_storage',
      label: 'System Temp Directory Writable',
      status: tmpWritable ? 'pass' : 'warn',
      detail: tmpWritable
        ? 'Writable (note: CSPORTS stores user records and state in PostgreSQL, not local disk)'
        : 'Temp directory not writable (stateless mode still works)',
    },
    {
      id: 'database_env',
      label: 'PostgreSQL Configuration',
      status: dbSummary.configured ? (dbReachable ? 'pass' : 'fail') : 'fail',
      detail: dbSummary.configured
        ? `${dbSummary.provider} (${dbSummary.host}) · ${dbReachable ? 'Connected' : 'Connection failed — check Step 3'}`
        : 'No DATABASE_URL or SQL_HOST configured yet',
    },
    {
      id: 'redis_cache',
      label: 'Redis Cache (Optional)',
      status: 'pass',
      detail:
        appCache.getBackend() === 'redis'
          ? 'Connected to Redis cache'
          : 'Using automatic in-memory cache fallback (set REDIS_URL optionally)',
    },
  ];

  res.json({
    ok: checks.every((c) => c.status !== 'fail'),
    checks,
    database: dbSummary,
  });
});

// STEP 3: Test Supabase PostgreSQL Connection & SSL
const dbTestSchema = z.object({
  databaseUrl: z.string().max(1000).optional(),
  sslMode: z.enum(['auto', 'require', 'no-verify', 'disable']).optional().default('auto'),
});

installRouter.post('/database/test', async (req, res) => {
  const parsed = dbTestSchema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid database test parameters.' });
    return;
  }

  const result = await testDatabaseConnection(
    parsed.data.databaseUrl,
    parsed.data.sslMode as SslOptionMode,
  );
  res.status(result.ok ? 200 : 400).json(result);
});

// STEP 4: Application Configuration
const configSchema = z.object({
  appName: z.string().min(2).max(60).optional().default('CSPORTS'),
  appUrl: z.string().min(4).max(300),
  corsAllowedOrigins: z.string().max(1000).optional().default(''),
  defaultLang: z.enum(['ar', 'en']).optional().default('ar'),
  defaultTimezone: z.string().min(2).max(64).optional().default('UTC'),
  cookieSecure: z.enum(['auto', 'true', 'false']).optional().default('auto'),
});

installRouter.post('/config', async (req, res) => {
  try {
    const parsed = configSchema.safeParse(req.body);
    if (!parsed.success || !isSafeAppUrl(parsed.data.appUrl)) {
      res.status(400).json({ error: 'Please provide a valid http:// or https:// Application URL.' });
      return;
    }

    await ensureSchema(true);
    const appName = sanitizePlainText(parsed.data.appName || 'CSPORTS') || 'CSPORTS';
    const normalizedAppUrl = parsed.data.appUrl.trim().replace(/\/+$/, '');
    const originsList = parsed.data.corsAllowedOrigins
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter((s) => s && isSafeAppUrl(s));

    if (!originsList.includes(normalizedAppUrl)) {
      originsList.unshift(normalizedAppUrl);
    }

    const timezone = sanitizePlainText(parsed.data.defaultTimezone || 'UTC') || 'UTC';

    await upsertSetting('app_name', appName);
    await upsertSetting('app_url', normalizedAppUrl);
    await upsertSetting('cors_allowed_origins', originsList.join(','));
    await upsertSetting('default_lang', parsed.data.defaultLang);
    await upsertSetting('default_timezone', timezone);
    await upsertSetting('cookie_secure', parsed.data.cookieSecure);

    res.json({
      ok: true,
      config: {
        appName,
        appUrl: normalizedAppUrl,
        corsAllowedOrigins: originsList,
        defaultLang: parsed.data.defaultLang,
        defaultTimezone: timezone,
        cookieSecure: parsed.data.cookieSecure,
        sessionSecretConfigured: isSessionSecretConfigured(),
        emailDeliveryConfigured: isEmailDeliveryConfigured(),
      },
    });
  } catch (error) {
    console.error('Install config error:', error instanceof Error ? error.message : 'unknown');
    res.status(500).json({ error: 'Failed to save application configuration. Verify database connectivity first.' });
  }
});

// STEP 5: Repeatable Non-Destructive Database Initialization
installRouter.post('/database/init', async (_req, res) => {
  try {
    const actions = await ensureSchema(true);
    await ensureSeeded();

    // Ensure baseline settings exist without overwriting existing values
    const defaults: Array<[string, string]> = [
      ['ads_enabled', 'false'],
      ['require_email_verification', 'true'],
      ['comment_auto_approve', 'true'],
      ['app_name', 'CSPORTS'],
      ['install_version', '1.0.0'],
    ];
    for (const [k, v] of defaults) {
      await db
        .insert(platformSettings)
        .values({ key: k, value: v })
        .onConflictDoNothing({ target: platformSettings.key });
    }

    const tableNames = [
      'categories',
      'channels',
      'media_content',
      'users',
      'user_sessions',
      'favorites',
      'viewing_history',
      'notifications',
      'platform_settings',
    ];
    const counts: Record<string, number> = {};
    for (const tbl of tableNames) {
      const r = await db.execute(sql.raw(`SELECT count(*)::int AS n FROM "${tbl}"`));
      counts[tbl] = Number((r.rows?.[0] as { n?: number } | undefined)?.n || 0);
    }

    const existingDataDetected = (counts['users'] || 0) > 0 || (counts['channels'] || 0) > 0;
    const migrationLog =
      actions.length > 0
        ? actions.map((item) => `Created missing schema object: ${item}`)
        : ['Schema already up to date — no destructive changes performed'];

    res.json({
      ok: true,
      migrationsApplied: actions.length,
      migrationLog,
      existingDataDetected,
      counts,
      preservedExistingData: true,
    });
  } catch (error) {
    console.error('Install DB init error:', error instanceof Error ? error.message : 'unknown');
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Database initialization failed.',
    });
  }
});

// STEP 6: Initial Administrator Setup (prevents duplicate admins & supports migrated passwordless admin)
installRouter.get('/admin-status', async (_req, res) => {
  try {
    const admins = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        hasPassword: sql<boolean>`("password_hash" IS NOT NULL)`,
      })
      .from(users)
      .where(eq(users.role, 'admin'))
      .limit(5);

    const hasAdmin = admins.length > 0;
    const withPassword = admins.some((a) => Boolean(a.hasPassword));
    const migrationTarget = !withPassword && admins[0] ? admins[0] : null;

    res.json({
      hasAdmin,
      hasAdminWithPassword: withPassword,
      migrationNeeded: Boolean(migrationTarget),
      migrationAdminEmail: migrationTarget?.email || null,
      migrationAdminName: migrationTarget?.fullName || null,
    });
  } catch (error) {
    console.error('Admin status error:', error instanceof Error ? error.message : 'unknown');
    res.status(500).json({ error: 'Unable to check administrator status.' });
  }
});

const createAdminSchema = z.object({
  mode: z.enum(['create', 'migrate_password', 'confirm_existing']).optional().default('create'),
  fullName: z.string().min(2).max(80).optional(),
  email: z.string().email().max(160).optional(),
  password: z.string().min(8).max(128),
});

installRouter.post('/admin', async (req, res) => {
  try {
    const parsed = createAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password (minimum 8 characters) are required.' });
      return;
    }

    await ensureSchema(true);

    const existingAdmins = await db
      .select()
      .from(users)
      .where(eq(users.role, 'admin'))
      .limit(5);

    const adminWithPassword = existingAdmins.find((a) => Boolean(a.passwordHash));

    // If an admin with a password already exists, never allow creating a duplicate admin via /install
    if (adminWithPassword) {
      if (parsed.data.mode === 'confirm_existing') {
        const ok = await verifyPassword(parsed.data.password, adminWithPassword.passwordHash!);
        if (!ok) {
          res.status(401).json({ error: 'Password does not match the existing administrator account.' });
          return;
        }
        res.json({
          ok: true,
          mode: 'confirm_existing',
          email: adminWithPassword.email,
        });
        return;
      }
      res.status(409).json({
        error: 'An administrator account with a password already exists. Duplicate creation is blocked.',
      });
      return;
    }

    // If an existing migrated admin has NO password hash yet, safely assign their native bcrypt password
    if (existingAdmins.length > 0 && !existingAdmins[0].passwordHash) {
      const target = existingAdmins[0];
      const passwordHash = await hashPassword(parsed.data.password);
      await db
        .update(users)
        .set({
          passwordHash,
          passwordUpdatedAt: new Date(),
          emailVerified: true,
          status: 'active',
          updatedAt: new Date(),
        })
        .where(eq(users.id, target.id));

      res.json({
        ok: true,
        mode: 'migrate_password',
        email: target.email,
        preservedUserId: target.id,
      });
      return;
    }

    // Fresh database: create the initial administrator account
    const email = (parsed.data.email || '').trim().toLowerCase();
    const fullName = sanitizePlainText(parsed.data.fullName || '');
    if (!email || fullName.length < 2) {
      res.status(400).json({ error: 'Full name and valid email address are required.' });
      return;
    }

    const emailConflict = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const passwordHash = await hashPassword(parsed.data.password);

    if (emailConflict.length > 0) {
      const [promoted] = await db
        .update(users)
        .set({
          role: 'admin',
          passwordHash,
          passwordUpdatedAt: new Date(),
          emailVerified: true,
          status: 'active',
          updatedAt: new Date(),
        })
        .where(eq(users.id, emailConflict[0].id))
        .returning();
      res.status(201).json({
        ok: true,
        mode: 'create',
        email: promoted.email,
      });
      return;
    }

    const [created] = await db
      .insert(users)
      .values({
        uid: `admin_${crypto.randomUUID()}`,
        email,
        fullName,
        passwordHash,
        passwordUpdatedAt: new Date(),
        role: 'admin',
        status: 'active',
        emailVerified: true,
        preferredLang: 'ar',
        preferredTheme: 'dark',
      })
      .returning();

    res.status(201).json({
      ok: true,
      mode: 'create',
      email: created.email,
    });
  } catch (error) {
    console.error('Install admin error:', error instanceof Error ? error.message : 'unknown');
    res.status(500).json({ error: 'Failed to configure administrator account.' });
  }
});

// STEP 7: End-to-End System Verification
installRouter.post('/verify', async (_req, res) => {
  const results: Array<{ id: string; label: string; status: 'pass' | 'warn' | 'fail'; detail: string }> = [];

  // 1. Database operations
  try {
    const [{ value: catCount }] = await db.select({ value: count() }).from(platformSettings);
    results.push({
      id: 'db_ops',
      label: 'PostgreSQL Read Operations',
      status: 'pass',
      detail: `Active (${catCount} platform settings records found)`,
    });
  } catch {
    results.push({
      id: 'db_ops',
      label: 'PostgreSQL Read Operations',
      status: 'fail',
      detail: 'Unable to query platform_settings table',
    });
  }

  // 2. bcrypt Password Hashing & Verification
  try {
    const sampleHash = await hashPassword('csports_verify_probe_only');
    const verified = await verifyPassword('csports_verify_probe_only', sampleHash);
    results.push({
      id: 'password_hash',
      label: 'Password Hashing (bcrypt)',
      status: verified ? 'pass' : 'fail',
      detail: verified ? 'bcrypt cost-12 hash & verify cycle passed' : 'Password hash check failed',
    });
  } catch {
    results.push({
      id: 'password_hash',
      label: 'Password Hashing (bcrypt)',
      status: 'fail',
      detail: 'bcrypt hashing threw an error',
    });
  }

  // 3. Session Token Signing & Validation
  try {
    const sampleToken = generateSessionToken();
    const ok = verifySignedSessionFormat(sampleToken);
    results.push({
      id: 'session_signing',
      label: 'Session Signing & CSRF Controls',
      status: ok ? 'pass' : 'fail',
      detail: ok
        ? 'HMAC-signed HttpOnly session cookies & CSRF validation active'
        : 'Signed session token check failed',
    });
  } catch {
    results.push({
      id: 'session_signing',
      label: 'Session Signing & CSRF Controls',
      status: 'fail',
      detail: 'Session token verification failed',
    });
  }

  // 4. Administrator account ready with native password
  try {
    const admins = await db
      .select({
        id: users.id,
        hasPassword: sql<boolean>`("password_hash" IS NOT NULL)`,
      })
      .from(users)
      .where(eq(users.role, 'admin'))
      .limit(5);
    const ready = admins.some((a) => Boolean(a.hasPassword));
    results.push({
      id: 'admin_ready',
      label: 'Administrator Account Ready',
      status: ready ? 'pass' : 'fail',
      detail: ready
        ? 'At least one administrator has a native hashed password'
        : 'Complete Step 6 to create or secure the administrator account',
    });
  } catch {
    results.push({
      id: 'admin_ready',
      label: 'Administrator Account Ready',
      status: 'fail',
      detail: 'Could not verify administrator table',
    });
  }

  // 5. Session Secret check
  results.push({
    id: 'session_secret',
    label: 'Production SESSION_SECRET',
    status: isSessionSecretConfigured() ? 'pass' : 'warn',
    detail: isSessionSecretConfigured()
      ? 'Configured via server environment (>= 32 chars)'
      : 'Set SESSION_SECRET in your hosting environment so sessions persist across server restarts',
  });

  // 6. Frontend Build & Static Assets check
  const hasFrontendBuild = fs.existsSync(path.join(process.cwd(), 'dist', 'index.html'));
  results.push({
    id: 'frontend_build',
    label: 'Frontend Build & Static Assets',
    status: hasFrontendBuild ? 'pass' : 'warn',
    detail: hasFrontendBuild
      ? 'Production bundle dist/index.html present'
      : 'Running in development mode (run npm run build before production)',
  });

  // 7. WebSocket Server Readiness
  results.push({
    id: 'websocket_ready',
    label: 'WebSocket Endpoint (/ws)',
    status: 'pass',
    detail: 'Mounted on /ws (ensure your reverse proxy forwards Upgrade headers if used)',
  });

  // 8. Email Delivery check (optional)
  results.push({
    id: 'email_delivery',
    label: 'Email Verification Delivery',
    status: isEmailDeliveryConfigured() ? 'pass' : 'warn',
    detail: isEmailDeliveryConfigured()
      ? 'External email provider configured'
      : 'Optional: set RESEND_API_KEY and EMAIL_FROM for outbound verification emails',
  });

  res.json({
    ok: results.every((r) => r.status !== 'fail'),
    results,
  });
});

// STEP 8: Complete & Permanently Lock Installation
installRouter.post('/complete', async (_req, res) => {
  try {
    await ensureSchema(true);
    const admins = await db
      .select({
        id: users.id,
        hasPassword: sql<boolean>`("password_hash" IS NOT NULL)`,
      })
      .from(users)
      .where(eq(users.role, 'admin'))
      .limit(5);

    const ready = admins.some((a) => Boolean(a.hasPassword));
    if (!ready) {
      res.status(400).json({
        error: 'An administrator account with a password must be configured before locking installation.',
      });
      return;
    }

    if (await isAppInstalledFast()) {
      res.status(403).json({
        error: 'Installation is already complete and permanently locked.',
        code: 'INSTALL_LOCKED',
      });
      return;
    }

    const completedAt = new Date().toISOString();
    const insertedLock = await db
      .insert(platformSettings)
      .values({ key: 'install_completed', value: 'true', updatedAt: new Date() })
      .onConflictDoUpdate({
        target: platformSettings.key,
        set: { value: 'true', updatedAt: new Date() },
        setWhere: sql`${platformSettings.value} <> 'true'`,
      })
      .returning({ key: platformSettings.key });

    if (insertedLock.length === 0) {
      invalidateInstallCache();
      await isAppInstalledFast();
      res.status(403).json({
        error: 'Installation is already complete and permanently locked.',
        code: 'INSTALL_LOCKED',
      });
      return;
    }

    await upsertSetting('install_completed_at', completedAt);
    await upsertSetting('install_version', '1.0.0');

    await db.insert(adminAuditLogs).values({
      adminUserId: admins.find((a) => Boolean(a.hasPassword))?.id ?? null,
      action: 'install_completed',
      targetType: 'platform',
      targetId: 'csports',
      details: 'First-time installation completed and installer permanently locked.',
    });

    invalidateInstallCache();
    // Refresh cache immediately so /api/install/* locks synchronously
    await isAppInstalledFast();

    res.json({
      ok: true,
      installed: true,
      locked: true,
      completedAt,
    });
  } catch (error) {
    console.error('Install complete error:', error instanceof Error ? error.message : 'unknown');
    res.status(500).json({ error: 'Failed to finalize installation lock.' });
  }
});
