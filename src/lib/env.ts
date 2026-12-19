import { getMaskedDatabaseSummary } from '../db/index.ts';
import { isEmailDeliveryConfigured } from './mailer.ts';
import { isSessionSecretConfigured } from './security.ts';

export interface ServerConfigSummary {
  nodeEnv: string;
  isProd: boolean;
  host: string;
  port: number;
  appUrl: string | null;
  corsAllowedOrigins: string[];
  cookieSecure: 'auto' | 'true' | 'false';
  dbConfigured: boolean;
  dbSource: 'DATABASE_URL' | 'SQL_ENV' | 'none';
  sessionSecretConfigured: boolean;
  installTokenConfigured: boolean;
  emailDeliveryConfigured: boolean;
  redisConfigured: boolean;
  warnings: string[];
}

export function getEnvList(key: string): string[] {
  return (process.env[key] || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function getServerConfig(): ServerConfigSummary {
  const nodeEnv = (process.env['NODE_ENV'] || 'development').trim();
  const isProd = nodeEnv === 'production';
  const host = (process.env['HOST'] || '0.0.0.0').trim() || '0.0.0.0';

  const rawPort = Number(process.env['PORT']);
  const port = Number.isFinite(rawPort) && rawPort > 0 && rawPort <= 65535 ? Math.floor(rawPort) : 3000;

  const rawAppUrl = (process.env['APP_URL'] || '').trim().replace(/\/+$/, '');
  const appUrl = rawAppUrl && /^https?:\/\//i.test(rawAppUrl) ? rawAppUrl : null;
  const corsAllowedOrigins = getEnvList('CORS_ALLOWED_ORIGINS');

  const rawCookie = (process.env['COOKIE_SECURE'] || 'auto').trim().toLowerCase();
  const cookieSecure: 'auto' | 'true' | 'false' =
    rawCookie === 'true' || rawCookie === '1'
      ? 'true'
      : rawCookie === 'false' || rawCookie === '0'
        ? 'false'
        : 'auto';

  const dbSummary = getMaskedDatabaseSummary();
  const sessionSecretConfigured = isSessionSecretConfigured();
  const installTokenConfigured = Boolean((process.env['INSTALL_TOKEN'] || '').trim());
  const emailDeliveryConfigured = isEmailDeliveryConfigured();
  const redisConfigured = Boolean((process.env['REDIS_URL'] || '').trim());

  const warnings: string[] = [];

  if (!dbSummary.configured) {
    warnings.push(
      'DATABASE_URL is not set yet. Complete connection configuration via your hosting dashboard or /install.',
    );
  }
  if (isProd && !sessionSecretConfigured) {
    warnings.push(
      'SESSION_SECRET is missing or shorter than 32 characters. Sessions will reset on server restarts until set.',
    );
  }
  if (isProd && !appUrl) {
    warnings.push(
      'APP_URL is not configured. Set APP_URL to your public HTTPS origin (e.g. https://sports.example.com).',
    );
  }
  if (rawAppUrl && !appUrl) {
    warnings.push('APP_URL must start with http:// or https://.');
  }
  if ((process.env['RESEND_API_KEY'] || '').trim() && !(process.env['EMAIL_FROM'] || '').trim()) {
    warnings.push('RESEND_API_KEY is set without EMAIL_FROM. Outbound email delivery will remain disabled.');
  }

  return {
    nodeEnv,
    isProd,
    host,
    port,
    appUrl,
    corsAllowedOrigins,
    cookieSecure,
    dbConfigured: dbSummary.configured,
    dbSource: dbSummary.source,
    sessionSecretConfigured,
    installTokenConfigured,
    emailDeliveryConfigured,
    redisConfigured,
    warnings,
  };
}

export function logStartupConfigReport(config: ServerConfigSummary): void {
  console.log(
    `CSPORTS runtime: mode=${config.nodeEnv} host=${config.host} port=${config.port} db=${config.dbSource} cache=${config.redisConfigured ? 'redis' : 'memory'} email=${config.emailDeliveryConfigured ? 'configured' : 'optional-unset'}`,
  );
  for (const warning of config.warnings) {
    console.warn(`[config] ${warning}`);
  }
}
