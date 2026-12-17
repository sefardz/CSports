import 'dotenv/config';
import http from 'http';
import path from 'path';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { eq } from 'drizzle-orm';
import { WebSocketServer } from 'ws';
import { db } from './src/db/index.ts';
import { channels } from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import { registerWsClient } from './src/lib/ws-hub.ts';
import { apiRouter } from './src/routes/index.ts';

async function bootstrapServer() {
  const app = express();
  const server = http.createServer(app);

  // Required behind Cloud Run / reverse proxies for rate limiting and IP resolution
  app.set('trust proxy', 1);

  // Security headers (allow iframe embedding in AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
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

  app.use('/api/auth', authLimiter);
  app.use('/api', apiLimiter, apiRouter);

  // SEO endpoints
  app.get('/robots.txt', (req, res) => {
    const base = process.env['APP_URL'] || `${req.protocol}://${req.get('host')}`;
    res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/admin/\nSitemap: ${base}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', async (req, res) => {
    try {
      await ensureSeeded();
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

  // WebSocket Server on /ws
  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws) => {
    registerWsClient(ws);
    ws.send(JSON.stringify({ type: 'connected', data: { serverTime: new Date().toISOString() } }));
  });

  const isProd = process.env['NODE_ENV'] === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env['PORT'] || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`CSPORTS server listening on http://0.0.0.0:${port}`);
  });
}

bootstrapServer().catch((err) => {
  console.error('Failed to start CSPORTS server:', err);
  process.exit(1);
});
