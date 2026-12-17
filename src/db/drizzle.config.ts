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
const ssl: boolean | 'require' | { rejectUnauthorized: boolean } =
  sslMode === 'no-verify'
    ? { rejectUnauthorized: false }
    : sslMode === 'true' || sslMode === 'require'
      ? 'require'
      : false;

if (!databaseUrl) {
  if (!sqlHost) throw new Error('Set DATABASE_URL or SQL_HOST in environment variables.');
  if (!sqlDbName) throw new Error('Set DATABASE_URL or SQL_DB_NAME in environment variables.');
  if (!user) throw new Error('Set DATABASE_URL or SQL_ADMIN_USER/SQL_USER in environment variables.');
  if (!password) {
    throw new Error('Set DATABASE_URL or SQL_ADMIN_PASSWORD/SQL_PASSWORD in environment variables.');
  }
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: databaseUrl
    ? {
        url: databaseUrl,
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
