import 'dotenv/config';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { eq, sql } from 'drizzle-orm';
import { WebSocketServer } from 'ws';
import { db, pool } from './src/db/index.ts';
import { channels } from './src/db/schema.ts';
import { appCache } from './src/lib/cache.ts';
import { getRuntimeSettings, isAppInstalledFast } from './src/lib/install-state.ts';
import {
  getWsClientCount,
  registerWsClient,
  startWsHeartbeat,
  stopWsHeartbeat,
} from './src/lib/ws-hub.ts';
import { apiRouter } from './src/routes/index.ts';

async function bootstrapServer() {
  const app = express();
  const server = http.createServer(app);
  const isProd = process.env['NODE_ENV'] === 'production';

  // Required behind Cloud Run / Nginx / Cloudflare reverse proxies
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const allowedOrigins = new Set<string>([
    'https://csports.cloudzyro.app',
    ...(process.env['APP_URL'] ? [process.env['APP_URL'].replace(/\/+$/, '')] : []),
    ...(process.env['CORS_ALLOWED_ORIGINS'] || '')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    ...(!isProd ? ['http://localhost:3000', 'http://127.0.0.1:3000'] : []),
  ]);

  // Security headers (preserve iframe compatibility for AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Explicit origin-checked CORS for API routes (combines env + installer settings)
  app.use('/api', async (req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      const runtime = await getRuntimeSettings();
      const dynamicAllowed = new Set<string>([
        ...allowedOrigins,
        ...(runtime.appUrl ? [runtime.appUrl.replace(/\/+$/, '')] : []),
        ...runtime.corsAllowedOrigins,
      ]);
      if (dynamicAllowed.has(origin.replace(/\/+$/, ''))) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Authorization,Content-Type,X-CSRF-Token,X-Requested-With,X-Install-Token',
        );
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(['/api/auth', '/api/admin', '/api/profile', '/api/install'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please wait a moment.' },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts, please try again shortly.' },
  });

  app.get('/api/health', async (_req, res) => {
    let dbStatus: 'connected' | 'error' = 'connected';
    try {
      await db.execute(sql`SELECT 1`);
    } catch {
      dbStatus = 'error';
    }
    const installed = dbStatus === 'connected' ? await isAppInstalledFast() : false;
    res.status(dbStatus === 'connected' ? 200 : 503).json({
      ok: dbStatus === 'connected',
      installed,
      mode: isProd ? 'production' : 'development',
      database: dbStatus,
      cache: appCache.getBackend(),
      wsPath: '/ws',
      wsClients: getWsClientCount(),
      uptimeSeconds: Math.floor(process.uptime()),
    });
  });

  app.use('/api/auth', authLimiter);
  app.use('/api', apiLimiter, apiRouter);

  // Explicit API 404 JSON catch-all so unmatched /api/* routes never return HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // SEO endpoints
  app.get('/robots.txt', (req, res) => {
    const base = process.env['APP_URL'] || `${req.protocol}://${req.get('host')}`;
    res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/admin/\nSitemap: ${base}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', async (req, res) => {
    try {
      const installed = await isAppInstalledFast();
      if (!installed) {
        res.status(503).type('text/plain').send('Installation pending');
        return;
      }
      const base = process.env['APP_URL'] || `${req.protocol}://${req.get('host')}`;
      const activeChannels = await db
        .select({ slug: channels.slug })
        .from(channels)
        .where(eq(channels.isActive, true));

      const urls = [
        '/',
        '/#live',
        '/#categories',
        '/#replays',
        '/#highlights',
        '/#about',
        '/#faq',
        ...activeChannels.map((c) => `/#watch/${c.slug}`),
      ];

      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${base}${u}</loc><changefreq>daily</changefreq></url>`).join('\n')}
</urlset>`;
      res.type('application/xml').send(xml);
    } catch {
      res.status(500).send('');
    }
  });

  // WebSocket Server using noServer for clean reverse-proxy & Vite compatibility
  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
  });

  wss.on('connection', (ws) => {
    registerWsClient(ws);
    if (ws.readyState === 1) {
      ws.send(JSON.stringify({ type: 'connected', data: { serverTime: new Date().toISOString() } }));
    }
  });

  wss.on('error', (err) => {
    console.error('WebSocket server error:', err);
  });

  startWsHeartbeat();

  server.on('upgrade', (request, socket, head) => {
    const onSocketError = () => {
      try {
        socket.destroy();
      } catch {
        // ignore
      }
    };
    socket.once('error', onSocketError);

    let pathname = '/';
    try {
      pathname = new URL(request.url || '/', 'http://localhost').pathname;
    } catch {
      pathname = '/';
    }

    if (pathname === '/ws' || pathname === '/ws/') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        socket.off('error', onSocketError);
        wss.emit('connection', ws, request);
      });
      return;
    }

    if (isProd) {
      socket.off('error', onSocketError);
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
    }
  });

  let closeVite: (() => Promise<void>) | null = null;

  if (!isProd) {
    let viteMiddleware: express.RequestHandler | null = null;

    const viteReadyPromise = (async () => {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
        },
        appType: 'spa',
      });
      viteMiddleware = vite.middlewares;
      closeVite = () => vite.close();
    })();

    viteReadyPromise.catch((err) => {
      console.error('Failed to initialize Vite dev middleware:', err);
    });

    app.use(async (req, res, next) => {
      try {
        await viteReadyPromise;
        if (viteMiddleware) {
          viteMiddleware(req, res, next);
          return;
        }
        next();
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = fs.existsSync(path.join(import.meta.dirname, 'index.html'))
      ? import.meta.dirname
      : path.resolve(import.meta.dirname, 'dist');
    if (fs.existsSync(path.join(distDir, 'index.html'))) {
      app.use(express.static(distDir, { maxAge: '1d', index: false }));
      app.get(['/install', '/install/*'], (_req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.sendFile(path.join(distDir, 'index.html'));
      });
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      app.get('*', (_req, res) => {
        res.status(503).send('Production build missing. Run npm run build first.');
      });
    }
  }

  const rawPort = Number(process.env['PORT']);
  const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`CSPORTS server listening on http://0.0.0.0:${port} (${isProd ? 'production' : 'development'})`);
    void isAppInstalledFast()
      .then((installed) => {
        if (!installed) {
          console.log('CSPORTS installation wizard ready at /install');
        }
      })
      .catch(() => {});
  });

  const shutdown = () => {
    stopWsHeartbeat();
    appCache.close().catch(() => {});
    pool.end().catch(() => {});
    if (closeVite) {
      closeVite().catch(() => {});
    }
    wss.clients.forEach((client) => {
      try {
        client.terminate();
      } catch {
        // ignore
      }
    });
    wss.close(() => {});
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    server.close(() => {
      process.exit(0);
    });
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

bootstrapServer().catch((err) => {
  console.error('Failed to start CSPORTS server:', err);
  process.exit(1);
});
