# CSPORTS — First-Time Installation Guide

CSPORTS includes a built-in, server-enforced 8-step Installation Wizard at `/install`. It supports Arabic (RTL), English (LTR), Dark mode, Light mode, Desktop, and Mobile.

## Before You Start

1. Prepare a PostgreSQL database (recommended: **Supabase PostgreSQL** Session or Transaction Pooler URL).
2. If upgrading an existing CSPORTS database, take a **database backup/snapshot** first. The installer is non-destructive and preserves all existing records.
3. Configure required environment variables in your hosting dashboard (see [`.env.example`](./.env.example)):
   - `NODE_ENV=production`
   - `PORT` (provided by your host; defaults to `3000` locally)
   - `HOST=0.0.0.0`
   - `APP_URL` (your public HTTPS URL, e.g. `https://sports.example.com`)
   - `CORS_ALLOWED_ORIGINS` (comma-separated allowed origins)
   - `DATABASE_URL` (your Supabase PostgreSQL connection string)
   - `SESSION_SECRET` (generate with `openssl rand -hex 32`)
   - *(Optional)* `INSTALL_TOKEN` (protects `/install` on public servers before lock)

## Build & Start

```bash
npm ci
npm run build
npm run start
```

Open `https://<your-domain>/` (or `https://<your-domain>/install`).

## The 8 Installation Steps

1. **Welcome** — Platform overview, version (`1.0.0`), and requirements summary.
2. **Server Requirements** — Verifies Node.js version, environment mode, dependencies, `SESSION_SECRET`, production build (`dist/index.html`), writable temp directory, PostgreSQL reachability, and optional Redis cache.
3. **Database Configuration** — Tests your active `DATABASE_URL` or a candidate Supabase connection string with SSL verification, checks `CREATE` schema privileges, lists existing tables, and displays row counts without leaking credentials.
4. **Application Configuration** — Configures Application Name, Default Language (`ar`/`en`), Application URL (`APP_URL`), Default Timezone, Allowed CORS Origins, and Cookie Security (`auto`/`true`/`false`).
5. **Database Initialization** — Runs idempotent, non-destructive migrations (creates only missing tables, columns, and indexes), preserves existing records, and shows a detailed migration log.
6. **Administrator Account** —
   - **Fresh DB**: Creates the initial administrator account.
   - **Migrated passwordless admin**: Assigns a new `bcryptjs` password to the existing admin account while preserving its user ID, profile, favorites, viewing history, and notifications.
   - **Existing admin with password**: Confirms the existing password and blocks duplicate administrator creation.
7. **System Verification** — Runs live checks for PostgreSQL reads, `bcryptjs` hashing/verification, HMAC-signed session tokens, CSRF readiness, administrator readiness, `SESSION_SECRET`, frontend build presence, `/ws` mounting, and optional email delivery.
8. **Complete & Lock** — Atomically writes `install_completed = 'true'` to `platform_settings` (`WHERE value <> 'true'`), records version and timestamp, logs an audit entry, and permanently locks all `/install` routes.

## Post-Installation Behavior

- Visiting `/install` redirects permanently to `/`.
- Calling any `/api/install/*` mutation or inspection endpoint (except read-only `/api/install/status`, which returns `{ "installed": true, "locked": true }`) returns `HTTP 403` with `code: "INSTALL_LOCKED"`.
- Normal platform APIs (`/api/categories`, `/api/channels`, `/api/profile`, `/api/admin/*`) become active.

## Troubleshooting

- **Banner: "Backend API server is not reachable"**: Your host is serving static files (`dist/index.html`) without running the Node.js server. Switch to a persistent Node.js or Docker deployment running `npm run start` (`node dist/server.js`) and route `/api/*` and `/ws` to it.
- **`self-signed certificate in certificate chain`**: Keep `DATABASE_SSL=auto` and `DATABASE_SSL_REJECT_UNAUTHORIZED=false`, or paste your Supabase CA PEM (raw or base64) into `DATABASE_SSL_CA` with `DATABASE_SSL_REJECT_UNAUTHORIZED=true`.
- **`permission denied for schema public`**: Connect using a database role with DDL privileges for initial migration, or push schema changes with `npm run db:push` using an owner role.
