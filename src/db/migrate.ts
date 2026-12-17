import 'dotenv/config';
import { ensureSchema } from './ensure-schema.ts';
import { pool } from './index.ts';
import { ensureSeeded } from './seed.ts';

async function runMigration() {
  try {
    console.log('Checking PostgreSQL schema...');
    await ensureSchema();
    console.log('Ensuring initial platform catalog seed...');
    await ensureSeeded();
    console.log('Database schema and seed verification completed safely.');
  } finally {
    await pool.end().catch(() => {});
  }
}

runMigration().catch((err) => {
  console.error('Database migration failed:', err);
  process.exit(1);
});
