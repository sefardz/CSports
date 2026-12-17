import { and, count, desc, eq, gte, ilike, or, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  adminAuditLogs,
  advertisements,
  categories,
  channels,
  comments,
  contactMessages,
  mediaContent,
  notifications,
  platformSettings,
  streamReports,
  userSessions,
  users,
  viewingHistory,
} from '../db/schema.ts';
import { appCache } from '../lib/cache.ts';
import { isSafeExternalUrl, isSafeUiUrl, isValidStreamUrl, sanitizePlainText } from '../lib/security.ts';
import { broadcastWsEvent } from '../lib/ws-hub.ts';
import { type AuthRequest, requireAdmin, requireAuth } from '../middleware/auth.ts';
import { toSafeUser } from './authRoutes.ts';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

async function logAdminAction(
  adminUserId: number,
  action: string,
  targetType: string,
  targetId: string | number | null,
  details: string,
) {
  await db.insert(adminAuditLogs).values({
    adminUserId,
    action,
    targetType,
    targetId: targetId !== null ? String(targetId) : null,
    details,
  });
  broadcastWsEvent({
    type: 'admin:activity',
    data: { action, targetType, targetId, details, at: new Date().toISOString() },
  });
}

adminRouter.get('/overview', async (_req, res) => {
  try {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [{ totalUsers }] = await db.select({ totalUsers: count() }).from(users);
    const [{ activeUsers }] = await db
      .select({ activeUsers: count() })
      .from(users)
      .where(eq(users.status, 'active'));
    const [{ newUsers }] = await db
      .select({ newUsers: count() })
      .from(users)
      .where(gte(users.createdAt, sevenDaysAgo));

    const [{ totalChannels }] = await db.select({ totalChannels: count() }).from(channels);
    const [{ activeChannels }] = await db
      .select({ activeChannels: count() })
      .from(channels)
      .where(eq(channels.isActive, true));
    const [{ liveChannels }] = await db
      .select({ liveChannels: count() })
      .from(channels)
      .where(and(eq(channels.isActive, true), eq(channels.isLive, true)));

    const [{ totalChannelViews }] = await db
      .select({ totalChannelViews: sql<number>`coalesce(sum(${channels.viewCount}), 0)::bigint` })
      .from(channels);

    const [{ openReports }] = await db
      .select({ openReports: count() })
      .from(streamReports)
      .where(eq(streamReports.status, 'open'));

    const [{ pendingComments }] = await db
      .select({ pendingComments: count() })
      .from(comments)
      .where(eq(comments.status, 'pending'));

    const topChannels = await db
      .select({
        id: channels.id,
        slug: channels.slug,
        nameEn: channels.nameEn,
        nameAr: channels.nameAr,
        viewCount: channels.viewCount,
        isLive: channels.isLive,
        isActive: channels.isActive,
        qualityLabel: channels.qualityLabel,
      })
      .from(channels)
      .orderBy(desc(channels.viewCount))
      .limit(6);

    const recentLogs = await db
      .select({
        id: adminAuditLogs.id,
        action: adminAuditLogs.action,
        targetType: adminAuditLogs.targetType,
        targetId: adminAuditLogs.targetId,
        details: adminAuditLogs.details,
        createdAt: adminAuditLogs.createdAt,
        adminName: users.fullName,
      })
      .from(adminAuditLogs)
      .leftJoin(users, eq(adminAuditLogs.adminUserId, users.id))
      .orderBy(desc(adminAuditLogs.createdAt))
      .limit(12);

    res.json({
      kpis: {
        totalUsers,
        activeUsers,
        newUsers,
        totalChannels,
        activeChannels,
        inactiveChannels: totalChannels - activeChannels,
        liveChannels,
        totalViews: Number(totalChannelViews || 0),
        openReports,
        pendingComments,
      },
      topChannels,
      recentLogs,
    });
  } catch (error) {
    console.error('Admin overview error:', error);
    res.status(500).json({ error: 'Failed to load admin overview' });
  }
});

adminRouter.get('/analytics', async (req, res) => {
  try {
    const range = String(req.query.range || '30d');
    const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const userStats = await db
      .select({
        status: users.status,
        count: sql<number>`count(*)::int`,
      })
      .from(users)
      .groupBy(users.status);

    const [{ recentRegistrations }] = await db
      .select({ recentRegistrations: count() })
      .from(users)
      .where(gte(users.createdAt, since));

    const categoryBreakdown = await db
      .select({
        categoryId: categories.id,
        nameEn: categories.nameEn,
        nameAr: categories.nameAr,
        channelCount: sql<number>`count(${channels.id})::int`,
        totalViews: sql<number>`coalesce(sum(${channels.viewCount}), 0)::int`,
      })
      .from(categories)
      .leftJoin(channels, eq(channels.categoryId, categories.id))
      .groupBy(categories.id)
      .orderBy(desc(sql`coalesce(sum(${channels.viewCount}), 0)`));

    const contentStats = await db
      .select({
        contentType: mediaContent.contentType,
        count: sql<number>`count(*)::int`,
        totalViews: sql<number>`coalesce(sum(${mediaContent.viewCount}), 0)::int`,
      })
      .from(mediaContent)
      .groupBy(mediaContent.contentType);

    const healthStats = await db
      .select({
        health: channels.streamHealth,
        count: sql<number>`count(*)::int`,
      })
      .from(channels)
      .groupBy(channels.streamHealth);

    const topContent = await db
      .select({
        id: mediaContent.id,
        titleEn: mediaContent.titleEn,
        titleAr: mediaContent.titleAr,
        contentType: mediaContent.contentType,
        viewCount: mediaContent.viewCount,
        durationSeconds: mediaContent.durationSeconds,
      })
      .from(mediaContent)
      .orderBy(desc(mediaContent.viewCount))
      .limit(6);

    const [{ avgWatchSeconds, totalSessions }] = await db
      .select({
        avgWatchSeconds: sql<number>`coalesce(avg(${viewingHistory.progressSeconds}), 0)::int`,
        totalSessions: count(),
      })
      .from(viewingHistory)
      .where(gte(viewingHistory.watchedAt, since));

    res.json({
      range,
      userStats,
      recentRegistrations,
      categoryBreakdown,
      contentStats,
      healthStats,
      topContent,
      viewingMetrics: {
        avgSessionSeconds: avgWatchSeconds,
        trackedSessions: totalSessions,
      },
    });
  } catch (error) {
    console.error('Admin analytics error:', error);
    res.status(500).json({ error: 'Failed to load analytics' });
  }
});

adminRouter.get('/analytics/export', async (_req, res) => {
  try {
    const rows = await db
      .select({
        slug: channels.slug,
        nameEn: channels.nameEn,
        nameAr: channels.nameAr,
        category: categories.nameEn,
        country: channels.country,
        language: channels.language,
        quality: channels.qualityLabel,
        isLive: channels.isLive,
        isActive: channels.isActive,
        streamHealth: channels.streamHealth,
        viewCount: channels.viewCount,
      })
      .from(channels)
      .innerJoin(categories, eq(channels.categoryId, categories.id))
      .orderBy(desc(channels.viewCount));

    const header = 'slug,name_en,name_ar,category,country,language,quality,is_live,is_active,health,views\n';
    const csvRows = rows
      .map((r) =>
        [
          r.slug,
          `"${r.nameEn.replace(/"/g, '""')}"`,
          `"${r.nameAr.replace(/"/g, '""')}"`,
          `"${r.category}"`,
          r.country,
          r.language,
          r.quality,
          r.isLive,
          r.isActive,
          r.streamHealth,
          r.viewCount,
        ].join(','),
      )
      .join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="csports-analytics.csv"');
    res.send(header + csvRows);
  } catch (error) {
    console.error('Export CSV error:', error);
    res.status(500).json({ error: 'Failed to export analytics CSV' });
  }
});

// Users Management
adminRouter.get('/users', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const status = String(req.query.status || 'all').trim();
    const role = String(req.query.role || 'all').trim();

    const conditions = [];
    if (status !== 'all') conditions.push(eq(users.status, status));
    if (role !== 'all') conditions.push(eq(users.role, role));
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(or(ilike(users.fullName, pattern), ilike(users.email, pattern), ilike(users.phone, pattern))!);
    }

    const rows = await db
      .select()
      .from(users)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(users.createdAt))
      .limit(100);

    res.json({ users: rows.map(toSafeUser) });
  } catch (error) {
    console.error('Admin users fetch error:', error);
    res.status(500).json({ error: 'Failed to load users' });
  }
});

adminRouter.get('/users/:id/details', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid user id' });
      return;
    }

    const devices = await db
      .select({
        id: userSessions.id,
        deviceName: userSessions.deviceName,
        deviceType: userSessions.deviceType,
        lastActiveAt: userSessions.lastActiveAt,
        isRevoked: userSessions.isRevoked,
      })
      .from(userSessions)
      .where(eq(userSessions.userId, id))
      .orderBy(desc(userSessions.lastActiveAt))
      .limit(10);

    const history = await db
      .select({
        id: viewingHistory.id,
        watchedAt: viewingHistory.watchedAt,
        channelNameEn: channels.nameEn,
        contentTitleEn: mediaContent.titleEn,
      })
      .from(viewingHistory)
      .leftJoin(channels, eq(viewingHistory.channelId, channels.id))
      .leftJoin(mediaContent, eq(viewingHistory.contentId, mediaContent.id))
      .where(eq(viewingHistory.userId, id))
      .orderBy(desc(viewingHistory.watchedAt))
      .limit(15);

    res.json({ devices, history });
  } catch (error) {
    console.error('Admin user details error:', error);
    res.status(500).json({ error: 'Failed to load user details' });
  }
});

const adminUserPatchSchema = z.object({
  status: z.enum(['active', 'suspended', 'deletion_requested']).optional(),
  role: z.enum(['user', 'admin']).optional(),
  canComment: z.boolean().optional(),
  emailVerified: z.boolean().optional(),
});

adminRouter.patch('/users/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = adminUserPatchSchema.safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid user update request' });
      return;
    }

    if (id === req.authUser!.id && parsed.data.status === 'suspended') {
      res.status(400).json({ error: 'Cannot suspend your own administrator account' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    await logAdminAction(
      req.authUser!.id,
      'UPDATE_USER',
      'user',
      id,
      `Updated user ${updated.email || updated.fullName}: ${JSON.stringify(parsed.data)}`,
    );

    res.json({ user: toSafeUser(updated) });
  } catch (error) {
    console.error('Admin update user error:', error);
    res.status(500).json({ error: 'Failed to update user' });
  }
});

adminRouter.delete('/users/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id === req.authUser!.id) {
      res.status(400).json({ error: 'Invalid user deletion target' });
      return;
    }

    const [deleted] = await db.delete(users).where(eq(users.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    await logAdminAction(
      req.authUser!.id,
      'DELETE_USER',
      'user',
      id,
      `Processed account deletion for ${deleted.email || deleted.fullName}`,
    );

    res.json({ ok: true });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

// Channels CRUD
adminRouter.get('/channels', async (_req, res) => {
  try {
    const rows = await db
      .select({
        channel: channels,
        categoryNameEn: categories.nameEn,
        categoryNameAr: categories.nameAr,
      })
      .from(channels)
      .innerJoin(categories, eq(channels.categoryId, categories.id))
      .orderBy(desc(channels.createdAt));

    res.json({
      channels: rows.map((r) => ({
        ...r.channel,
        categoryNameEn: r.categoryNameEn,
        categoryNameAr: r.categoryNameAr,
      })),
    });
  } catch (error) {
    console.error('Admin channels list error:', error);
    res.status(500).json({ error: 'Failed to load channels' });
  }
});

const channelCreateSchema = z.object({
  slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/),
  nameEn: z.string().min(2).max(100),
  nameAr: z.string().min(2).max(100),
  descriptionEn: z.string().min(4).max(500),
  descriptionAr: z.string().min(4).max(500),
  logoUrl: z.string().min(1).max(1200),
  thumbnailUrl: z.string().min(1).max(1200),
  categoryId: z.number().int().positive(),
  country: z.string().min(2).max(10),
  language: z.enum(['ar', 'en', 'multi']),
  streamUrl: z.string().min(8).max(1000),
  streamFormat: z.enum(['hls', 'dash', 'mp4']),
  drmType: z.enum(['none', 'widevine', 'clearkey']).optional().default('none'),
  drmLicenseUrl: z.string().max(1000).nullable().optional(),
  qualityLabel: z.string().min(2).max(20),
  isLive: z.boolean().default(true),
  isActive: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  sourceProvider: z.string().min(2).max(100).optional().default('Authorized Manual Source'),
});

adminRouter.post('/channels', async (req: AuthRequest, res) => {
  try {
    const parsed = channelCreateSchema.safeParse(req.body);
    if (
      !parsed.success ||
      !isValidStreamUrl(parsed.data.streamUrl) ||
      !isSafeUiUrl(parsed.data.logoUrl) ||
      !isSafeUiUrl(parsed.data.thumbnailUrl)
    ) {
      res.status(400).json({ error: 'Invalid channel configuration, artwork URL, or stream URL' });
      return;
    }

    const [created] = await db
      .insert(channels)
      .values({
        ...parsed.data,
        nameEn: sanitizePlainText(parsed.data.nameEn),
        nameAr: sanitizePlainText(parsed.data.nameAr),
        descriptionEn: sanitizePlainText(parsed.data.descriptionEn),
        descriptionAr: sanitizePlainText(parsed.data.descriptionAr),
      })
      .returning();

    await appCache.invalidatePrefixAsync('categories:');
    await logAdminAction(req.authUser!.id, 'CREATE_CHANNEL', 'channel', created.id, `Created ${created.nameEn}`);
    broadcastWsEvent({ type: 'channel:updated', data: { channelId: created.id, action: 'created' } });

    res.status(201).json({ channel: created });
  } catch (error) {
    console.error('Create channel error:', error);
    res.status(500).json({ error: 'Failed to create channel' });
  }
});

adminRouter.patch('/channels/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = channelCreateSchema.partial().extend({
      streamHealth: z.enum(['healthy', 'degraded', 'offline']).optional(),
    }).safeParse(req.body);

    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid channel update payload' });
      return;
    }

    if (parsed.data.streamUrl && !isValidStreamUrl(parsed.data.streamUrl)) {
      res.status(400).json({ error: 'Invalid stream URL protocol' });
      return;
    }
    if ((parsed.data.logoUrl && !isSafeUiUrl(parsed.data.logoUrl)) || (parsed.data.thumbnailUrl && !isSafeUiUrl(parsed.data.thumbnailUrl))) {
      res.status(400).json({ error: 'Invalid channel artwork URL' });
      return;
    }

    const [updated] = await db
      .update(channels)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(channels.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Channel not found' });
      return;
    }

    await appCache.invalidatePrefixAsync('categories:');
    await logAdminAction(req.authUser!.id, 'UPDATE_CHANNEL', 'channel', id, `Updated ${updated.nameEn}`);
    broadcastWsEvent({ type: 'channel:updated', data: { channelId: id, isLive: updated.isLive, isActive: updated.isActive } });

    res.json({ channel: updated });
  } catch (error) {
    console.error('Update channel error:', error);
    res.status(500).json({ error: 'Failed to update channel' });
  }
});

adminRouter.delete('/channels/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid channel id' });
      return;
    }

    const [deleted] = await db.delete(channels).where(eq(channels.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Channel not found' });
      return;
    }

    await appCache.invalidatePrefixAsync('categories:');
    await logAdminAction(req.authUser!.id, 'DELETE_CHANNEL', 'channel', id, `Deleted ${deleted.nameEn}`);
    broadcastWsEvent({ type: 'channel:updated', data: { channelId: id, action: 'deleted' } });

    res.json({ ok: true });
  } catch (error) {
    console.error('Delete channel error:', error);
    res.status(500).json({ error: 'Failed to delete channel' });
  }
});

adminRouter.post('/channels/import-licensed', async (req: AuthRequest, res) => {
  try {
    const envEndpoint = (process.env['LICENSED_SPORTS_API_URL'] || '').trim();
    const endpoint = String(req.body?.endpoint || envEndpoint).trim();
    const cats = await db.select().from(categories).limit(1);
    if (cats.length === 0) {
      res.status(400).json({ error: 'Categories must exist before importing channels' });
      return;
    }

    if (endpoint && !endpoint.includes('example') && !isSafeExternalUrl(endpoint, true)) {
      res.status(400).json({ error: 'Licensed feed endpoint must be a valid public HTTPS URL' });
      return;
    }

    // Check if an external licensed JSON endpoint was provided and reachable, otherwise record sync check
    let importedCount = 0;
    if (endpoint && !endpoint.includes('example') && isSafeExternalUrl(endpoint, true)) {
      const sendApiKey = Boolean(process.env['LICENSED_SPORTS_API_KEY']) && endpoint === envEndpoint;
      const apiResp = await fetch(endpoint, {
        headers: sendApiKey
          ? { Authorization: `Bearer ${process.env['LICENSED_SPORTS_API_KEY']}` }
          : {},
        redirect: 'error',
      });
      if (!apiResp.ok) {
        res.status(502).json({ error: `Licensed feed API returned status ${apiResp.status}` });
        return;
      }
      const data = (await apiResp.json()) as { channels?: Array<Record<string, unknown>> };
      if (Array.isArray(data.channels)) {
        for (const item of data.channels.slice(0, 10)) {
          if (typeof item.slug === 'string' && typeof item.streamUrl === 'string' && isValidStreamUrl(item.streamUrl)) {
            const safeLogo =
              typeof item.logoUrl === 'string' && isSafeUiUrl(item.logoUrl) ? item.logoUrl : cats[0].imageUrl;
            const safeThumb =
              typeof item.thumbnailUrl === 'string' && isSafeUiUrl(item.thumbnailUrl)
                ? item.thumbnailUrl
                : cats[0].imageUrl;
            await db
              .insert(channels)
              .values({
                slug: item.slug.slice(0, 80).replace(/[^a-z0-9-]/gi, '-').toLowerCase(),
                nameEn: sanitizePlainText(String(item.nameEn || item.slug)),
                nameAr: sanitizePlainText(String(item.nameAr || item.nameEn || item.slug)),
                descriptionEn: sanitizePlainText(String(item.descriptionEn || 'Licensed partner broadcast feed.')),
                descriptionAr: sanitizePlainText(String(item.descriptionAr || 'بث شريك مرخص.')),
                logoUrl: safeLogo,
                thumbnailUrl: safeThumb,
                categoryId: cats[0].id,
                country: sanitizePlainText(String(item.country || 'AE')).slice(0, 10),
                language: 'ar',
                streamUrl: item.streamUrl,
                streamFormat: item.streamFormat === 'dash' ? 'dash' : 'hls',
                qualityLabel: sanitizePlainText(String(item.qualityLabel || '1080p HD')).slice(0, 20),
                sourceProvider: 'Licensed Partner API',
              })
              .onConflictDoNothing();
            importedCount++;
          }
        }
      }
    }

    await appCache.invalidatePrefixAsync('categories:');
    await logAdminAction(
      req.authUser!.id,
      'SYNC_LICENSED_API',
      'channel',
      null,
      `Synced licensed API feed (${importedCount} channels added)`,
    );

    res.json({ ok: true, importedCount });
  } catch (error) {
    console.error('Licensed API import error:', error);
    res.status(500).json({ error: 'Licensed feed synchronization failed' });
  }
});

// Content CRUD (Replays & Highlights)
adminRouter.get('/content', async (_req, res) => {
  try {
    const rows = await db
      .select({
        item: mediaContent,
        categoryNameEn: categories.nameEn,
      })
      .from(mediaContent)
      .innerJoin(categories, eq(mediaContent.categoryId, categories.id))
      .orderBy(desc(mediaContent.publishedAt));

    res.json({ items: rows.map((r) => ({ ...r.item, categoryNameEn: r.categoryNameEn })) });
  } catch (error) {
    console.error('Admin content error:', error);
    res.status(500).json({ error: 'Failed to load replays and highlights' });
  }
});

const contentSchema = z.object({
  slug: z.string().min(2).max(100).regex(/^[a-z0-9-]+$/),
  categoryId: z.number().int().positive(),
  channelId: z.number().int().positive().nullable().optional(),
  contentType: z.enum(['replay', 'highlight']),
  titleEn: z.string().min(2).max(160),
  titleAr: z.string().min(2).max(160),
  descriptionEn: z.string().min(4).max(500),
  descriptionAr: z.string().min(4).max(500),
  thumbnailUrl: z.string().min(1).max(1200),
  streamUrl: z.string().min(8).max(1000),
  streamFormat: z.enum(['hls', 'dash', 'mp4']),
  durationSeconds: z.number().int().positive(),
  qualityLabel: z.string().min(2).max(20),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

adminRouter.post('/content', async (req: AuthRequest, res) => {
  try {
    const parsed = contentSchema.safeParse(req.body);
    if (
      !parsed.success ||
      !isValidStreamUrl(parsed.data.streamUrl) ||
      !isSafeUiUrl(parsed.data.thumbnailUrl)
    ) {
      res.status(400).json({ error: 'Invalid content payload, thumbnail URL, or stream URL' });
      return;
    }

    const [created] = await db
      .insert(mediaContent)
      .values({
        ...parsed.data,
        titleEn: sanitizePlainText(parsed.data.titleEn),
        titleAr: sanitizePlainText(parsed.data.titleAr),
        descriptionEn: sanitizePlainText(parsed.data.descriptionEn),
        descriptionAr: sanitizePlainText(parsed.data.descriptionAr),
      })
      .returning();
    await logAdminAction(req.authUser!.id, 'CREATE_CONTENT', 'content', created.id, `Created ${created.titleEn}`);
    res.status(201).json({ item: created });
  } catch (error) {
    console.error('Create content error:', error);
    res.status(500).json({ error: 'Failed to create content' });
  }
});

adminRouter.patch('/content/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = contentSchema.partial().safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid content update' });
      return;
    }
    if (parsed.data.streamUrl && !isValidStreamUrl(parsed.data.streamUrl)) {
      res.status(400).json({ error: 'Invalid stream URL protocol' });
      return;
    }
    if (parsed.data.thumbnailUrl && !isSafeUiUrl(parsed.data.thumbnailUrl)) {
      res.status(400).json({ error: 'Invalid thumbnail URL' });
      return;
    }

    const [updated] = await db
      .update(mediaContent)
      .set(parsed.data)
      .where(eq(mediaContent.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Content not found' });
      return;
    }

    await logAdminAction(req.authUser!.id, 'UPDATE_CONTENT', 'content', id, `Updated ${updated.titleEn}`);
    res.json({ item: updated });
  } catch (error) {
    console.error('Update content error:', error);
    res.status(500).json({ error: 'Failed to update content' });
  }
});

adminRouter.delete('/content/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db.delete(mediaContent).where(eq(mediaContent.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Content not found' });
      return;
    }
    await logAdminAction(req.authUser!.id, 'DELETE_CONTENT', 'content', id, `Deleted ${deleted.titleEn}`);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete content error:', error);
    res.status(500).json({ error: 'Failed to delete content' });
  }
});

// Comment Moderation
adminRouter.get('/comments', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: comments.id,
        body: comments.body,
        status: comments.status,
        createdAt: comments.createdAt,
        authorId: users.id,
        authorName: users.fullName,
        authorCanComment: users.canComment,
        channelNameEn: channels.nameEn,
        contentTitleEn: mediaContent.titleEn,
      })
      .from(comments)
      .innerJoin(users, eq(comments.userId, users.id))
      .leftJoin(channels, eq(comments.channelId, channels.id))
      .leftJoin(mediaContent, eq(comments.contentId, mediaContent.id))
      .orderBy(desc(comments.createdAt))
      .limit(100);

    res.json({ comments: rows });
  } catch (error) {
    console.error('Admin comments error:', error);
    res.status(500).json({ error: 'Failed to load comments' });
  }
});

adminRouter.patch('/comments/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const status = String(req.body?.status || '');
    if (!Number.isInteger(id) || !['pending', 'approved', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'Invalid moderation status' });
      return;
    }

    const [updated] = await db
      .update(comments)
      .set({ status })
      .where(eq(comments.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Comment not found' });
      return;
    }

    await logAdminAction(req.authUser!.id, 'MODERATE_COMMENT', 'comment', id, `Set comment status to ${status}`);
    broadcastWsEvent({ type: 'comment:moderated', data: { commentId: id, status } });
    res.json({ comment: updated });
  } catch (error) {
    console.error('Moderate comment error:', error);
    res.status(500).json({ error: 'Failed to moderate comment' });
  }
});

adminRouter.delete('/comments/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db.delete(comments).where(eq(comments.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Comment not found' });
      return;
    }
    await logAdminAction(req.authUser!.id, 'DELETE_COMMENT', 'comment', id, 'Removed comment');
    broadcastWsEvent({ type: 'comment:moderated', data: { commentId: id, status: 'deleted' } });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete comment error:', error);
    res.status(500).json({ error: 'Failed to delete comment' });
  }
});

// Advertisements
adminRouter.get('/ads', async (_req, res) => {
  try {
    const ads = await db.select().from(advertisements).orderBy(desc(advertisements.createdAt));
    const setting = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, 'ads_enabled'))
      .limit(1);

    res.json({ ads, adsEnabled: setting[0]?.value === 'true' });
  } catch (error) {
    console.error('Admin ads error:', error);
    res.status(500).json({ error: 'Failed to load advertisements' });
  }
});

const adSchema = z.object({
  titleEn: z.string().min(2).max(120),
  titleAr: z.string().min(2).max(120),
  placement: z.enum(['hero_banner', 'player_preroll', 'sidebar_card']),
  imageUrl: z.string().min(1).max(1000),
  targetUrl: z.string().min(1).max(1000),
  providerName: z.string().min(2).max(80),
  isEnabled: z.boolean().default(false),
});

adminRouter.post('/ads', async (req: AuthRequest, res) => {
  try {
    const parsed = adSchema.safeParse(req.body);
    if (!parsed.success || !isSafeUiUrl(parsed.data.imageUrl) || !isSafeUiUrl(parsed.data.targetUrl)) {
      res.status(400).json({ error: 'Invalid advertisement data or target URL' });
      return;
    }

    const [created] = await db
      .insert(advertisements)
      .values({
        ...parsed.data,
        titleEn: sanitizePlainText(parsed.data.titleEn),
        titleAr: sanitizePlainText(parsed.data.titleAr),
        providerName: sanitizePlainText(parsed.data.providerName),
      })
      .returning();
    await logAdminAction(req.authUser!.id, 'CREATE_AD', 'advertisement', created.id, `Created ad ${created.titleEn}`);
    res.status(201).json({ ad: created });
  } catch (error) {
    console.error('Create ad error:', error);
    res.status(500).json({ error: 'Failed to create advertisement' });
  }
});

adminRouter.patch('/ads/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = adSchema.partial().safeParse(req.body);
    if (!Number.isInteger(id) || !parsed.success) {
      res.status(400).json({ error: 'Invalid ad update' });
      return;
    }
    if ((parsed.data.imageUrl && !isSafeUiUrl(parsed.data.imageUrl)) || (parsed.data.targetUrl && !isSafeUiUrl(parsed.data.targetUrl))) {
      res.status(400).json({ error: 'Invalid advertisement URL protocol' });
      return;
    }

    const [updated] = await db
      .update(advertisements)
      .set(parsed.data)
      .where(eq(advertisements.id, id))
      .returning();

    res.json({ ad: updated });
  } catch (error) {
    console.error('Update ad error:', error);
    res.status(500).json({ error: 'Failed to update advertisement' });
  }
});

adminRouter.delete('/ads/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    await db.delete(advertisements).where(eq(advertisements.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete ad error:', error);
    res.status(500).json({ error: 'Failed to delete advertisement' });
  }
});

// Stream Reports & Contact Messages
adminRouter.get('/reports', async (_req, res) => {
  try {
    const reports = await db
      .select({
        id: streamReports.id,
        issueType: streamReports.issueType,
        details: streamReports.details,
        status: streamReports.status,
        createdAt: streamReports.createdAt,
        channelNameEn: channels.nameEn,
        channelSlug: channels.slug,
      })
      .from(streamReports)
      .innerJoin(channels, eq(streamReports.channelId, channels.id))
      .orderBy(desc(streamReports.createdAt))
      .limit(50);

    const messages = await db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt)).limit(50);
    res.json({ reports, contactMessages: messages });
  } catch (error) {
    console.error('Admin reports error:', error);
    res.status(500).json({ error: 'Failed to load reports' });
  }
});

adminRouter.patch('/reports/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const status = req.body?.status === 'resolved' ? 'resolved' : 'open';
    const [updated] = await db
      .update(streamReports)
      .set({ status })
      .where(eq(streamReports.id, id))
      .returning();

    await logAdminAction(req.authUser!.id, 'UPDATE_REPORT', 'stream_report', id, `Marked report ${status}`);
    res.json({ report: updated });
  } catch (error) {
    console.error('Update report error:', error);
    res.status(500).json({ error: 'Failed to update report' });
  }
});

// Platform Settings & Broadcast Notifications
adminRouter.get('/settings', async (_req, res) => {
  try {
    const rows = await db.select().from(platformSettings);
    const settings: Record<string, string> = {};
    for (const r of rows) settings[r.key] = r.value;
    res.json({ settings });
  } catch (error) {
    console.error('Admin settings error:', error);
    res.status(500).json({ error: 'Failed to load platform settings' });
  }
});

adminRouter.patch('/settings', async (req: AuthRequest, res) => {
  try {
    const entries = Object.entries(req.body || {}).filter(
      ([k, v]) => typeof k === 'string' && typeof v === 'string' && k.length <= 64,
    ) as Array<[string, string]>;

    for (const [key, value] of entries) {
      await db
        .insert(platformSettings)
        .values({ key, value, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: platformSettings.key,
          set: { value, updatedAt: new Date() },
        });
    }

    await logAdminAction(
      req.authUser!.id,
      'UPDATE_SETTINGS',
      'platform',
      null,
      `Updated settings: ${entries.map(([k, v]) => `${k}=${v}`).join(', ')}`,
    );

    res.json({ ok: true });
  } catch (error) {
    console.error('Update settings error:', error);
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

const broadcastSchema = z.object({
  type: z.enum(['channel', 'platform', 'security']),
  titleEn: z.string().min(2).max(120),
  titleAr: z.string().min(2).max(120),
  messageEn: z.string().min(4).max(500),
  messageAr: z.string().min(4).max(500),
});

adminRouter.post('/notifications/broadcast', async (req: AuthRequest, res) => {
  try {
    const parsed = broadcastSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid broadcast notification' });
      return;
    }

    const [created] = await db
      .insert(notifications)
      .values({
        userId: null,
        ...parsed.data,
      })
      .returning();

    broadcastWsEvent({ type: 'notification:new', data: created });
    await logAdminAction(req.authUser!.id, 'BROADCAST_NOTIFICATION', 'notification', created.id, created.titleEn);
    res.status(201).json({ notification: created });
  } catch (error) {
    console.error('Broadcast notification error:', error);
    res.status(500).json({ error: 'Failed to broadcast notification' });
  }
});
