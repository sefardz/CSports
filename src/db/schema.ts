import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email'),
    phone: text('phone'),
    passwordHash: text('password_hash'),
    fullName: text('full_name').notNull(),
    avatarUrl: text('avatar_url'),
    role: text('role').notNull().default('user'), // 'admin' | 'user'
    status: text('status').notNull().default('active'), // 'active' | 'suspended' | 'deletion_requested'
    emailVerified: boolean('email_verified').notNull().default(false),
    verificationCode: text('verification_code'),
    resetCode: text('reset_code'),
    resetExpiresAt: timestamp('reset_expires_at'),
    preferredLang: text('preferred_lang').notNull().default('ar'), // 'ar' | 'en'
    preferredTheme: text('preferred_theme').notNull().default('dark'), // 'dark' | 'light'
    country: text('country').notNull().default('SA'),
    canComment: boolean('can_comment').notNull().default(true),
    isPrivate: boolean('is_private').notNull().default(true),
    passwordUpdatedAt: timestamp('password_updated_at'),
    lastLoginAt: timestamp('last_login_at'),
    verificationExpiresAt: timestamp('verification_expires_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_email_idx').on(table.email),
    index('users_role_status_idx').on(table.role, table.status),
  ],
);

export const userSessions = pgTable(
  'user_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    deviceName: text('device_name').notNull(),
    deviceType: text('device_type').notNull().default('web'),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    isRevoked: boolean('is_revoked').notNull().default(false),
    lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('user_sessions_user_idx').on(table.userId)],
);

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameAr: text('name_ar').notNull(),
  descriptionEn: text('description_en').notNull(),
  descriptionAr: text('description_ar').notNull(),
  imageUrl: text('image_url').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const channels = pgTable(
  'channels',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameAr: text('name_ar').notNull(),
    descriptionEn: text('description_en').notNull(),
    descriptionAr: text('description_ar').notNull(),
    logoUrl: text('logo_url').notNull(),
    thumbnailUrl: text('thumbnail_url').notNull(),
    categoryId: integer('category_id')
      .references(() => categories.id, { onDelete: 'restrict' })
      .notNull(),
    country: text('country').notNull(),
    language: text('language').notNull().default('ar'), // 'ar' | 'en' | 'multi'
    streamUrl: text('stream_url').notNull(),
    streamFormat: text('stream_format').notNull().default('hls'), // 'hls' | 'dash' | 'mp4'
    drmType: text('drm_type').notNull().default('none'), // 'none' | 'widevine' | 'clearkey'
    drmLicenseUrl: text('drm_license_url'),
    qualityLabel: text('quality_label').notNull().default('1080p HD'),
    isLive: boolean('is_live').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    isFeatured: boolean('is_featured').notNull().default(false),
    viewCount: integer('view_count').notNull().default(0),
    streamHealth: text('stream_health').notNull().default('healthy'), // 'healthy' | 'degraded' | 'offline'
    sourceProvider: text('source_provider').notNull().default('Authorized Sports Feed'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('channels_category_idx').on(table.categoryId),
    index('channels_live_active_idx').on(table.isLive, table.isActive),
    index('channels_views_idx').on(table.viewCount),
  ],
);

export const mediaContent = pgTable(
  'media_content',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    channelId: integer('channel_id').references(() => channels.id, { onDelete: 'set null' }),
    categoryId: integer('category_id')
      .references(() => categories.id, { onDelete: 'restrict' })
      .notNull(),
    contentType: text('content_type').notNull(), // 'replay' | 'highlight'
    titleEn: text('title_en').notNull(),
    titleAr: text('title_ar').notNull(),
    descriptionEn: text('description_en').notNull(),
    descriptionAr: text('description_ar').notNull(),
    thumbnailUrl: text('thumbnail_url').notNull(),
    streamUrl: text('stream_url').notNull(),
    streamFormat: text('stream_format').notNull().default('hls'),
    durationSeconds: integer('duration_seconds').notNull().default(600),
    qualityLabel: text('quality_label').notNull().default('1080p HD'),
    isFeatured: boolean('is_featured').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    viewCount: integer('view_count').notNull().default(0),
    publishedAt: timestamp('published_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('media_content_type_idx').on(table.contentType, table.isActive),
    index('media_content_category_idx').on(table.categoryId),
  ],
);

export const favorites = pgTable(
  'favorites',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    channelId: integer('channel_id')
      .references(() => channels.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('favorites_user_channel_uq').on(table.userId, table.channelId)],
);

export const viewingHistory = pgTable(
  'viewing_history',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    channelId: integer('channel_id').references(() => channels.id, { onDelete: 'cascade' }),
    contentId: integer('content_id').references(() => mediaContent.id, { onDelete: 'cascade' }),
    progressSeconds: integer('progress_seconds').notNull().default(0),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    watchedAt: timestamp('watched_at').defaultNow().notNull(),
  },
  (table) => [index('viewing_history_user_watched_idx').on(table.userId, table.watchedAt)],
);

export const comments = pgTable(
  'comments',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    channelId: integer('channel_id').references(() => channels.id, { onDelete: 'cascade' }),
    contentId: integer('content_id').references(() => mediaContent.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    status: text('status').notNull().default('approved'), // 'pending' | 'approved' | 'rejected'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('comments_channel_status_idx').on(table.channelId, table.status),
    index('comments_content_status_idx').on(table.contentId, table.status),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull().default('platform'), // 'security' | 'channel' | 'platform'
    titleEn: text('title_en').notNull(),
    titleAr: text('title_ar').notNull(),
    messageEn: text('message_en').notNull(),
    messageAr: text('message_ar').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_idx').on(table.userId, table.createdAt)],
);

export const advertisements = pgTable('advertisements', {
  id: serial('id').primaryKey(),
  titleEn: text('title_en').notNull(),
  titleAr: text('title_ar').notNull(),
  placement: text('placement').notNull().default('sidebar_card'), // 'hero_banner' | 'player_preroll' | 'sidebar_card'
  imageUrl: text('image_url').notNull(),
  targetUrl: text('target_url').notNull(),
  providerName: text('provider_name').notNull(),
  isEnabled: boolean('is_enabled').notNull().default(false),
  impressions: integer('impressions').notNull().default(0),
  clicks: integer('clicks').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const streamReports = pgTable(
  'stream_reports',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    channelId: integer('channel_id')
      .references(() => channels.id, { onDelete: 'cascade' })
      .notNull(),
    issueType: text('issue_type').notNull(),
    details: text('details').notNull(),
    status: text('status').notNull().default('open'), // 'open' | 'resolved'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('stream_reports_channel_idx').on(table.channelId, table.status)],
);

export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('new'), // 'new' | 'reviewed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const platformSettings = pgTable('platform_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const adminAuditLogs = pgTable(
  'admin_audit_logs',
  {
    id: serial('id').primaryKey(),
    adminUserId: integer('admin_user_id')
      .references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    details: text('details').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('admin_audit_logs_created_idx').on(table.createdAt)],
);

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(userSessions),
  favorites: many(favorites),
  viewingHistory: many(viewingHistory),
  comments: many(comments),
  notifications: many(notifications),
}));

export const categoriesRelations = relations(categories, ({ many }) => ({
  channels: many(channels),
  mediaContent: many(mediaContent),
}));

export const channelsRelations = relations(channels, ({ one, many }) => ({
  category: one(categories, {
    fields: [channels.categoryId],
    references: [categories.id],
  }),
  favorites: many(favorites),
  comments: many(comments),
}));

export const mediaContentRelations = relations(mediaContent, ({ one, many }) => ({
  category: one(categories, {
    fields: [mediaContent.categoryId],
    references: [categories.id],
  }),
  channel: one(channels, {
    fields: [mediaContent.channelId],
    references: [channels.id],
  }),
  comments: many(comments),
}));
