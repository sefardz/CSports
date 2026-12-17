import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function resolveSslConfig(): PoolConfig['ssl'] {
  const sslEnv = (process.env['DATABASE_SSL'] || '').trim().toLowerCase();
  if (sslEnv === 'false' || sslEnv === 'disable' || sslEnv === '0') {
    return false;
  }
  if (sslEnv === 'no-verify') {
    return { rejectUnauthorized: false };
  }
  if (sslEnv === 'true' || sslEnv === 'require' || sslEnv === '1') {
    return { rejectUnauthorized: process.env['DATABASE_SSL_REJECT_UNAUTHORIZED'] !== 'false' };
  }

  const dbUrl = (process.env['DATABASE_URL'] || '').trim();
  if (dbUrl && /sslmode=(require|verify-ca|verify-full)/i.test(dbUrl)) {
    return { rejectUnauthorized: process.env['DATABASE_SSL_REJECT_UNAUTHORIZED'] === 'true' };
  }

  return undefined;
}

function buildPoolConfig(): PoolConfig {
  const databaseUrl = (process.env['DATABASE_URL'] || '').trim();
  const ssl = resolveSslConfig();

  if (databaseUrl) {
    return {
      connectionString: databaseUrl,
      ...(ssl !== undefined ? { ssl } : {}),
      max: Number(process.env['PG_POOL_MAX'] || 10),
      connectionTimeoutMillis: 15000,
    };
  }

  const rawPort = Number(process.env['SQL_PORT'] || 5432);
  return {
    host: process.env['SQL_HOST'],
    port: Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 5432,
    user: process.env['SQL_USER'],
    password: process.env['SQL_PASSWORD'],
    database: process.env['SQL_DB_NAME'],
    ...(ssl !== undefined ? { ssl } : {}),
    max: Number(process.env['PG_POOL_MAX'] || 10),
    connectionTimeoutMillis: 15000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
