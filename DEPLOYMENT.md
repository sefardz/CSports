# CSPORTS — Universal Deployment Guide

CSPORTS runs as a single full-stack Node.js process serving both the React frontend (`dist/index.html` + assets) and the backend API (`/api/*`) + WebSocket server (`/ws`).

- **Required Node.js**: `24.x` (supported range in `package.json`: `>=22.0.0 <25.0.0`)
- **Install**: `npm ci`
- **Build**: `npm run build` (outputs `dist/index.html`, `dist/server.js`, `dist/migrate.js`)
- **Start**: `npm run start` (`NODE_ENV=production node dist/server.js`)
- **Binding**: Reads `HOST` (default `0.0.0.0`) and `PORT` (default `3000`)
- **Health Check**: `GET /api/health` (returns JSON)

> **Important:** Do **not** deploy CSPORTS as a "Static Site" or set a static publish directory like `dist`. Doing so prevents `/api/*` and `/ws` from executing.

---

## 1. Git-Based Deployment (PaaS / Managed Node.js)

1. Connect your Git repository to your Node.js hosting provider.
2. Select **Web Service / Node.js Application** (not Static Site).
3. Configure:
   - **Node.js Version**: `24`
   - **Install Command**: `npm ci`
   - **Build Command**: `npm run build`
   - **Start Command**: `npm run start`
   - **Health Check Path**: `/api/health`
   - **Publish/Output Directory**: *(leave empty)*
4. Add environment variables from [`.env.example`](./.env.example).
5. Deploy and open `https://<your-domain>/install`.

Included manifests (`Procfile` and `nixpacks.toml`) automatically instruct Buildpack and Nixpacks platforms to run `NODE_ENV=production node dist/server.js`.

---

## 2. ZIP / File Upload Deployment

1. Prepare the archive **excluding**: `node_modules`, `dist`, `.git`, `.env`, logs, and `tests`.
2. Upload and extract the project folder on your Node.js host.
3. Configure environment variables in the host dashboard (or create a `.env` file outside public web roots).
4. Set Install / Build / Start commands to:
   - `npm ci`
   - `npm run build`
   - `npm run start`
5. Start the persistent Node.js application and visit `/install`.

---

## 3. VPS Deployment (Ubuntu / Debian + PM2 + Nginx)

```bash
# Install Node.js 24, clone/extract CSPORTS, then:
cd /var/www/csports
npm ci
npm run build

# Configure .env (never commit secrets)
cp .env.example .env
chmod 600 .env
nano .env

# Run with PM2 (or systemd)
pm2 start dist/server.js --name csports --env production
pm2 save
```

### Nginx Reverse Proxy (HTTPS + API + WebSocket)

```nginx
server {
    listen 443 ssl http2;
    server_name sports.example.com;

    # ssl_certificate / ssl_certificate_key (e.g. Certbot / Let's Encrypt)

    location /ws {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 86400;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

---

## 4. Docker Deployment (Optional)

A multi-stage Node.js 24 Alpine `Dockerfile` is included at the repository root.

```bash
docker build -t csports:latest .
docker run -d \
  --name csports \
  --restart unless-stopped \
  -p 3000:3000 \
  --env-file .env \
  csports:latest
```

---

## File Uploads & Persistent Storage

CSPORTS currently stores all application state, user profiles, channel definitions, stream URLs, favorites, history, and settings in PostgreSQL/Supabase (no user file-upload endpoints write to local disk). Static artwork is bundled into `dist/src/assets/images/`. Containers and ephemeral filesystems are fully supported without local persistent volumes.

If you add user media uploads in the future, integrate an S3-compatible object store (such as Supabase Storage, Cloudflare R2, or AWS S3) or mount a dedicated persistent volume via an explicit environment variable rather than writing inside temporary deployment directories.

## Post-Deploy Verification

```bash
curl -sS -i https://<your-domain>/api/health
curl -sS -i https://<your-domain>/api/install/status
curl -sS -i https://<your-domain>/api/install/requirements
curl -sS -I https://<your-domain>/install
```

Confirm all `/api/*` endpoints return `content-type: application/json` (never `text/html`).
