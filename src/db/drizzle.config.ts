import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const databaseUrl = (process.env['DATABASE_URL'] || '').trim();
const sqlHost = process.env['SQL_HOST'];
const sqlDbName = process.env['SQL_DB_NAME'];
const user = process.env['SQL_ADMIN_USER'] || process.env['SQL_USER'];
const password = process.env['SQL_ADMIN_PASSWORD'] || process.env['SQL_PASSWORD'];
const rawPort = Number(process.env['SQL_PORT'] || 5432);
const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 5432;
const sslMode = (process.env['DATABASE_SSL'] || '').trim().toLowerCase();
const isSupabase =
  databaseUrl.includes('supabase.co') ||
  databaseUrl.includes('supabase.com') ||
  (sqlHost || '').includes('supabase');
const rawCa = (process.env['DATABASE_SSL_CA'] || '').trim();
let ca = '';
if (rawCa) {
  if (rawCa.includes('-----BEGIN')) {
    ca = rawCa.includes('\\n') ? rawCa.replace(/\\n/g, '\n') : rawCa;
  } else {
    try {
      const decoded = Buffer.from(rawCa, 'base64').toString('utf8').trim();
      ca = decoded.includes('-----BEGIN') ? decoded : rawCa.replace(/\\n/g, '\n');
    } catch {
      ca = rawCa.replace(/\\n/g, '\n');
    }
  }
}

const ssl: boolean | 'require' | { rejectUnauthorized: boolean; ca?: string } =
  sslMode === 'false' || sslMode === 'disable' || sslMode === '0' || (sqlHost || '').startsWith('/')
    ? false
    : ca
      ? { ca, rejectUnauthorized: process.env['DATABASE_SSL_REJECT_UNAUTHORIZED'] !== 'false' }
      : sslMode === 'no-verify' || isSupabase || sslMode === 'true' || sslMode === 'require'
        ? { rejectUnauthorized: process.env['DATABASE_SSL_REJECT_UNAUTHORIZED'] === 'true' }
        : false;

if (!databaseUrl) {
  if (!sqlHost) throw new Error('Set DATABASE_URL or SQL_HOST in environment variables.');
  if (!sqlDbName) throw new Error('Set DATABASE_URL or SQL_DB_NAME in environment variables.');
  if (!user) throw new Error('Set DATABASE_URL or SQL_ADMIN_USER/SQL_USER in environment variables.');
  if (!password) {
    throw new Error('Set DATABASE_URL or SQL_ADMIN_PASSWORD/SQL_PASSWORD in environment variables.');
  }
}

function stripSslParams(raw: string): string {
  try {
    const u = new URL(raw);
    for (const k of ['sslmode', 'ssl', 'sslcert', 'sslkey', 'sslrootcert']) {
      u.searchParams.delete(k);
    }
    return u.toString();
  } catch {
    return raw;
  }
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: databaseUrl
    ? {
        url: stripSslParams(databaseUrl),
        ssl,
      }
    : {
        host: sqlHost!,
        port,
        user: user!,
        password: password!,
        database: sqlDbName!,
        ssl,
      },
  verbose: true,
});
