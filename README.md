# CSPORTS — Multilingual Sports Streaming Platform

CSPORTS is a full-stack React + TypeScript + Express + PostgreSQL (Supabase-compatible) sports streaming platform supporting Arabic (RTL) and English (LTR), adaptive HLS/MPEG-DASH playback, user accounts, favorites, viewing history, notifications, WebSocket live updates, and an 8-step self-installing setup wizard.

It is completely hosting-independent and runs on any provider supporting persistent Node.js 24 applications (VPS, PaaS, managed Node.js hosting, compatible shared Node.js hosting, or optional Docker).

## Quick Start

```bash
npm ci
npm run build
npm run start
```

Open your browser to your deployed URL — if installation has not been completed yet, CSPORTS automatically opens the 8-step setup wizard at `/install`.

## Architecture

- **Frontend**: React 19, Vite 8, Tailwind CSS 4, TypeScript, Shaka Player (HLS/DASH)
- **Backend**: Node.js 24, Express 4, TypeScript, bundled to `dist/server.js`
- **Database**: PostgreSQL / Supabase PostgreSQL via `pg` + Drizzle ORM
- **Auth**: Native `bcryptjs` (cost 12) + legacy `scrypt` transparent migration, `HttpOnly` session cookies, double-submit CSRF protection, optional Resend HTTPS email delivery
- **Real-time**: WebSocket server mounted on `/ws` (graceful fallback if proxy disables upgrades)
- **Cache**: Optional Redis (`REDIS_URL`) with automatic in-memory fallback
- **Routing**:
  - `/` — Main application
  - `/install` — 8-step setup wizard (redirects to `/` once completed & locked)
  - `/api/*` — Backend REST API (never falls back to `index.html`; unknown routes return JSON `404`)
  - `/ws` — WebSocket endpoint

## Documentation Index

- [`INSTALLATION.md`](./INSTALLATION.md) — Step-by-step first-time installation guide
- [`DEPLOYMENT.md`](./DEPLOYMENT.md) — Git, ZIP/file upload, VPS, Reverse Proxy, and Docker deployment
- [`HOSTING-COMPATIBILITY.md`](./HOSTING-COMPATIBILITY.md) — Supported hosting types and provider limitations
- [`DATABASE-MIGRATIONS.md`](./DATABASE-MIGRATIONS.md) — Supabase SSL, backup checklist, and non-destructive migrations
- [`SECURITY.md`](./SECURITY.md) — Authentication, cookies, CSRF, installer lock, and secrets hygiene
- [`.env.example`](./.env.example) — Complete categorized environment variable reference
