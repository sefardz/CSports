import { and, desc, eq, gte, isNull, lt, or, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  categories,
  channels,
  favorites,
  mediaContent,
  notifications,
  userSessions,
  users,
  viewingHistory,
} from '../db/schema.ts';
import { hashPassword, sanitizePlainText, verifyPassword } from '../lib/security.ts';
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';
import { toSafeUser } from './authRoutes.ts';

export const userRouter = Router();

userRouter.get('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const [{ favCount }] = await db
      .select({ favCount: sql<number>`count(*)::int` })
      .from(favorites)
      .where(eq(favorites.userId, user.id));

    const [{ histCount }] = await db
      .select({ histCount: sql<number>`count(*)::int` })
      .from(viewingHistory)
      .where(eq(viewingHistory.userId, user.id));

    res.json({
      user: toSafeUser(user),
      stats: { favorites: favCount, history: histCount },
    });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

const profilePatchSchema = z.object({
  fullName: z.string().min(2).max(80).optional(),
  country: z.string().min(2).max(4).optional(),
  preferredLang: z.enum(['ar', 'en']).optional(),
  preferredTheme: z.enum(['dark', 'light']).optional(),
  isPrivate: z.boolean().optional(),
  avatarUrl: z.string().max(400).nullable().optional(),
});

userRouter.patch('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = profilePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile update data' });
      return;
    }

    const updates: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (parsed.data.fullName !== undefined) {
      updates.fullName = sanitizePlainText(parsed.data.fullName);
    }
    if (parsed.data.country !== undefined) {
      updates.country = parsed.data.country.toUpperCase();
    }
    if (parsed.data.preferredLang !== undefined) {
      updates.preferredLang = parsed.data.preferredLang;
    }
    if (parsed.data.preferredTheme !== undefined) {
      updates.preferredTheme = parsed.data.preferredTheme;
    }
    if (parsed.data.isPrivate !== undefined) {
      updates.isPrivate = parsed.data.isPrivate;
    }
    if (parsed.data.avatarUrl !== undefined) {
      const av = parsed.data.avatarUrl;
      if (av === null || av === '' || av.startsWith('https://') || av.startsWith('/')) {
        updates.avatarUrl = av || null;
      } else {
        res.status(400).json({ error: 'Invalid avatar URL' });
        return;
      }
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, req.authUser!.id))
      .returning();

    res.json({ user: toSafeUser(updated) });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

const changePasswordSchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8).max(128),
});

userRouter.post('/profile/password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 8 characters' });
      return;
    }

    const user = req.authUser!;
    if (user.passwordHash) {
      if (!parsed.data.currentPassword) {
        res.status(400).json({ error: 'Current password is required' });
        return;
      }
      const valid = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'Current password is incorrect' });
        return;
      }
    }

    const newHash = await hashPassword(parsed.data.newPassword);
    await db
      .update(users)
      .set({ passwordHash: newHash, passwordUpdatedAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await db.insert(notifications).values({
      userId: user.id,
      type: 'security',
      titleEn: 'Password Updated',
      titleAr: 'تم تحديث كلمة المرور',
      messageEn: 'Your account password was changed successfully.',
      messageAr: 'تم تغيير كلمة مرور حسابك بنجاح.',
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

userRouter.get('/profile/devices', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: userSessions.id,
        deviceName: userSessions.deviceName,
        deviceType: userSessions.deviceType,
        ipAddress: userSessions.ipAddress,
        lastActiveAt: userSessions.lastActiveAt,
        createdAt: userSessions.createdAt,
      })
      .from(userSessions)
      .where(and(eq(userSessions.userId, req.authUser!.id), eq(userSessions.isRevoked, false)))
      .orderBy(desc(userSessions.lastActiveAt));

    res.json({
      devices: rows.map((d) => ({
        ...d,
        isCurrent: d.id === req.authSessionId,
      })),
    });
  } catch (error) {
    console.error('Devices fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch registered devices' });
  }
});

userRouter.delete('/profile/devices/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid device id' });
      return;
    }

    await db
      .update(userSessions)
      .set({ isRevoked: true })
      .where(and(eq(userSessions.id, id), eq(userSessions.userId, req.authUser!.id)));

    res.json({ ok: true });
  } catch (error) {
    console.error('Revoke device error:', error);
    res.status(500).json({ error: 'Failed to revoke device session' });
  }
});

userRouter.post('/profile/request-deletion', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [updated] = await db
      .update(users)
      .set({ status: 'deletion_requested', updatedAt: new Date() })
      .where(eq(users.id, req.authUser!.id))
      .returning();

    res.json({ user: toSafeUser(updated) });
  } catch (error) {
    console.error('Deletion request error:', error);
    res.status(500).json({ error: 'Failed to submit deletion request' });
  }
});

// Favorites
userRouter.get('/favorites', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        favoriteId: favorites.id,
        createdAt: favorites.createdAt,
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
        country: channels.country,
        language: channels.language,
        streamFormat: channels.streamFormat,
        viewCount: channels.viewCount,
      })
      .from(favorites)
      .innerJoin(channels, eq(favorites.channelId, channels.id))
      .innerJoin(categories, eq(channels.categoryId, categories.id))
      .where(eq(favorites.userId, req.authUser!.id))
      .orderBy(desc(favorites.createdAt));

    res.json({ favorites: rows });
  } catch (error) {
    console.error('Favorites fetch error:', error);
    res.status(500).json({ error: 'Failed to load favorite channels' });
  }
});

userRouter.post('/favorites/:channelId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.channelId);
    if (!Number.isInteger(channelId)) {
      res.status(400).json({ error: 'Invalid channel id' });
      return;
    }

    await db
      .insert(favorites)
      .values({ userId: req.authUser!.id, channelId })
      .onConflictDoNothing();

    res.status(201).json({ ok: true });
  } catch (error) {
    console.error('Add favorite error:', error);
    res.status(500).json({ error: 'Failed to add favorite' });
  }
});

userRouter.delete('/favorites/:channelId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.channelId);
    if (!Number.isInteger(channelId)) {
      res.status(400).json({ error: 'Invalid channel id' });
      return;
    }

    await db
      .delete(favorites)
      .where(and(eq(favorites.userId, req.authUser!.id), eq(favorites.channelId, channelId)));

    res.json({ ok: true });
  } catch (error) {
    console.error('Remove favorite error:', error);
    res.status(500).json({ error: 'Failed to remove favorite' });
  }
});

// Viewing History (30-day retention & Continue Watching)
userRouter.get('/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    await db
      .delete(viewingHistory)
      .where(and(eq(viewingHistory.userId, req.authUser!.id), lt(viewingHistory.watchedAt, thirtyDaysAgo)));

    const rows = await db
      .select({
        id: viewingHistory.id,
        channelId: viewingHistory.channelId,
        contentId: viewingHistory.contentId,
        progressSeconds: viewingHistory.progressSeconds,
        durationSeconds: viewingHistory.durationSeconds,
        watchedAt: viewingHistory.watchedAt,
        channelSlug: channels.slug,
        channelNameEn: channels.nameEn,
        channelNameAr: channels.nameAr,
        channelLogo: channels.logoUrl,
        channelThumb: channels.thumbnailUrl,
        channelLive: channels.isLive,
        contentSlug: mediaContent.slug,
        contentTitleEn: mediaContent.titleEn,
        contentTitleAr: mediaContent.titleAr,
        contentThumb: mediaContent.thumbnailUrl,
        contentType: mediaContent.contentType,
      })
      .from(viewingHistory)
      .leftJoin(channels, eq(viewingHistory.channelId, channels.id))
      .leftJoin(mediaContent, eq(viewingHistory.contentId, mediaContent.id))
      .where(and(eq(viewingHistory.userId, req.authUser!.id), gte(viewingHistory.watchedAt, thirtyDaysAgo)))
      .orderBy(desc(viewingHistory.watchedAt))
      .limit(50);

    res.json({ history: rows });
  } catch (error) {
    console.error('History fetch error:', error);
    res.status(500).json({ error: 'Failed to load viewing history' });
  }
});

const historyPostSchema = z.object({
  channelId: z.number().int().positive().optional(),
  contentId: z.number().int().positive().optional(),
  progressSeconds: z.number().int().min(0).default(0),
  durationSeconds: z.number().int().min(0).default(0),
});

userRouter.post('/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = historyPostSchema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.channelId && !parsed.data.contentId)) {
      res.status(400).json({ error: 'Channel or content ID required' });
      return;
    }

    const userId = req.authUser!.id;
    const matchExpr = parsed.data.channelId
      ? and(eq(viewingHistory.userId, userId), eq(viewingHistory.channelId, parsed.data.channelId))
      : and(eq(viewingHistory.userId, userId), eq(viewingHistory.contentId, parsed.data.contentId!));

    const existing = await db.select().from(viewingHistory).where(matchExpr).limit(1);

    if (existing.length > 0) {
      await db
        .update(viewingHistory)
        .set({
          progressSeconds: parsed.data.progressSeconds,
          durationSeconds: parsed.data.durationSeconds || existing[0].durationSeconds,
          watchedAt: new Date(),
        })
        .where(eq(viewingHistory.id, existing[0].id));
    } else {
      await db.insert(viewingHistory).values({
        userId,
        channelId: parsed.data.channelId ?? null,
        contentId: parsed.data.contentId ?? null,
        progressSeconds: parsed.data.progressSeconds,
        durationSeconds: parsed.data.durationSeconds,
      });
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('History update error:', error);
    res.status(500).json({ error: 'Failed to update viewing history' });
  }
});

userRouter.delete('/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db.delete(viewingHistory).where(eq(viewingHistory.userId, req.authUser!.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Clear history error:', error);
    res.status(500).json({ error: 'Failed to clear viewing history' });
  }
});

// Notifications
userRouter.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(or(eq(notifications.userId, req.authUser!.id), isNull(notifications.userId)))
      .orderBy(desc(notifications.createdAt))
      .limit(30);

    res.json({ notifications: rows });
  } catch (error) {
    console.error('Notifications fetch error:', error);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

userRouter.patch('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: 'Invalid notification id' });
      return;
    }

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.authUser!.id)));

    res.json({ ok: true });
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ error: 'Failed to update notification' });
  }
});

userRouter.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.authUser!.id));

    res.json({ ok: true });
  } catch (error) {
    console.error('Read all notifications error:', error);
    res.status(500).json({ error: 'Failed to mark notifications read' });
  }
});
