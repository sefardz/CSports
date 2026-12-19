import { sql } from 'drizzle-orm';
import { db } from './index.ts';

let schemaPromise: Promise<void> | null = null;

/**
 * Repeatable, non-destructive PostgreSQL schema bootstrap for both fresh deployments
 * and existing Supabase databases. Creates any missing tables, columns, or indexes
 * without dropping or altering existing user records.
 */
export async function ensureSchema(force = false): Promise<string[]> {
  if (schemaPromise && !force) {
    await schemaPromise;
    return [];
  }

  const createdActions: string[] = [];

  const run = async () => {
    const ddlStatements: Array<{ label: string; query: ReturnType<typeof sql> }> = [
      {
        label: 'users',
        query: sql`CREATE TABLE IF NOT EXISTS "users" (
          "id" serial PRIMARY KEY NOT NULL,
          "uid" text NOT NULL UNIQUE,
          "email" text,
          "phone" text,
          "password_hash" text,
          "full_name" text NOT NULL,
          "avatar_url" text,
          "role" text DEFAULT 'user' NOT NULL,
          "status" text DEFAULT 'active' NOT NULL,
          "email_verified" boolean DEFAULT false NOT NULL,
          "verification_code" text,
          "reset_code" text,
          "reset_expires_at" timestamp,
          "preferred_lang" text DEFAULT 'ar' NOT NULL,
          "preferred_theme" text DEFAULT 'dark' NOT NULL,
          "country" text DEFAULT 'SA' NOT NULL,
          "can_comment" boolean DEFAULT true NOT NULL,
          "is_private" boolean DEFAULT true NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL,
          "updated_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      { label: 'users_email_idx', query: sql`CREATE INDEX IF NOT EXISTS "users_email_idx" ON "users" ("email")` },
      { label: 'users_role_status_idx', query: sql`CREATE INDEX IF NOT EXISTS "users_role_status_idx" ON "users" ("role", "status")` },
      {
        label: 'user_sessions',
        query: sql`CREATE TABLE IF NOT EXISTS "user_sessions" (
          "id" serial PRIMARY KEY NOT NULL,
          "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "token_hash" text NOT NULL UNIQUE,
          "device_name" text NOT NULL,
          "device_type" text DEFAULT 'web' NOT NULL,
          "ip_address" text,
          "user_agent" text,
          "is_revoked" boolean DEFAULT false NOT NULL,
          "last_active_at" timestamp DEFAULT now() NOT NULL,
          "expires_at" timestamp NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      { label: 'user_sessions_user_idx', query: sql`CREATE INDEX IF NOT EXISTS "user_sessions_user_idx" ON "user_sessions" ("user_id")` },
      {
        label: 'categories',
        query: sql`CREATE TABLE IF NOT EXISTS "categories" (
          "id" serial PRIMARY KEY NOT NULL,
          "slug" text NOT NULL UNIQUE,
          "name_en" text NOT NULL,
          "name_ar" text NOT NULL,
          "description_en" text NOT NULL,
          "description_ar" text NOT NULL,
          "image_url" text NOT NULL,
          "sort_order" integer DEFAULT 0 NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      {
        label: 'channels',
        query: sql`CREATE TABLE IF NOT EXISTS "channels" (
          "id" serial PRIMARY KEY NOT NULL,
          "slug" text NOT NULL UNIQUE,
          "name_en" text NOT NULL,
          "name_ar" text NOT NULL,
          "description_en" text NOT NULL,
          "description_ar" text NOT NULL,
          "logo_url" text NOT NULL,
          "thumbnail_url" text NOT NULL,
          "category_id" integer NOT NULL REFERENCES "categories"("id") ON DELETE RESTRICT,
          "country" text NOT NULL,
          "language" text DEFAULT 'ar' NOT NULL,
          "stream_url" text NOT NULL,
          "stream_format" text DEFAULT 'hls' NOT NULL,
          "drm_type" text DEFAULT 'none' NOT NULL,
          "drm_license_url" text,
          "quality_label" text DEFAULT '1080p HD' NOT NULL,
          "is_live" boolean DEFAULT true NOT NULL,
          "is_active" boolean DEFAULT true NOT NULL,
          "is_featured" boolean DEFAULT false NOT NULL,
          "view_count" integer DEFAULT 0 NOT NULL,
          "stream_health" text DEFAULT 'healthy' NOT NULL,
          "source_provider" text DEFAULT 'Authorized Sports Feed' NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL,
          "updated_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      { label: 'channels_category_idx', query: sql`CREATE INDEX IF NOT EXISTS "channels_category_idx" ON "channels" ("category_id")` },
      { label: 'channels_live_active_idx', query: sql`CREATE INDEX IF NOT EXISTS "channels_live_active_idx" ON "channels" ("is_live", "is_active")` },
      { label: 'channels_views_idx', query: sql`CREATE INDEX IF NOT EXISTS "channels_views_idx" ON "channels" ("view_count")` },
      {
        label: 'media_content',
        query: sql`CREATE TABLE IF NOT EXISTS "media_content" (
          "id" serial PRIMARY KEY NOT NULL,
          "slug" text NOT NULL UNIQUE,
          "channel_id" integer REFERENCES "channels"("id") ON DELETE SET NULL,
          "category_id" integer NOT NULL REFERENCES "categories"("id") ON DELETE RESTRICT,
          "content_type" text NOT NULL,
          "title_en" text NOT NULL,
          "title_ar" text NOT NULL,
          "description_en" text NOT NULL,
          "description_ar" text NOT NULL,
          "thumbnail_url" text NOT NULL,
          "stream_url" text NOT NULL,
          "stream_format" text DEFAULT 'hls' NOT NULL,
          "duration_seconds" integer DEFAULT 600 NOT NULL,
          "quality_label" text DEFAULT '1080p HD' NOT NULL,
          "is_featured" boolean DEFAULT false NOT NULL,
          "is_active" boolean DEFAULT true NOT NULL,
          "view_count" integer DEFAULT 0 NOT NULL,
          "published_at" timestamp DEFAULT now() NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      { label: 'media_content_type_idx', query: sql`CREATE INDEX IF NOT EXISTS "media_content_type_idx" ON "media_content" ("content_type", "is_active")` },
      { label: 'media_content_category_idx', query: sql`CREATE INDEX IF NOT EXISTS "media_content_category_idx" ON "media_content" ("category_id")` },
      {
        label: 'favorites',
        query: sql`CREATE TABLE IF NOT EXISTS "favorites" (
          "id" serial PRIMARY KEY NOT NULL,
          "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "channel_id" integer NOT NULL REFERENCES "channels"("id") ON DELETE CASCADE,
          "created_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      { label: 'favorites_user_channel_uq', query: sql`CREATE UNIQUE INDEX IF NOT EXISTS "favorites_user_channel_uq" ON "favorites" ("user_id", "channel_id")` },
      {
        label: 'viewing_history',
        query: sql`CREATE TABLE IF NOT EXISTS "viewing_history" (
          "id" serial PRIMARY KEY NOT NULL,
          "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "channel_id" integer REFERENCES "channels"("id") ON DELETE CASCADE,
          "content_id" integer REFERENCES "media_content"("id") ON DELETE CASCADE,
          "progress_seconds" integer DEFAULT 0 NOT NULL,
          "duration_seconds" integer DEFAULT 0 NOT NULL,
          "watched_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      { label: 'viewing_history_user_watched_idx', query: sql`CREATE INDEX IF NOT EXISTS "viewing_history_user_watched_idx" ON "viewing_history" ("user_id", "watched_at")` },
      {
        label: 'comments',
        query: sql`CREATE TABLE IF NOT EXISTS "comments" (
          "id" serial PRIMARY KEY NOT NULL,
          "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
          "channel_id" integer REFERENCES "channels"("id") ON DELETE CASCADE,
          "content_id" integer REFERENCES "media_content"("id") ON DELETE CASCADE,
          "body" text NOT NULL,
          "status" text DEFAULT 'approved' NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      { label: 'comments_channel_status_idx', query: sql`CREATE INDEX IF NOT EXISTS "comments_channel_status_idx" ON "comments" ("channel_id", "status")` },
      { label: 'comments_content_status_idx', query: sql`CREATE INDEX IF NOT EXISTS "comments_content_status_idx" ON "comments" ("content_id", "status")` },
      {
        label: 'notifications',
        query: sql`CREATE TABLE IF NOT EXISTS "notifications" (
          "id" serial PRIMARY KEY NOT NULL,
          "user_id" integer REFERENCES "users"("id") ON DELETE CASCADE,
          "type" text DEFAULT 'platform' NOT NULL,
          "title_en" text NOT NULL,
          "title_ar" text NOT NULL,
          "message_en" text NOT NULL,
          "message_ar" text NOT NULL,
          "is_read" boolean DEFAULT false NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      { label: 'notifications_user_idx', query: sql`CREATE INDEX IF NOT EXISTS "notifications_user_idx" ON "notifications" ("user_id", "created_at")` },
      {
        label: 'advertisements',
        query: sql`CREATE TABLE IF NOT EXISTS "advertisements" (
          "id" serial PRIMARY KEY NOT NULL,
          "title_en" text NOT NULL,
          "title_ar" text NOT NULL,
          "placement" text DEFAULT 'sidebar_card' NOT NULL,
          "image_url" text NOT NULL,
          "target_url" text NOT NULL,
          "provider_name" text NOT NULL,
          "is_enabled" boolean DEFAULT false NOT NULL,
          "impressions" integer DEFAULT 0 NOT NULL,
          "clicks" integer DEFAULT 0 NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      {
        label: 'stream_reports',
        query: sql`CREATE TABLE IF NOT EXISTS "stream_reports" (
          "id" serial PRIMARY KEY NOT NULL,
          "user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
          "channel_id" integer NOT NULL REFERENCES "channels"("id") ON DELETE CASCADE,
          "issue_type" text NOT NULL,
          "details" text NOT NULL,
          "status" text DEFAULT 'open' NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      { label: 'stream_reports_channel_idx', query: sql`CREATE INDEX IF NOT EXISTS "stream_reports_channel_idx" ON "stream_reports" ("channel_id", "status")` },
      {
        label: 'contact_messages',
        query: sql`CREATE TABLE IF NOT EXISTS "contact_messages" (
          "id" serial PRIMARY KEY NOT NULL,
          "name" text NOT NULL,
          "email" text NOT NULL,
          "subject" text NOT NULL,
          "message" text NOT NULL,
          "status" text DEFAULT 'new' NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      {
        label: 'platform_settings',
        query: sql`CREATE TABLE IF NOT EXISTS "platform_settings" (
          "id" serial PRIMARY KEY NOT NULL,
          "key" text NOT NULL UNIQUE,
          "value" text NOT NULL,
          "updated_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      {
        label: 'admin_audit_logs',
        query: sql`CREATE TABLE IF NOT EXISTS "admin_audit_logs" (
          "id" serial PRIMARY KEY NOT NULL,
          "admin_user_id" integer REFERENCES "users"("id") ON DELETE SET NULL,
          "action" text NOT NULL,
          "target_type" text NOT NULL,
          "target_id" text,
          "details" text NOT NULL,
          "created_at" timestamp DEFAULT now() NOT NULL
        )`,
      },
      { label: 'admin_audit_logs_created_idx', query: sql`CREATE INDEX IF NOT EXISTS "admin_audit_logs_created_idx" ON "admin_audit_logs" ("created_at")` },
      {
        label: 'users_auth_columns',
        query: sql`ALTER TABLE "users"
          ADD COLUMN IF NOT EXISTS "password_updated_at" timestamp,
          ADD COLUMN IF NOT EXISTS "last_login_at" timestamp,
          ADD COLUMN IF NOT EXISTS "verification_expires_at" timestamp`,
      },
      {
        label: 'user_sessions_expires_idx',
        query: sql`CREATE INDEX IF NOT EXISTS "user_sessions_expires_idx" ON "user_sessions" ("expires_at")`,
      },
    ];

    const existingTablesRes = await db.execute(
      sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
    );
    const existingTables = new Set(
      (existingTablesRes.rows as Array<{ tablename?: string }>).map((r) => String(r.tablename || '')),
    );

    const existingIndexesRes = await db.execute(
      sql`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const existingIndexes = new Set(
      (existingIndexesRes.rows as Array<{ indexname?: string }>).map((r) => String(r.indexname || '')),
    );

    const existingUserColsRes = existingTables.has('users')
      ? await db.execute(
          sql`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users'`,
        )
      : { rows: [] };
    const existingUserCols = new Set(
      (existingUserColsRes.rows as Array<{ column_name?: string }>).map((r) => String(r.column_name || '')),
    );

    const isMissing = (label: string): boolean => {
      if (label === 'users_auth_columns') {
        return (
          !existingUserCols.has('password_updated_at') ||
          !existingUserCols.has('last_login_at') ||
          !existingUserCols.has('verification_expires_at')
        );
      }
      if (label.endsWith('_idx') || label.endsWith('_uq')) {
        return !existingIndexes.has(label);
      }
      return !existingTables.has(label);
    };

    for (const stmt of ddlStatements) {
      if (!isMissing(stmt.label)) continue;
      try {
        await db.execute(stmt.query);
        createdActions.push(stmt.label);
      } catch (err) {
        const pgErr = err as { code?: string; cause?: { code?: string } };
        const code = pgErr?.code || pgErr?.cause?.code;
        if (code === '42501' && stmt.label.endsWith('_idx')) {
          console.warn(`Skipping optional index "${stmt.label}" (insufficient DDL privileges on runtime DB role).`);
          continue;
        }
        throw err;
      }
    }
  };

  schemaPromise = run().catch((err) => {
    schemaPromise = null;
    throw err;
  });

  await schemaPromise;
  return createdActions;
}
