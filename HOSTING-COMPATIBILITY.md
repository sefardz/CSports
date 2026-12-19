# CSPORTS — Hosting Compatibility Matrix

CSPORTS requires a **persistent Node.js HTTP server** (Node.js 22–24, recommended `24.x`) with outbound TCP access to PostgreSQL (Supabase).

| Hosting Type | Supported | Notes & Requirements |
| --- | --- | --- |
| **VPS (Linux + PM2/systemd + Nginx)** | Yes (Recommended) | Full control over Node 24, custom `PORT`, HTTPS, and WebSocket `/ws` upgrades. |
| **Docker / Container Hosts** | Yes | Use the provided multi-stage `Dockerfile` (`EXPOSE 3000`, JSON `/api/health` healthcheck). |
| **Managed Node.js / PaaS** (e.g. Railway, Render, Fly.io, DigitalOcean App Platform, Coolify) | Yes | Select **Web Service** (not Static Site). Uses `Procfile` / `nixpacks.toml` automatically. |
| **Shared Node.js Hosting** (e.g. cPanel / Plesk Node.js Selector) | Conditional | Works **only** if the plan supports persistent Node.js processes, Node 22+, and custom startup file (`dist/server.js`). WebSockets may be restricted by some shared proxies. |
| **Static-Only Hosting** (e.g. Cloudflare Pages static, GitHub Pages, S3 static) | No (frontend only) | Serves `index.html` for `/api/*`, so the backend, auth, DB, and installer cannot run. |
| **Serverless-Only Functions** | Not recommended | Persistent WebSockets (`/ws`), rate-limit memory stores, and pooled PostgreSQL connections expect a long-lived Node.js process. |

## Provider-Specific Limitations to Check

1. **Persistent Processes**: Confirm your host does not spin down or terminate `node dist/server.js` unexpectedly between requests. If it scales to zero, set `SESSION_SECRET` (32+ chars) so sessions stored in PostgreSQL stay valid after wake-up.
2. **WebSockets (`/ws`)**: If your reverse proxy strips `Upgrade` / `Connection` headers, CSPORTS remains functional and automatically retries with exponential backoff — real-time push notifications simply fall back to refresh/polling.
3. **IPv4 vs IPv6 (Supabase)**: Many hosts have IPv4-only outbound networking. Always use the **Supabase Session or Transaction Pooler URL** (`pooler.supabase.com`) instead of an IPv6-only direct host.
4. **Reverse Proxy Headers**: CSPORTS sets `app.set('trust proxy', 1)` and inspects `X-Forwarded-Proto` and `X-Forwarded-Host` to emit `Secure; HttpOnly; SameSite=None; Partitioned` cookies over HTTPS and enforce exact-origin CSRF checks.
5. **No Local Disk Persistence Required**: User data and sessions live in PostgreSQL. Redeployments do not erase platform data.
