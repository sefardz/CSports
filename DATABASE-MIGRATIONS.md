# CSPORTS — Database & Migrations Guide (Supabase PostgreSQL)

CSPORTS uses **PostgreSQL** via `pg` and **Drizzle ORM** (`src/db/schema.ts`) and is fully compatible with existing **Supabase PostgreSQL** databases.

## Connection & SSL Configuration

Configure via `DATABASE_URL` in your hosting environment:

- **Supabase Pooler (Recommended for IPv4 hosts)**:
  ```
  postgresql://postgres.<project-ref>:<PASSWORD>@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require
  ```
- **Supabase Direct Connection**:
  ```
  postgresql://postgres:<PASSWORD>@db.<project-ref>.supabase.co:5432/postgres?sslmode=require
  ```

### SSL Controls

`src/db/index.ts` and `src/db/drizzle.config.ts` strip URL `sslmode` query parameters when applying explicit TLS configuration so `pg-connection-string` cannot override your chosen policy:

| Setting | Behavior |
| --- | --- |
| `DATABASE_SSL=auto` (default) | Enables TLS automatically for Supabase and non-local hosts; disables TLS for `localhost` / Unix sockets. |
| `DATABASE_SSL_REJECT_UNAUTHORIZED=false` | Default for managed pooler chains presenting intermediate/self-signed certificates. |
| `DATABASE_SSL_CA=<PEM or base64 PEM>` | Enables strict CA certificate pinning (`DATABASE_SSL_REJECT_UNAUTHORIZED=true`). |
| `DATABASE_SSL=disable` | Disables TLS (use only for private/local connections). |

## Mandatory Backup Recommendation Before Upgrades

Before running migrations against a production Supabase database:

1. Create a manual snapshot/backup in your Supabase Dashboard (**Database → Backups**) or run `pg_dump` to a secure off-site location.
2. Verify row counts of `users`, `channels`, `categories`, `favorites`, `viewing_history`, and `notifications`.

## Non-Destructive Migration Guarantees

Both Step 5 of `/install` and `npm run db:migrate` (`node dist/migrate.js`) execute `ensureSchema()`, which:

1. Inspects existing `pg_tables`, `pg_indexes`, and `information_schema.columns` first.
2. Creates **only** missing tables, missing nullable columns, and missing indexes.
3. Never executes `DROP TABLE`, `TRUNCATE`, `DELETE`, or overwrites existing user/admin rows.
4. Is fully idempotent — running initialization multiple times will not duplicate records.
5. Treats optional non-unique index `42501 permission denied` errors as non-fatal warnings when running under restricted runtime database roles.

## Upgrading Existing Deployments

```bash
npm ci
npm run build
# Optional standalone migration check before restart:
npm run db:migrate
npm run start
```

## Preserving Existing Migrated Administrators

If an existing administrator row (`role = 'admin'`) has `password_hash IS NULL` (for example, migrated from a previous external sign-in provider):

- Step 6 of `/install` detects the account automatically and lets you set a new `bcryptjs` password **in place**, preserving the user ID, profile, favorites, viewing history, and notifications.
- After installation is locked, signing in with a passwordless migrated account returns `409 PASSWORD_SETUP_REQUIRED`, directing the user through the password recovery flow without losing data.
