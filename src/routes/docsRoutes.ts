import { Router } from 'express';

export const docsRouter = Router();

const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'CSPORTS Sports Streaming Platform API',
    version: '1.0.0',
    description:
      'REST API documentation for CSPORTS covering authentication, channels, adaptive HLS/DASH stream authorization, replays/highlights, user accounts, comments, notifications, and administrative analytics.',
  },
  servers: [{ url: '/api', description: 'CSPORTS API Server' }],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT / Session Token',
      },
    },
  },
  paths: {
    '/install/status': { get: { summary: 'Check installation and lock status', tags: ['Installer'] } },
    '/auth/me': { get: { summary: 'Get current authenticated user, CSRF token, and installation status', tags: ['Auth'] } },
    '/auth/register': { post: { summary: 'Register with email and password (bcrypt + HttpOnly cookie)', tags: ['Auth'] } },
    '/auth/login': { post: { summary: 'Sign in with email and password (bcrypt + HttpOnly cookie)', tags: ['Auth'] } },
    '/auth/logout': { post: { summary: 'Revoke current session and clear cookies', tags: ['Auth'], security: [{ BearerAuth: [] }] } },
    '/auth/logout-all': { post: { summary: 'Revoke all active device sessions for current user', tags: ['Auth'], security: [{ BearerAuth: [] }] } },
    '/auth/phone/request': { post: { summary: 'Request 6-digit SMS OTP for phone login', tags: ['Auth'] } },
    '/auth/phone/verify': { post: { summary: 'Verify SMS OTP and issue session token', tags: ['Auth'] } },
    '/auth/verify-email': { post: { summary: 'Verify email with 6-digit code', tags: ['Auth'], security: [{ BearerAuth: [] }] } },
    '/auth/forgot-password': { post: { summary: 'Request password recovery code', tags: ['Auth'] } },
    '/auth/reset-password': { post: { summary: 'Reset password using recovery code', tags: ['Auth'] } },
    '/categories': { get: { summary: 'List all 7 sports categories with live counts', tags: ['Catalog'] } },
    '/channels': { get: { summary: 'Search, filter, sort, and paginate live sports channels', tags: ['Catalog'] } },
    '/channels/{slug}': { get: { summary: 'Get channel details and recommended channels', tags: ['Catalog'] } },
    '/channels/{slug}/stream': { get: { summary: 'Authorize and retrieve HLS/MPEG-DASH stream URL', tags: ['Streaming'], security: [{ BearerAuth: [] }] } },
    '/channels/{slug}/report': { post: { summary: 'Report a streaming or playback issue', tags: ['Streaming'] } },
    '/content': { get: { summary: 'List match replays and sports highlights', tags: ['Content'] } },
    '/content/{slug}/stream': { get: { summary: 'Authorize replay or highlight stream playback', tags: ['Content'], security: [{ BearerAuth: [] }] } },
    '/favorites': { get: { summary: 'List user favorite channels', tags: ['User'], security: [{ BearerAuth: [] }] } },
    '/history': { get: { summary: 'Get 30-day viewing history and Continue Watching', tags: ['User'], security: [{ BearerAuth: [] }] } },
    '/comments': {
      get: { summary: 'List approved comments for channel or content', tags: ['Comments'] },
      post: { summary: 'Post a moderated comment', tags: ['Comments'], security: [{ BearerAuth: [] }] },
    },
    '/notifications': { get: { summary: 'List user and broadcast notifications', tags: ['Notifications'], security: [{ BearerAuth: [] }] } },
    '/admin/overview': { get: { summary: 'Administrator dashboard KPIs and audit logs', tags: ['Admin'], security: [{ BearerAuth: [] }] } },
    '/admin/analytics': { get: { summary: 'Detailed streaming, user, and category analytics', tags: ['Admin'], security: [{ BearerAuth: [] }] } },
    '/admin/analytics/export': { get: { summary: 'Export channel analytics as CSV', tags: ['Admin'], security: [{ BearerAuth: [] }] } },
  },
};

docsRouter.get('/openapi.json', (_req, res) => {
  res.json(openApiSpec);
});

docsRouter.get('/', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>CSPORTS API Documentation</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0B111E; color: #E2E8F0; margin: 0; padding: 2rem; line-height: 1.6; }
    .wrap { max-width: 960px; margin: 0 auto; }
    h1 { color: #10B981; margin-bottom: 0.25rem; }
    .ep { border: 1px solid #1E293B; border-radius: 10px; padding: 0.9rem 1.2rem; margin: 0.75rem 0; background: #111827; display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
    .method { font-weight: 700; font-size: 0.75rem; padding: 0.2rem 0.55rem; border-radius: 6px; background: #064E3B; color: #34D399; text-transform: uppercase; }
    code { color: #93C5FD; font-size: 0.9rem; }
    a { color: #10B981; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>CSPORTS OpenAPI 3.0 Reference</h1>
    <p>Download raw specification: <a href="/api/docs/openapi.json">/api/docs/openapi.json</a></p>
    ${Object.entries(openApiSpec.paths)
      .map(([path, methods]) =>
        Object.entries(methods)
          .map(
            ([m, info]) =>
              `<div class="ep"><div><span class="method">${m}</span> <code>/api${path}</code></div><div>${(info as { summary: string }).summary}</div></div>`,
          )
          .join(''),
      )
      .join('')}
  </div>
</body>
</html>`);
});
