# CSPORTS — Security Architecture & Operational Guide

CSPORTS implements defense-in-depth safeguards across authentication, sessions, installation locking, database access, and environment secrets.

## Authentication & Passwords

- **Hashing**: `bcryptjs` (cost factor 12) for all new passwords and password updates.
- **Legacy Migration**: Verifies existing legacy `scrypt` hashes during login and transparently upgrades them to `bcryptjs`.
- **Migrated Passwordless Accounts**: Cannot be bypassed with an empty password; login returns `409 PASSWORD_SETUP_REQUIRED` to route the user safely to password setup/recovery.
- **Password Recovery**: 6-digit numeric reset codes expire after 15 minutes, are limited to 5 attempts, use timing-safe comparison, revoke all active sessions on success, clear stale cookies, and mark `emailVerified: true`. Outbound preview codes are strictly disabled when `NODE_ENV=production`.
- **Optional Email Delivery**: Resend HTTPS API (`RESEND_API_KEY` + `EMAIL_FROM`) runs exclusively server-side with an 8-second timeout and fails gracefully without leaking secrets or stalling auth routes.

## Session Cookies & CSRF Protection

- **Server-Side Sessions**: Stored in PostgreSQL (`user_sessions`) using SHA-256 hashed tokens signed with HMAC-SHA256 (`SESSION_SECRET`). Sessions renew automatically when fewer than 15 days remain.
- **Cookie Flags**:
  - HTTPS / reverse proxy (`X-Forwarded-Proto: https` or `COOKIE_SECURE=true`): `HttpOnly; Secure; SameSite=None; Partitioned`
  - Plain HTTP localhost (`COOKIE_SECURE=false` or `auto` on HTTP): `HttpOnly; SameSite=Lax`
- **CSRF Safeguards**: Mutating cookie-authenticated requests validate double-submit `X-CSRF-Token` headers, `X-Requested-With`, or exact `Origin`/`Referer` matching against the request host and configured allowlist.
- **Logout All Devices**: `POST /api/auth/logout-all` revokes all active sessions for the signed-in user.

## Installation Wizard Lock

- **Server-Enforced State**: Stored in `platform_settings` (`install_completed = 'true'`), never trusted from frontend state alone.
- **Atomic One-Shot Lock**: `POST /api/install/complete` uses a conditional upsert (`WHERE value <> 'true'`) so installation can transition to locked once and cannot be overwritten afterward.
- **Permanent Disablement**: Once locked, `/install` redirects to `/` and `/api/install/*` returns `HTTP 403` (`INSTALL_LOCKED`).
- **Optional `INSTALL_TOKEN`**: On public deployments, set `INSTALL_TOKEN` in your hosting dashboard to require `X-Install-Token` during `/install` (compared with timing-safe equality).
- **Exact Origin Check**: Mutating installer requests allow only the exact request host or explicitly configured `APP_URL`/`CORS_ALLOWED_ORIGINS` origins.

## Secrets, API & Database Hardening

- **Secrets Boundary**: All database URLs, API keys (`RESEND_API_KEY`, `GEMINI_API_KEY`, `LICENSED_SPORTS_API_KEY`), and secrets (`SESSION_SECRET`, `INSTALL_TOKEN`, `ADMIN_PASSCODE`) live strictly in server-side `process.env` and are never included in frontend bundles or API error messages.
- **SQL Safety**: All queries use Drizzle ORM parameterized bindings.
- **Security Headers**: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cache-Control: no-store` on `/api/auth`, `/api/admin`, `/api/profile`, `/api/install`, and `/install`.
- **Rate Limiting**: Separate rate limiters protect `/api/*`, `/api/auth/*`, and `/api/install/*`.
- **RBAC**: Administrative routes enforce server-side authentication and `role === 'admin'`.
- **No Reactivation**: There is no public endpoint to unlock or re-run installation once `install_completed = 'true'`.
