import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  advertisements,
  categories,
  channels,
  comments,
  contactMessages,
  mediaContent,
  platformSettings,
  streamReports,
  users,
} from '../db/schema.ts';
import { ensureSeeded } from '../db/seed.ts';
import { appCache } from '../lib/cache.ts';
import { sanitizePlainText } from '../lib/security.ts';
import { broadcastWsEvent } from '../lib/ws-hub.ts';
import { type AuthRequest, optionalAuth, requireAuth } from '../middleware/auth.ts';

export const publicRouter = Router();

publicRouter.get('/categories', async (_req, res) => {
  try {
    await ensureSeeded();
    const cached = await appCache.getAsync<unknown>('categories:all');
    if (cached) {
      res.json({ categories: cached });
      return;
    }

    const cats = await db.select().from(categories).orderBy(asc(categories.sortOrder));
    const counts = await db
      .select({
        categoryId: channels.categoryId,
        total: sql<number>`count(*)::int`,
        liveCount: sql<number>`sum(case when ${channels.isLive} and ${channels.isActive} then 1 else 0 end)::int`,
      })
      .from(channels)
      .where(eq(channels.isActive, true))
      .groupBy(channels.categoryId);

    const countMap = new Map(counts.map((c) => [c.categoryId, c]));
    const enriched = cats.map((cat) => ({
      ...cat,
      channelCount: countMap.get(cat.id)?.total ?? 0,
      liveCount: countMap.get(cat.id)?.liveCount ?? 0,
    }));

    await appCache.setAsync('categories:all', enriched, 60);
    res.json({ categories: enriched });
  } catch (error) {
    console.error('Categories fetch error:', error);
    res.status(500).json({ error: 'Failed to load sports categories' });
  }
});

publicRouter.get('/channels', async (req, res) => {
  try {
    await ensureSeeded();
    const q = String(req.query.q || '').trim();
    const categorySlug = String(req.query.category || '').trim();
    const language = String(req.query.language || '').trim();
    const status = String(req.query.status || '').trim(); // 'live' | 'all' | 'offline'
    const quality = String(req.query.quality || '').trim();
    const sort = String(req.query.sort || 'most_watched').trim();
    const featured = req.query.featured === 'true';
    const limit = Math.min(Math.max(Number(req.query.limit) || 12, 1), 60);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    const conditions = [eq(channels.isActive, true)];

    if (categorySlug && categorySlug !== 'all') {
      const catRow = await db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.slug, categorySlug))
        .limit(1);
      if (catRow.length > 0) {
        conditions.push(eq(channels.categoryId, catRow[0].id));
      } else {
        res.json({ channels: [], total: 0, hasMore: false });
        return;
      }
    }

    if (language && language !== 'all') {
      conditions.push(eq(channels.language, language));
    }

    if (status === 'live') {
      conditions.push(eq(channels.isLive, true));
    } else if (status === 'offline') {
      conditions.push(eq(channels.isLive, false));
    }

    if (quality && quality !== 'all') {
      conditions.push(eq(channels.qualityLabel, quality));
    }

    if (featured) {
      conditions.push(eq(channels.isFeatured, true));
    }

    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(channels.nameEn, pattern),
          ilike(channels.nameAr, pattern),
          ilike(channels.country, pattern),
          ilike(channels.descriptionEn, pattern),
          ilike(channels.descriptionAr, pattern),
          ilike(categories.nameEn, pattern),
          ilike(categories.nameAr, pattern),
        )!,
      );
    }

    const orderByClause =
      sort === 'recent'
        ? [desc(channels.createdAt)]
        : sort === 'alphabetical'
          ? [asc(channels.nameEn)]
          : sort === 'live_first'
            ? [desc(channels.isLive), desc(channels.viewCount)]
            : [desc(channels.viewCount)];

    const whereExpr = and(...conditions);

    const rows = await db
      .select({
        id: channels.id,
        slug: channels.slug,
        nameEn: channels.nameEn,
        nameAr: channels.nameAr,
        descriptionEn: channels.descriptionEn,
        descriptionAr: channels.descriptionAr,
        logoUrl: channels.logoUrl,
        thumbnailUrl: channels.thumbnailUrl,
        categoryId: channels.categoryId,
        categorySlug: categories.slug,
        categoryNameEn: categories.nameEn,
        categoryNameAr: categories.nameAr,
        country: channels.country,
        language: channels.language,
        streamFormat: channels.streamFormat,
        qualityLabel: channels.qualityLabel,
        isLive: channels.isLive,
        isFeatured: channels.isFeatured,
        viewCount: channels.viewCount,
        streamHealth: channels.streamHealth,
        sourceProvider: channels.sourceProvider,
        createdAt: channels.createdAt,
      })
      .from(channels)
      .innerJoin(categories, eq(channels.categoryId, categories.id))
      .where(whereExpr)
      .orderBy(...orderByClause)
      .limit(limit)
      .offset(offset);

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(channels)
      .innerJoin(categories, eq(channels.categoryId, categories.id))
      .where(whereExpr);

    res.json({
      channels: rows,
      total,
      hasMore: offset + rows.length < total,
    });
  } catch (error) {
    console.error('Channels query error:', error);
    res.status(500).json({ error: 'Failed to load channels' });
  }
});

publicRouter.get('/channels/:slug', optionalAuth, async (req, res) => {
  try {
    await ensureSeeded();
    const slug = String(req.params.slug || '').trim();
    const rows = await db
      .select({
        id: channels.id,
        slug: channels.slug,
        nameEn: channels.nameEn,
        nameAr: channels.nameAr,
        descriptionEn: channels.descriptionEn,
        descriptionAr: channels.descriptionAr,
        logoUrl: channels.logoUrl,
        thumbnailUrl: channels.thumbnailUrl,
        categoryId: channels.categoryId,
        categorySlug: categories.slug,
        categoryNameEn: categories.nameEn,
        categoryNameAr: categories.nameAr,
        country: channels.country,
        language: channels.language,
        streamFormat: channels.streamFormat,
        drmType: channels.drmType,
        qualityLabel: channels.qualityLabel,
        isLive: channels.isLive,
        isActive: channels.isActive,
        isFeatured: channels.isFeatured,
        viewCount: channels.viewCount,
        streamHealth: channels.streamHealth,
        sourceProvider: channels.sourceProvider,
      })
      .from(channels)
      .innerJoin(categories, eq(channels.categoryId, categories.id))
      .where(and(eq(channels.slug, slug), eq(channels.isActive, true)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Channel not found' });
      return;
    }

    const channel = rows[0];
    const recommended = await db
      .select({
        id: channels.id,
        slug: channels.slug,
        nameEn: channels.nameEn,
        nameAr: channels.nameAr,
        logoUrl: channels.logoUrl,
        thumbnailUrl: channels.thumbnailUrl,
        categoryNameEn: categories.nameEn,
        categoryNameAr: categories.nameAr,
        qualityLabel: channels.qualityLabel,
        isLive: channels.isLive,
        viewCount: channels.viewCount,
        country: channels.country,
        language: channels.language,
        streamFormat: channels.streamFormat,
      })
      .from(channels)
      .innerJoin(categories, eq(channels.categoryId, categories.id))
      .where(and(eq(channels.isActive, true), sql`${channels.id} != ${channel.id}`))
      .orderBy(desc(sql`case when ${channels.categoryId} = ${channel.categoryId} then 1 else 0 end`), desc(channels.viewCount))
      .limit(8);

    res.json({ channel, recommended });
  } catch (error) {
    console.error('Channel detail error:', error);
    res.status(500).json({ error: 'Failed to load channel details' });
  }
});

// Protected Streaming Endpoint: enforces mandatory registration & email verification policy
publicRouter.get('/channels/:slug/stream', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const user = req.authUser!;

    const settingsRows = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, 'require_email_verification'))
      .limit(1);
    const requireVerification = settingsRows[0]?.value !== 'false';

    if (requireVerification && !user.emailVerified) {
      res.status(403).json({
        error: 'Email verification is required before streaming live channels.',
        code: 'EMAIL_VERIFICATION_REQUIRED',
      });
      return;
    }

    const slug = String(req.params.slug || '').trim();
    const rows = await db
      .select()
      .from(channels)
      .where(and(eq(channels.slug, slug), eq(channels.isActive, true)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Channel not found or inactive' });
      return;
    }

    const ch = rows[0];
    if (!ch.isLive || ch.streamHealth === 'offline') {
      res.status(503).json({
        error: 'This channel broadcast is currently offline.',
        code: 'STREAM_OFFLINE',
      });
      return;
    }

    // Increment channel view count
    await db
      .update(channels)
      .set({ viewCount: sql`${channels.viewCount} + 1` })
      .where(eq(channels.id, ch.id));

    res.json({
      streamUrl: ch.streamUrl,
      streamFormat: ch.streamFormat,
      drmType: ch.drmType,
      drmLicenseUrl: ch.drmLicenseUrl,
      qualityLabel: ch.qualityLabel,
    });
  } catch (error) {
    console.error('Stream authorization error:', error);
    res.status(500).json({ error: 'Unable to authorize stream playback' });
  }
});

publicRouter.get('/content', async (req, res) => {
  try {
    await ensureSeeded();
    const type = String(req.query.type || 'all').trim(); // 'replay' | 'highlight' | 'all'
    const categorySlug = String(req.query.category || '').trim();
    const q = String(req.query.q || '').trim();
    const limit = Math.min(Math.max(Number(req.query.limit) || 12, 1), 40);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    const conditions = [eq(mediaContent.isActive, true)];
    if (type === 'replay' || type === 'highlight') {
      conditions.push(eq(mediaContent.contentType, type));
    }
    if (categorySlug && categorySlug !== 'all') {
      const cat = await db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.slug, categorySlug))
        .limit(1);
      if (cat.length > 0) conditions.push(eq(mediaContent.categoryId, cat[0].id));
    }
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(
        or(
          ilike(mediaContent.titleEn, pattern),
          ilike(mediaContent.titleAr, pattern),
          ilike(mediaContent.descriptionEn, pattern),
        )!,
      );
    }

    const whereExpr = and(...conditions);
    const items = await db
      .select({
        id: mediaContent.id,
        slug: mediaContent.slug,
        channelId: mediaContent.channelId,
        categoryId: mediaContent.categoryId,
        categorySlug: categories.slug,
        categoryNameEn: categories.nameEn,
        categoryNameAr: categories.nameAr,
        contentType: mediaContent.contentType,
        titleEn: mediaContent.titleEn,
        titleAr: mediaContent.titleAr,
        descriptionEn: mediaContent.descriptionEn,
        descriptionAr: mediaContent.descriptionAr,
        thumbnailUrl: mediaContent.thumbnailUrl,
        streamFormat: mediaContent.streamFormat,
        durationSeconds: mediaContent.durationSeconds,
        qualityLabel: mediaContent.qualityLabel,
        isFeatured: mediaContent.isFeatured,
        viewCount: mediaContent.viewCount,
        publishedAt: mediaContent.publishedAt,
      })
      .from(mediaContent)
      .innerJoin(categories, eq(mediaContent.categoryId, categories.id))
      .where(whereExpr)
      .orderBy(desc(mediaContent.publishedAt))
      .limit(limit)
      .offset(offset);

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(mediaContent)
      .where(whereExpr);

    res.json({ items, total, hasMore: offset + items.length < total });
  } catch (error) {
    console.error('Content fetch error:', error);
    res.status(500).json({ error: 'Failed to load replays and highlights' });
  }
});

publicRouter.get('/content/:slug/stream', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const user = req.authUser!;

    const settingsRows = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, 'require_email_verification'))
      .limit(1);
    const requireVerification = settingsRows[0]?.value !== 'false';

    if (requireVerification && !user.emailVerified) {
      res.status(403).json({
        error: 'Email verification is required before watching replays or highlights.',
        code: 'EMAIL_VERIFICATION_REQUIRED',
      });
      return;
    }

    const slug = String(req.params.slug || '').trim();
    const rows = await db
      .select({
        item: mediaContent,
        categoryNameEn: categories.nameEn,
        categoryNameAr: categories.nameAr,
      })
      .from(mediaContent)
      .innerJoin(categories, eq(mediaContent.categoryId, categories.id))
      .where(and(eq(mediaContent.slug, slug), eq(mediaContent.isActive, true)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Media item not found' });
      return;
    }

    const { item, categoryNameEn, categoryNameAr } = rows[0];
    await db
      .update(mediaContent)
      .set({ viewCount: sql`${mediaContent.viewCount} + 1` })
      .where(eq(mediaContent.id, item.id));

    res.json({
      content: { ...item, categoryNameEn, categoryNameAr },
    });
  } catch (error) {
    console.error('Content stream error:', error);
    res.status(500).json({ error: 'Failed to load media stream' });
  }
});

publicRouter.get('/comments', async (req, res) => {
  try {
    await ensureSeeded();
    const channelId = req.query.channelId ? Number(req.query.channelId) : null;
    const contentId = req.query.contentId ? Number(req.query.contentId) : null;

    if (!channelId && !contentId) {
      res.json({ comments: [] });
      return;
    }

    const targetFilter = channelId
      ? eq(comments.channelId, channelId)
      : eq(comments.contentId, contentId!);

    const rows = await db
      .select({
        id: comments.id,
        body: comments.body,
        status: comments.status,
        createdAt: comments.createdAt,
        authorName: users.fullName,
        authorAvatar: users.avatarUrl,
        authorRole: users.role,
      })
      .from(comments)
      .innerJoin(users, eq(comments.userId, users.id))
      .where(and(targetFilter, eq(comments.status, 'approved')))
      .orderBy(desc(comments.createdAt))
      .limit(50);

    res.json({ comments: rows });
  } catch (error) {
    console.error('Comments fetch error:', error);
    res.status(500).json({ error: 'Failed to load comments' });
  }
});

const commentSchema = z.object({
  channelId: z.number().int().positive().optional(),
  contentId: z.number().int().positive().optional(),
  body: z.string().min(2).max(600),
});

publicRouter.post('/comments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    if (!user.canComment) {
      res.status(403).json({ error: 'Your commenting privileges are currently suspended.' });
      return;
    }

    const parsed = commentSchema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.channelId && !parsed.data.contentId)) {
      res.status(400).json({ error: 'Comment text and channel or content target are required' });
      return;
    }

    const autoApproveSetting = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.key, 'comment_auto_approve'))
      .limit(1);
    const status = autoApproveSetting[0]?.value === 'false' ? 'pending' : 'approved';

    const cleanBody = sanitizePlainText(parsed.data.body);
    if (!cleanBody) {
      res.status(400).json({ error: 'Comment cannot be empty' });
      return;
    }

    const [created] = await db
      .insert(comments)
      .values({
        userId: user.id,
        channelId: parsed.data.channelId ?? null,
        contentId: parsed.data.contentId ?? null,
        body: cleanBody,
        status,
      })
      .returning();

    const payload = {
      id: created.id,
      channelId: created.channelId,
      contentId: created.contentId,
      body: created.body,
      status: created.status,
      createdAt: created.createdAt,
      authorName: user.fullName,
      authorAvatar: user.avatarUrl,
      authorRole: user.role,
    };

    if (status === 'approved') {
      broadcastWsEvent({ type: 'comment:created', data: payload });
    }

    res.status(201).json({ comment: payload });
  } catch (error) {
    console.error('Create comment error:', error);
    res.status(500).json({ error: 'Failed to post comment' });
  }
});

const reportSchema = z.object({
  issueType: z.string().min(2).max(60),
  details: z.string().min(4).max(600),
});

publicRouter.post('/channels/:slug/report', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = reportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please select an issue type and describe the problem' });
      return;
    }

    const chRows = await db
      .select({ id: channels.id })
      .from(channels)
      .where(eq(channels.slug, String(req.params.slug)))
      .limit(1);

    if (chRows.length === 0) {
      res.status(404).json({ error: 'Channel not found' });
      return;
    }

    const [report] = await db
      .insert(streamReports)
      .values({
        userId: req.authUser?.id ?? null,
        channelId: chRows[0].id,
        issueType: sanitizePlainText(parsed.data.issueType),
        details: sanitizePlainText(parsed.data.details),
        status: 'open',
      })
      .returning();

    broadcastWsEvent({
      type: 'admin:activity',
      data: { kind: 'stream_report', channelId: chRows[0].id, reportId: report.id },
    });

    res.status(201).json({ report });
  } catch (error) {
    console.error('Stream report error:', error);
    res.status(500).json({ error: 'Failed to submit stream report' });
  }
});

const contactSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email().max(160),
  subject: z.string().min(2).max(140),
  message: z.string().min(10).max(2000),
});

publicRouter.post('/contact', async (req, res) => {
  try {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please fill out all contact fields accurately' });
      return;
    }

    const [created] = await db
      .insert(contactMessages)
      .values({
        name: sanitizePlainText(parsed.data.name),
        email: parsed.data.email.trim().toLowerCase(),
        subject: sanitizePlainText(parsed.data.subject),
        message: sanitizePlainText(parsed.data.message),
      })
      .returning();

    res.status(201).json({ id: created.id, ok: true });
  } catch (error) {
    console.error('Contact form error:', error);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

publicRouter.get('/public/config', async (_req, res) => {
  try {
    await ensureSeeded();
    const settings = await db.select().from(platformSettings);
    const map = new Map(settings.map((s) => [s.key, s.value]));
    const adsEnabled = map.get('ads_enabled') === 'true';

    let activeAds: (typeof advertisements.$inferSelect)[] = [];
    if (adsEnabled) {
      activeAds = await db
        .select()
        .from(advertisements)
        .where(eq(advertisements.isEnabled, true));
    }

    res.json({
      adsEnabled,
      requireEmailVerification: map.get('require_email_verification') !== 'false',
      ads: activeAds,
    });
  } catch (error) {
    console.error('Public config error:', error);
    res.status(500).json({ error: 'Failed to load platform configuration' });
  }
});

publicRouter.post('/ads/:id/click', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (Number.isInteger(id) && id > 0) {
      await db
        .update(advertisements)
        .set({ clicks: sql`${advertisements.clicks} + 1` })
        .where(eq(advertisements.id, id));
    }
    res.json({ ok: true });
  } catch {
    res.json({ ok: false });
  }
});
