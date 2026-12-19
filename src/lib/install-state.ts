import { count, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { platformSettings, users } from '../db/schema.ts';
import type { CookieSecureMode } from './cookies.ts';

export interface InstallStatus {
  installed: boolean;
  locked: boolean;
  dbConnected: boolean;
  schemaReady: boolean;
  hasAdmin: boolean;
  hasAdminWithPassword: boolean;
  adminMigrationNeeded: boolean;
  adminMigrationEmail: string | null;
  requiresInstallToken: boolean;
  installCompletedAt: string | null;
  appUrl: string | null;
  corsAllowedOrigins: string[];
  cookieSecure: CookieSecureMode;
}

let cachedInstalled = false;
let cachedRuntimeConfig: {
  appUrl: string | null;
  corsAllowedOrigins: string[];
  cookieSecure: CookieSecureMode;
  loadedAt: number;
} = {
  appUrl: null,
  corsAllowedOrigins: [],
  cookieSecure: 'auto',
  loadedAt: 0,
};

export function invalidateInstallCache(): void {
  cachedInstalled = false;
  cachedRuntimeConfig.loadedAt = 0;
}

export function isInstallTokenConfigured(): boolean {
  return Boolean((process.env['INSTALL_TOKEN'] || '').trim());
}

export async function getRuntimeSettings(): Promise<{
  appUrl: string | null;
  corsAllowedOrigins: string[];
  cookieSecure: CookieSecureMode;
}> {
  if (Date.now() - cachedRuntimeConfig.loadedAt < 15_000 && cachedRuntimeConfig.loadedAt > 0) {
    return {
      appUrl: cachedRuntimeConfig.appUrl,
      corsAllowedOrigins: cachedRuntimeConfig.corsAllowedOrigins,
      cookieSecure: cachedRuntimeConfig.cookieSecure,
    };
  }

  try {
    const rows = await db
      .select({ key: platformSettings.key, value: platformSettings.value })
      .from(platformSettings)
      .where(
        inArray(platformSettings.key, ['app_url', 'cors_allowed_origins', 'cookie_secure']),
      );
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const rawCookie = (map.get('cookie_secure') || 'auto').trim().toLowerCase();
    const cookieSecure: CookieSecureMode =
      rawCookie === 'true' ? 'true' : rawCookie === 'false' ? 'false' : 'auto';
    const corsAllowedOrigins = (map.get('cors_allowed_origins') || '')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean);

    cachedRuntimeConfig = {
      appUrl: map.get('app_url') || null,
      corsAllowedOrigins,
      cookieSecure,
      loadedAt: Date.now(),
    };
  } catch {
    // Keep defaults if schema isn't ready yet
  }

  return {
    appUrl: cachedRuntimeConfig.appUrl,
    corsAllowedOrigins: cachedRuntimeConfig.corsAllowedOrigins,
    cookieSecure: cachedRuntimeConfig.cookieSecure,
  };
}

export async function isAppInstalledFast(): Promise<boolean> {
  if (cachedInstalled) return true;
  try {
    const rows = await db
      .select({ value: platformSettings.value })
      .from(platformSettings)
      .where(eq(platformSettings.key, 'install_completed'))
      .limit(1);
    if (rows[0]?.value === 'true') {
      cachedInstalled = true;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function getInstallStatus(): Promise<InstallStatus> {
  const base: InstallStatus = {
    installed: false,
    locked: false,
    dbConnected: false,
    schemaReady: false,
    hasAdmin: false,
    hasAdminWithPassword: false,
    adminMigrationNeeded: false,
    adminMigrationEmail: null,
    requiresInstallToken: isInstallTokenConfigured(),
    installCompletedAt: null,
    appUrl: process.env['APP_URL'] || null,
    corsAllowedOrigins: (process.env['CORS_ALLOWED_ORIGINS'] || '')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    cookieSecure:
      process.env['COOKIE_SECURE'] === 'true'
        ? 'true'
        : process.env['COOKIE_SECURE'] === 'false'
          ? 'false'
          : 'auto',
  };

  try {
    await db.execute(sql`SELECT 1`);
    base.dbConnected = true;
  } catch {
    return base;
  }

  try {
    const tblRes = await db.execute(
      sql`SELECT to_regclass('public.platform_settings') AS ps, to_regclass('public.users') AS us, to_regclass('public.categories') AS cs`,
    );
    const row = tblRes.rows?.[0] as { ps?: string | null; us?: string | null; cs?: string | null } | undefined;
    base.schemaReady = Boolean(row?.ps && row?.us && row?.cs);
  } catch {
    return base;
  }

  if (!base.schemaReady) {
    return base;
  }

  try {
    const settingsRows = await db
      .select({ key: platformSettings.key, value: platformSettings.value })
      .from(platformSettings)
      .where(
        inArray(platformSettings.key, [
          'install_completed',
          'install_completed_at',
          'app_url',
          'cors_allowed_origins',
          'cookie_secure',
        ]),
      );
    const map = new Map(settingsRows.map((r) => [r.key, r.value]));
    const completed = map.get('install_completed') === 'true';
    base.installed = completed;
    base.locked = completed;
    base.installCompletedAt = map.get('install_completed_at') || null;
    if (map.get('app_url')) base.appUrl = map.get('app_url') || null;
    if (map.get('cors_allowed_origins')) {
      base.corsAllowedOrigins = (map.get('cors_allowed_origins') || '')
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean);
    }
    const rawCookie = (map.get('cookie_secure') || '').trim().toLowerCase();
    if (rawCookie === 'true' || rawCookie === 'false' || rawCookie === 'auto') {
      base.cookieSecure = rawCookie;
    }

    if (completed) {
      cachedInstalled = true;
    }
  } catch {
    // ignore
  }

  try {
    const [{ value: adminCount }] = await db
      .select({ value: count() })
      .from(users)
      .where(eq(users.role, 'admin'));
    base.hasAdmin = Number(adminCount) > 0;

    if (base.hasAdmin) {
      const admins = await db
        .select({
          email: users.email,
          hasPassword: sql<boolean>`("password_hash" IS NOT NULL)`,
        })
        .from(users)
        .where(eq(users.role, 'admin'))
        .limit(5);

      const withPw = admins.some((a) => Boolean(a.hasPassword));
      base.hasAdminWithPassword = withPw;
      if (!withPw && admins[0]?.email) {
        base.adminMigrationNeeded = true;
        base.adminMigrationEmail = admins[0].email;
      }
    }
  } catch {
    // ignore
  }

  return base;
}

export async function upsertSetting(key: string, value: string): Promise<void> {
  await db
    .insert(platformSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: platformSettings.key,
      set: { value, updatedAt: new Date() },
    });
  cachedRuntimeConfig.loadedAt = 0;
}
