import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export type SslOptionMode = 'auto' | 'require' | 'no-verify' | 'disable';

function normalizeCaPem(raw?: string): string | undefined {
  const trimmed = (raw || '').trim();
  if (!trimmed) return undefined;
  if (trimmed.includes('-----BEGIN')) {
    return trimmed.includes('\\n') ? trimmed.replace(/\\n/g, '\n') : trimmed;
  }
  try {
    const decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim();
    if (decoded.includes('-----BEGIN')) {
      return decoded;
    }
  } catch {
    // Fall back to raw value
  }
  return trimmed.includes('\\n') ? trimmed.replace(/\\n/g, '\n') : trimmed;
}

function isSupabaseHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower.endsWith('.supabase.co') ||
    lower.endsWith('.supabase.com') ||
    lower.includes('pooler.supabase.com')
  );
}

function isLocalOrSocketHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return !lower || lower.startsWith('/') || lower === 'localhost' || lower === '127.0.0.1' || lower === '::1';
}

export function stripSslQueryParams(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    for (const key of ['sslmode', 'ssl', 'sslcert', 'sslkey', 'sslrootcert']) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function resolveSslConfig(rawUrl?: string, host?: string, overrideMode?: SslOptionMode): PoolConfig['ssl'] {
  const ca = normalizeCaPem(process.env['DATABASE_SSL_CA']);
  const rejectEnv = (process.env['DATABASE_SSL_REJECT_UNAUTHORIZED'] || '').trim().toLowerCase();
  const sslEnv =
    overrideMode && overrideMode !== 'auto'
      ? overrideMode
      : (process.env['DATABASE_SSL'] || '').trim().toLowerCase();

  let parsedHost = (host || '').trim();
  let urlSslMode = '';
  if (rawUrl) {
    try {
      const u = new URL(rawUrl);
      parsedHost = u.hostname;
      urlSslMode = (u.searchParams.get('sslmode') || '').trim().toLowerCase();
    } catch {
      // leave defaults
    }
  }

  // Unix domain sockets (e.g. Cloud SQL proxy /app/cloudsql/...) do not use TCP TLS
  if (parsedHost.startsWith('/')) {
    return false;
  }

  if (sslEnv === 'false' || sslEnv === 'disable' || sslEnv === '0' || urlSslMode === 'disable') {
    return false;
  }

  if (ca) {
    return {
      ca,
      rejectUnauthorized: rejectEnv !== 'false',
    };
  }

  if (sslEnv === 'no-verify') {
    return { rejectUnauthorized: false };
  }

  if (rejectEnv === 'true' || urlSslMode === 'verify-full') {
    return { rejectUnauthorized: true };
  }

  // Supabase pooler & managed PostgreSQL endpoints commonly present a chain requiring
  // either an explicit CA bundle (DATABASE_SSL_CA) or rejectUnauthorized: false.
  if (
    sslEnv === 'true' ||
    sslEnv === 'require' ||
    sslEnv === '1' ||
    urlSslMode === 'require' ||
    urlSslMode === 'prefer' ||
    urlSslMode === 'verify-ca' ||
    isSupabaseHost(parsedHost)
  ) {
    return { rejectUnauthorized: false };
  }

  if (isLocalOrSocketHost(parsedHost)) {
    return false;
  }

  // Non-local managed Postgres defaults to encrypted TLS without failing on pooler intermediate CAs
  return { rejectUnauthorized: false };
}

export function buildPoolConfigFromUrl(rawUrl: string, sslOverride?: SslOptionMode): PoolConfig {
  const trimmed = rawUrl.trim();
  const ssl = resolveSslConfig(trimmed, undefined, sslOverride);
  const connectionString = ssl === false || ssl ? stripSslQueryParams(trimmed) : trimmed;

  return {
    connectionString,
    ssl,
    max: Number(process.env['PG_POOL_MAX'] || 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  };
}

export function buildPoolConfig(): PoolConfig {
  const databaseUrl = (process.env['DATABASE_URL'] || '').trim();
  if (databaseUrl) {
    return buildPoolConfigFromUrl(databaseUrl);
  }

  const host = process.env['SQL_HOST'];
  const rawPort = Number(process.env['SQL_PORT'] || 5432);
  const ssl = resolveSslConfig(undefined, host);

  return {
    host,
    port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 5432,
    user: process.env['SQL_USER'],
    password: process.env['SQL_PASSWORD'],
    database: process.env['SQL_DB_NAME'],
    ssl,
    max: Number(process.env['PG_POOL_MAX'] || 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  };
}

export function getMaskedDatabaseSummary(): {
  configured: boolean;
  source: 'DATABASE_URL' | 'SQL_ENV' | 'none';
  host: string;
  port: string;
  database: string;
  provider: string;
  sslEnabled: boolean;
} {
  const databaseUrl = (process.env['DATABASE_URL'] || '').trim();
  if (databaseUrl) {
    try {
      const u = new URL(databaseUrl);
      const ssl = resolveSslConfig(databaseUrl);
      return {
        configured: true,
        source: 'DATABASE_URL',
        host: u.hostname,
        port: u.port || '5432',
        database: u.pathname.replace(/^\/+/, '') || 'postgres',
        provider: isSupabaseHost(u.hostname) ? 'Supabase PostgreSQL' : 'PostgreSQL',
        sslEnabled: Boolean(ssl),
      };
    } catch {
      return {
        configured: true,
        source: 'DATABASE_URL',
        host: 'invalid-url',
        port: '',
        database: '',
        provider: 'PostgreSQL',
        sslEnabled: false,
      };
    }
  }

  if (process.env['SQL_HOST']) {
    const host = process.env['SQL_HOST'];
    const ssl = resolveSslConfig(undefined, host);
    return {
      configured: true,
      source: 'SQL_ENV',
      host: host.startsWith('/') ? 'Cloud SQL Unix Socket' : host,
      port: host.startsWith('/') ? 'socket' : String(process.env['SQL_PORT'] || '5432'),
      database: process.env['SQL_DB_NAME'] || '',
      provider: isSupabaseHost(host) ? 'Supabase PostgreSQL' : 'PostgreSQL',
      sslEnabled: Boolean(ssl),
    };
  }

  return {
    configured: false,
    source: 'none',
    host: '',
    port: '',
    database: '',
    provider: 'PostgreSQL',
    sslEnabled: false,
  };
}

export async function testDatabaseConnection(
  rawUrl?: string,
  sslOverride?: SslOptionMode,
): Promise<{
  ok: boolean;
  provider: string;
  host: string;
  database: string;
  version: string;
  sslActive: boolean;
  canCreateTable: boolean;
  existingTables: string[];
  rowCounts: Record<string, number>;
  error?: string;
  hint?: string;
}> {
  const usingCustom = Boolean(rawUrl && rawUrl.trim());
  let hostLabel = '';
  let dbLabel = '';
  if (usingCustom) {
    try {
      const u = new URL(rawUrl!.trim());
      if (u.protocol !== 'postgres:' && u.protocol !== 'postgresql:') {
        return {
          ok: false,
          provider: 'PostgreSQL',
          host: '',
          database: '',
          version: '',
          sslActive: false,
          canCreateTable: false,
          existingTables: [],
          rowCounts: {},
          error: 'Invalid PostgreSQL URL protocol.',
          hint: 'Connection URL must start with postgresql:// or postgres://',
        };
      }
      hostLabel = u.hostname;
      dbLabel = u.pathname.replace(/^\/+/, '') || 'postgres';
    } catch {
      return {
        ok: false,
        provider: 'PostgreSQL',
        host: '',
        database: '',
        version: '',
        sslActive: false,
        canCreateTable: false,
        existingTables: [],
        rowCounts: {},
        error: 'Invalid DATABASE_URL format.',
        hint: 'Expected format: postgresql://USER:PASSWORD@HOST:5432/DATABASE',
      };
    }
  } else {
    const info = getMaskedDatabaseSummary();
    hostLabel = info.host;
    dbLabel = info.database;
  }

  const config = usingCustom ? buildPoolConfigFromUrl(rawUrl!, sslOverride) : buildPoolConfig();
  const tempPool = new Pool({ ...config, max: 1, connectionTimeoutMillis: 10000 });

  const provider = isSupabaseHost(hostLabel) ? 'Supabase PostgreSQL' : 'PostgreSQL';

  try {
    const verRes = await tempPool.query('SELECT version() AS version, current_database() AS db');
    const version = String(verRes.rows[0]?.version || '').split(' on ')[0] || 'PostgreSQL';
    dbLabel = String(verRes.rows[0]?.db || dbLabel);

    let sslActive = Boolean(config.ssl);
    try {
      const sslRes = await tempPool.query(
        'SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()',
      );
      if (sslRes.rows[0] && typeof sslRes.rows[0].ssl === 'boolean') {
        sslActive = sslRes.rows[0].ssl;
      }
    } catch {
      // pg_stat_ssl may be restricted on some poolers
    }

    let canCreateTable = false;
    try {
      const permRes = await tempPool.query(
        "SELECT has_schema_privilege(current_user, 'public', 'CREATE') AS can_create",
      );
      canCreateTable = Boolean(permRes.rows[0]?.can_create);
    } catch {
      canCreateTable = false;
    }

    const tblRes = await tempPool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
    );
    const existingTables = tblRes.rows.map((r) => String(r.table_name));

    const rowCounts: Record<string, number> = {};
    for (const table of ['categories', 'channels', 'media_content', 'users', 'favorites', 'viewing_history']) {
      if (existingTables.includes(table)) {
        try {
          const cRes = await tempPool.query(`SELECT count(*)::int AS n FROM "${table}"`);
          rowCounts[table] = Number(cRes.rows[0]?.n || 0);
        } catch {
          // ignore
        }
      }
    }

    return {
      ok: true,
      provider,
      host: hostLabel,
      database: dbLabel,
      version,
      sslActive,
      canCreateTable,
      existingTables,
      rowCounts,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Database connection failed';
    let hint = 'Verify host, port, username, password, and firewall access.';
    if (/self-signed certificate/i.test(message)) {
      hint = 'Set SSL mode to "no-verify" or provide your Supabase CA certificate in DATABASE_SSL_CA.';
    } else if (/password authentication failed/i.test(message)) {
      hint = 'Double-check your database password and URL-encode special characters (e.g. @, #, /).';
    } else if (/ENOTFOUND|getaddrinfo/i.test(message)) {
      hint = 'Check the Supabase hostname. On IPv4-only hosts, use the Supabase Session/Transaction Pooler URL.';
    } else if (/ETIMEDOUT|ECONNREFUSED/i.test(message)) {
      hint = 'Ensure the PostgreSQL host accepts external connections on port 5432 or 6543.';
    }
    return {
      ok: false,
      provider,
      host: hostLabel,
      database: dbLabel,
      version: '',
      sslActive: Boolean(config.ssl),
      canCreateTable: false,
      existingTables: [],
      rowCounts: {},
      error: message,
      hint,
    };
  } finally {
    await tempPool.end().catch(() => {});
  }
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err.message);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
