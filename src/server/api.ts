import { Router, type Response } from 'express';
import crypto from 'crypto';
import { and, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  achievements,
  budgets,
  calendarEvents,
  dailyActivities,
  diaryEntries,
  eventReminders,
  expenseCategories,
  favouriteCategories,
  favourites,
  galleryImageBlobs,
  galleryImages,
  goals,
  noteCategories,
  notes,
  notifications,
  photoAlbums,
  profiles,
  quotes,
  transactions,
  userSettings,
} from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';

export const apiRouter = Router();

// Ephemeral in-memory HMAC secret for short-lived diary vault unlock tokens
const VAULT_SECRET = process.env['DIARY_VAULT_SECRET'] || crypto.randomBytes(32).toString('hex');

function createVaultToken(userId: number): string {
  const exp = Date.now() + 30 * 60 * 1000; // 30 minutes
  const payload = `${userId}.${exp}`;
  const sig = crypto.createHmac('sha256', VAULT_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyVaultToken(token: string | undefined, userId: number): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [uidStr, expStr, sig] = parts;
  if (Number(uidStr) !== userId) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const expected = crypto.createHmac('sha256', VAULT_SECRET).update(`${uidStr}.${expStr}`).digest('hex');
  const sigBuf = Buffer.from(sig, 'hex');
  const expBuf = Buffer.from(expected, 'hex');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

function hashPasscode(passcode: string, salt?: string) {
  const useSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, useSalt, 64).toString('hex');
  return { salt: useSalt, hash };
}

function verifyPasscode(passcode: string, salt: string, expectedHash: string): boolean {
  const { hash } = hashPasscode(passcode, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function safeUrl(value: string | null | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/src/assets/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizeImageDataUrl(value: string | null | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (trimmed.startsWith('/src/assets/')) return trimmed;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  return safeUrl(trimmed);
}

function parseId(raw: string): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function monthStr(): string {
  return new Date().toISOString().slice(0, 7);
}

function calcDurationMinutes(start: string, end: string): number {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => !Number.isFinite(n))) return 0;
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff < 0) diff += 24 * 60; // Crosses midnight (e.g. sleep)
  return diff;
}

function handleError(res: Response, error: unknown, fallback = 'Operation failed. Please try again.') {
  console.error(fallback, error);
  res.status(500).json({ error: fallback });
}

// Health check (unauthenticated, reveals no secrets)
apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true });
});

// Protect every route below with Firebase Auth verification
apiRouter.use(requireAuth);

// Sync automatic reminders & budget/goal alerts without duplicates
async function syncUserNotifications(userId: number) {
  const [settingsRow] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
  const prefs = settingsRow?.notificationPrefs ?? {
    browserEnabled: false,
    eventAlerts: true,
    budgetAlerts: true,
    goalAlerts: true,
    defaultReminderMinutes: 30,
  };

  const now = new Date();
  const today = todayStr();
  const currentMonth = monthStr();

  // 1. Due event reminders (within next 24h or overdue up to 7 days)
  if (prefs.eventAlerts) {
    const dueReminders = await db
      .select({
        reminderId: eventReminders.id,
        eventId: eventReminders.eventId,
        minutesBefore: eventReminders.minutesBefore,
        remindAt: eventReminders.remindAt,
        title: calendarEvents.title,
        eventDate: calendarEvents.eventDate,
        startTime: calendarEvents.startTime,
        isCompleted: calendarEvents.isCompleted,
      })
      .from(eventReminders)
      .innerJoin(calendarEvents, eq(eventReminders.eventId, calendarEvents.id))
      .where(
        and(
          eq(eventReminders.userId, userId),
          eq(eventReminders.isSent, false),
          eq(calendarEvents.isCompleted, false),
          lte(eventReminders.remindAt, new Date(now.getTime() + 24 * 60 * 60 * 1000))
        )
      );

    for (const r of dueReminders) {
      const dedupeKey = `event:${r.eventId}:${r.minutesBefore}:${r.eventDate}`;
      const label =
        r.minutesBefore === 0
          ? 'Happening on'
          : r.minutesBefore >= 60
          ? `${Math.round(r.minutesBefore / 60)}h reminder for`
          : `${r.minutesBefore}m reminder for`;
      await db
        .insert(notifications)
        .values({
          userId,
          type: 'event',
          title: `Upcoming: ${r.title}`,
          message: `${label} ${r.eventDate}${r.startTime ? ` at ${r.startTime}` : ''}.`,
          sourceType: 'calendar_events',
          sourceId: r.eventId,
          dedupeKey,
          scheduledFor: r.remindAt,
        })
        .onConflictDoNothing();

      await db.update(eventReminders).set({ isSent: true }).where(eq(eventReminders.id, r.reminderId));
    }
  }

  // 2. Budget alerts
  if (prefs.budgetAlerts) {
    const monthTx = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.type, 'expense'),
          gte(transactions.date, `${currentMonth}-01`),
          lte(transactions.date, `${currentMonth}-31`)
        )
      );
    const totalSpent = monthTx.reduce((sum, t) => sum + Number(t.amount), 0);
    const overallBudget = Number(settingsRow?.monthlyBudget || 0);
    const currency = settingsRow?.currency || 'INR';

    if (overallBudget > 0 && totalSpent >= overallBudget * 0.8) {
      const pct = Math.round((totalSpent / overallBudget) * 100);
      const level = totalSpent > overallBudget ? 'exceeded' : 'approaching';
      const dedupeKey = `budget:${currentMonth}:overall:${level}`;
      await db
        .insert(notifications)
        .values({
          userId,
          type: 'budget',
          title: totalSpent > overallBudget ? 'Monthly Budget Exceeded' : 'Approaching Monthly Budget',
          message: `You have used ${pct}% of your ${currency} ${overallBudget.toLocaleString()} budget this month.`,
          sourceType: 'budgets',
          dedupeKey,
        })
        .onConflictDoNothing();
    }
  }

  // 3. Goal deadlines within 3 days
  if (prefs.goalAlerts) {
    const soon = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const dueGoals = await db
      .select()
      .from(goals)
      .where(
        and(
          eq(goals.userId, userId),
          eq(goals.isCompleted, false),
          gte(goals.targetDate, today),
          lte(goals.targetDate, soon)
        )
      );
    for (const g of dueGoals) {
      if (!g.targetDate) continue;
      await db
        .insert(notifications)
        .values({
          userId,
          type: 'goal',
          title: `Goal Deadline: ${g.title}`,
          message: `Target date is ${g.targetDate} (${g.progress}% complete).`,
          sourceType: 'goals',
          sourceId: g.id,
          dedupeKey: `goal:${g.id}:${g.targetDate}`,
        })
        .onConflictDoNothing();
    }
  }
}

// ---------- BOOTSTRAP & DASHBOARD ----------

apiRouter.get('/bootstrap', async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId));
    const [settingsRow] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)));

    const safeSettings = settingsRow
      ? {
          theme: settingsRow.theme,
          currency: settingsRow.currency,
          monthlyBudget: settingsRow.monthlyBudget,
          dashboardWidgets: settingsRow.dashboardWidgets,
          notificationPrefs: settingsRow.notificationPrefs,
          hasDiaryLock: Boolean(settingsRow.diaryLockHash && settingsRow.diaryLockSalt),
          timeLimits: settingsRow.timeLimits,
          avatarGender: (settingsRow.avatarGender === 'male' ? 'male' : 'female') as 'female' | 'male',
        }
      : null;

    res.json({
      email: req.userEmail,
      profile,
      settings: safeSettings,
      unreadCount: count || 0,
    });
  } catch (error) {
    handleError(res, error, 'Unable to load workspace settings.');
  }
});

apiRouter.get('/dashboard', async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const today = todayStr();
    const monthStart = `${monthStr()}-01`;
    const monthEnd = `${monthStr()}-31`;

    await syncUserNotifications(userId);

    const [
      todayActivities,
      upcomingEvents,
      todayExpensesRows,
      monthTransactions,
      recentNotes,
      recentDiaryRows,
      allQuotes,
      recentPhotos,
      activeGoals,
      unreadReminders,
    ] = await Promise.all([
      db
        .select()
        .from(dailyActivities)
        .where(and(eq(dailyActivities.userId, userId), eq(dailyActivities.activityDate, today)))
        .orderBy(dailyActivities.startTime),
      db
        .select()
        .from(calendarEvents)
        .where(and(eq(calendarEvents.userId, userId), gte(calendarEvents.eventDate, today), eq(calendarEvents.isCompleted, false)))
        .orderBy(calendarEvents.eventDate, calendarEvents.startTime)
        .limit(6),
      db
        .select()
        .from(transactions)
        .where(and(eq(transactions.userId, userId), eq(transactions.date, today))),
      db
        .select()
        .from(transactions)
        .where(and(eq(transactions.userId, userId), gte(transactions.date, monthStart), lte(transactions.date, monthEnd))),
      db
        .select()
        .from(notes)
        .where(and(eq(notes.userId, userId), eq(notes.isArchived, false)))
        .orderBy(desc(notes.isPinned), desc(notes.updatedAt))
        .limit(4),
      db
        .select()
        .from(diaryEntries)
        .where(eq(diaryEntries.userId, userId))
        .orderBy(desc(diaryEntries.entryDate), desc(diaryEntries.createdAt))
        .limit(4),
      db.select().from(quotes).where(eq(quotes.userId, userId)),
      db.select().from(galleryImages).where(eq(galleryImages.userId, userId)).orderBy(desc(galleryImages.createdAt)).limit(6),
      db.select().from(goals).where(eq(goals.userId, userId)).orderBy(goals.isCompleted, desc(goals.createdAt)).limit(5),
      db
        .select()
        .from(notifications)
        .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false)))
        .orderBy(desc(notifications.createdAt))
        .limit(5),
    ]);

    const todayExpenseTotal = todayExpensesRows
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + Number(t.amount), 0);
    const monthIncome = monthTransactions.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const monthExpense = monthTransactions.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);

    const activitySummary = todayActivities.reduce(
      (acc, a) => {
        const mins = a.durationMinutes;
        acc.totalMinutes += mins;
        if (a.category === 'study' || a.category === 'work') acc.productiveMinutes += mins;
        else if (a.category === 'sleep') acc.sleepMinutes += mins;
        else if (a.category === 'leisure' || a.category === 'screen') acc.leisureMinutes += mins;
        else if (a.category === 'exercise') acc.exerciseMinutes += mins;
        return acc;
      },
      { totalMinutes: 0, productiveMinutes: 0, sleepMinutes: 0, leisureMinutes: 0, exerciseMinutes: 0 }
    );

    const quotePool = allQuotes.filter((q) => q.isFavourite).length > 0 ? allQuotes.filter((q) => q.isFavourite) : allQuotes;
    const dayIndex = Math.floor(Date.now() / (24 * 60 * 60 * 1000));
    const quoteOfTheDay = quotePool.length > 0 ? quotePool[dayIndex % quotePool.length] : null;

    const recentDiary = recentDiaryRows.map((entry) =>
      entry.isLocked ? { ...entry, content: 'Locked private entry. Open Diary to unlock.' } : entry
    );

    res.json({
      todaySchedule: todayActivities,
      upcomingEvents,
      todayExpenses: {
        total: todayExpenseTotal,
        items: todayExpensesRows,
        monthIncome,
        monthExpense,
      },
      activitySummary,
      recentNotes,
      recentDiary,
      quoteOfTheDay,
      recentPhotos,
      activeGoals,
      unreadReminders,
    });
  } catch (error) {
    handleError(res, error, 'Unable to load dashboard.');
  }
});

// ---------- PROFILE & SETTINGS ----------

apiRouter.get('/profile', async (req: AuthRequest, res) => {
  try {
    const [profile] = await db.select().from(profiles).where(eq(profiles.userId, req.userId!));
    res.json({ profile });
  } catch (error) {
    handleError(res, error, 'Unable to load profile.');
  }
});

const profileSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  avatarUrl: z.string().max(4_000_000).optional(),
  dateOfBirth: z.string().max(20).optional(),
  bio: z.string().max(2000).optional(),
  hobbies: z.string().max(1000).optional(),
  favouriteThings: z.string().max(1000).optional(),
  preferences: z.string().max(1000).optional(),
  importantDates: z.array(z.object({ id: z.string(), label: z.string(), date: z.string() })).optional(),
  ambitions: z.string().max(2000).optional(),
  futurePlans: z.string().max(2000).optional(),
  milestones: z.array(z.object({ id: z.string(), title: z.string(), date: z.string(), note: z.string() })).optional(),
});

apiRouter.put('/profile', async (req: AuthRequest, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please check your profile details.' });
  try {
    const data = parsed.data;
    const [updated] = await db
      .update(profiles)
      .set({
        fullName: data.fullName,
        avatarUrl: data.avatarUrl !== undefined ? sanitizeImageDataUrl(data.avatarUrl) || '/src/assets/images/avatar_sanjana_1798195973075.jpg' : undefined,
        dateOfBirth: data.dateOfBirth ?? '',
        bio: data.bio ?? '',
        hobbies: data.hobbies ?? '',
        favouriteThings: data.favouriteThings ?? '',
        preferences: data.preferences ?? '',
        importantDates: data.importantDates ?? [],
        ambitions: data.ambitions ?? '',
        futurePlans: data.futurePlans ?? '',
        milestones: data.milestones ?? [],
        updatedAt: new Date(),
      })
      .where(eq(profiles.userId, req.userId!))
      .returning();
    res.json({ profile: updated });
  } catch (error) {
    handleError(res, error, 'Unable to update profile.');
  }
});

const settingsSchema = z.object({
  theme: z.enum(['light', 'dark']).optional(),
  currency: z.enum(['INR', 'USD', 'EUR', 'GBP']).optional(),
  monthlyBudget: z.number().min(0).max(100000000).optional(),
  avatarGender: z.enum(['female', 'male']).optional(),
  dashboardWidgets: z.record(z.string(), z.boolean()).optional(),
  notificationPrefs: z
    .object({
      browserEnabled: z.boolean(),
      eventAlerts: z.boolean(),
      budgetAlerts: z.boolean(),
      goalAlerts: z.boolean(),
      defaultReminderMinutes: z.number().int().min(0).max(10080),
    })
    .optional(),
});

apiRouter.put('/settings', async (req: AuthRequest, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid settings values.' });
  try {
    const [existing] = await db.select().from(userSettings).where(eq(userSettings.userId, req.userId!));
    const [updated] = await db
      .update(userSettings)
      .set({
        theme: parsed.data.theme ?? existing.theme,
        currency: parsed.data.currency ?? existing.currency,
        monthlyBudget: parsed.data.monthlyBudget ?? existing.monthlyBudget,
        avatarGender: parsed.data.avatarGender ?? existing.avatarGender,
        dashboardWidgets: parsed.data.dashboardWidgets ?? existing.dashboardWidgets,
        notificationPrefs: parsed.data.notificationPrefs ?? existing.notificationPrefs,
        updatedAt: new Date(),
      })
      .where(eq(userSettings.userId, req.userId!))
      .returning();
    res.json({
      settings: {
        theme: updated.theme,
        currency: updated.currency,
        monthlyBudget: updated.monthlyBudget,
        dashboardWidgets: updated.dashboardWidgets,
        notificationPrefs: updated.notificationPrefs,
        hasDiaryLock: Boolean(updated.diaryLockHash && updated.diaryLockSalt),
        timeLimits: updated.timeLimits,
        avatarGender: (updated.avatarGender === 'male' ? 'male' : 'female') as 'female' | 'male',
      },
    });
  } catch (error) {
    handleError(res, error, 'Unable to save settings.');
  }
});

// Diary Vault Lock
apiRouter.post('/diary-lock/set', async (req: AuthRequest, res) => {
  const schema = z.object({
    currentPasscode: z.string().optional(),
    newPasscode: z.string().max(64), // empty string removes lock
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid passcode format.' });
  try {
    const [settingsRow] = await db.select().from(userSettings).where(eq(userSettings.userId, req.userId!));
    if (settingsRow.diaryLockHash && settingsRow.diaryLockSalt) {
      if (!parsed.data.currentPasscode || !verifyPasscode(parsed.data.currentPasscode, settingsRow.diaryLockSalt, settingsRow.diaryLockHash)) {
        return res.status(403).json({ error: 'Current passcode is incorrect.' });
      }
    }
    if (!parsed.data.newPasscode.trim()) {
      await db
        .update(userSettings)
        .set({ diaryLockHash: null, diaryLockSalt: null, updatedAt: new Date() })
        .where(eq(userSettings.userId, req.userId!));
      return res.json({ hasDiaryLock: false, vaultToken: null });
    }
    if (parsed.data.newPasscode.trim().length < 4) {
      return res.status(400).json({ error: 'Passcode must be at least 4 characters.' });
    }
    const { salt, hash } = hashPasscode(parsed.data.newPasscode.trim());
    await db
      .update(userSettings)
      .set({ diaryLockHash: hash, diaryLockSalt: salt, updatedAt: new Date() })
      .where(eq(userSettings.userId, req.userId!));
    res.json({ hasDiaryLock: true, vaultToken: createVaultToken(req.userId!) });
  } catch (error) {
    handleError(res, error, 'Unable to update diary passcode.');
  }
});

apiRouter.post('/diary-lock/verify', async (req: AuthRequest, res) => {
  const schema = z.object({ passcode: z.string().min(1) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please enter your passcode.' });
  try {
    const [settingsRow] = await db.select().from(userSettings).where(eq(userSettings.userId, req.userId!));
    if (!settingsRow.diaryLockHash || !settingsRow.diaryLockSalt) {
      return res.json({ vaultToken: createVaultToken(req.userId!) });
    }
    const ok = verifyPasscode(parsed.data.passcode.trim(), settingsRow.diaryLockSalt, settingsRow.diaryLockHash);
    if (!ok) return res.status(403).json({ error: 'Incorrect passcode.' });
    res.json({ vaultToken: createVaultToken(req.userId!) });
  } catch (error) {
    handleError(res, error, 'Unable to verify passcode.');
  }
});

// ---------- TIME TRACKER ----------

apiRouter.get('/activities', async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    const start = typeof req.query.start === 'string' ? req.query.start : '';
    const end = typeof req.query.end === 'string' ? req.query.end : '';

    const conditions = [eq(dailyActivities.userId, userId)];
    if (date) conditions.push(eq(dailyActivities.activityDate, date));
    if (start) conditions.push(gte(dailyActivities.activityDate, start));
    if (end) conditions.push(lte(dailyActivities.activityDate, end));

    const rows = await db
      .select()
      .from(dailyActivities)
      .where(and(...conditions))
      .orderBy(desc(dailyActivities.activityDate), dailyActivities.startTime);

    res.json({ activities: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load activities.');
  }
});

const activitySchema = z.object({
  activityDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(60),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  notes: z.string().max(1000).optional(),
});

apiRouter.post('/activities', async (req: AuthRequest, res) => {
  const parsed = activitySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please enter valid activity details and times.' });
  try {
    const durationMinutes = calcDurationMinutes(parsed.data.startTime, parsed.data.endTime);
    const [created] = await db
      .insert(dailyActivities)
      .values({
        userId: req.userId!,
        activityDate: parsed.data.activityDate,
        title: parsed.data.title,
        category: parsed.data.category,
        startTime: parsed.data.startTime,
        endTime: parsed.data.endTime,
        durationMinutes: durationMinutes || 15,
        notes: parsed.data.notes ?? '',
      })
      .returning();
    res.status(201).json({ activity: created });
  } catch (error) {
    handleError(res, error, 'Unable to save activity.');
  }
});

apiRouter.put('/activities/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  const parsed = activitySchema.safeParse(req.body);
  if (!id || !parsed.success) return res.status(400).json({ error: 'Invalid activity data.' });
  try {
    const durationMinutes = calcDurationMinutes(parsed.data.startTime, parsed.data.endTime);
    const [updated] = await db
      .update(dailyActivities)
      .set({
        ...parsed.data,
        durationMinutes: durationMinutes || 15,
        notes: parsed.data.notes ?? '',
      })
      .where(and(eq(dailyActivities.id, id), eq(dailyActivities.userId, req.userId!)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Activity not found.' });
    res.json({ activity: updated });
  } catch (error) {
    handleError(res, error, 'Unable to update activity.');
  }
});

apiRouter.delete('/activities/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid activity ID.' });
  try {
    await db.delete(dailyActivities).where(and(eq(dailyActivities.id, id), eq(dailyActivities.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete activity.');
  }
});

// Helper to compute daily streak from persisted completedDates + logged daily activities
function computeStreakStats(completedDatesSet: Set<string>, today: string) {
  const sorted = [...completedDatesSet].sort();
  let longest = 0;
  let running = 0;
  let prevMs: number | null = null;
  for (const ds of sorted) {
    const ms = new Date(`${ds}T00:00:00Z`).getTime();
    if (prevMs !== null && Math.round((ms - prevMs) / 86400000) === 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longest) longest = running;
    prevMs = ms;
  }

  let current = 0;
  let check = new Date(`${today}T00:00:00Z`);
  // If today isn't completed yet, allow streak to continue from yesterday
  if (!completedDatesSet.has(today)) {
    check.setUTCDate(check.getUTCDate() - 1);
  }
  while (completedDatesSet.has(check.toISOString().slice(0, 10))) {
    current += 1;
    check.setUTCDate(check.getUTCDate() - 1);
  }

  const lastCompletedDate = sorted.length > 0 ? sorted[sorted.length - 1] : null;
  return { currentStreak: current, longestStreak: longest, lastCompletedDate, completedDates: sorted.slice(-90) };
}

apiRouter.get('/time-goal', async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const today = todayStr();
    const [settingsRow] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
    const current = settingsRow?.timeLimits ?? {
      dailyLimitMinutes: 120,
      scopeCategory: 'study',
      alarmEnabled: true,
      currentStreak: 0,
      longestStreak: 0,
      lastCompletedDate: null,
      lastAlarmDate: null,
      activeTimerStart: null,
      activeTimerLabel: null,
      completedDates: [],
    };

    const allActivities = await db
      .select({
        activityDate: dailyActivities.activityDate,
        category: dailyActivities.category,
        durationMinutes: dailyActivities.durationMinutes,
      })
      .from(dailyActivities)
      .where(eq(dailyActivities.userId, userId));

    const totalsByDate: Record<string, number> = {};
    for (const row of allActivities) {
      if (current.scopeCategory === 'all' || row.category === current.scopeCategory) {
        totalsByDate[row.activityDate] = (totalsByDate[row.activityDate] || 0) + row.durationMinutes;
      }
    }

    const completedSet = new Set<string>(current.completedDates || []);
    const limit = Math.max(1, current.dailyLimitMinutes || 120);
    for (const [date, mins] of Object.entries(totalsByDate)) {
      if (mins >= limit) completedSet.add(date);
    }

    const todayMinutes = totalsByDate[today] || 0;
    const stats = computeStreakStats(completedSet, today);
    const merged = { ...current, ...stats };

    await db
      .update(userSettings)
      .set({ timeLimits: merged, updatedAt: new Date() })
      .where(eq(userSettings.userId, userId));

    res.json({
      timeGoal: merged,
      todayMinutes,
      todayCompleted: completedSet.has(today),
      recentDays: Array.from({ length: 7 }, (_, i) => {
        const d = new Date(`${today}T00:00:00Z`);
        d.setUTCDate(d.getUTCDate() - (6 - i));
        const iso = d.toISOString().slice(0, 10);
        return {
          date: iso,
          minutes: totalsByDate[iso] || 0,
          completed: completedSet.has(iso),
        };
      }),
    });
  } catch (error) {
    handleError(res, error, 'Unable to load daily time limit.');
  }
});

const timeGoalSchema = z.object({
  dailyLimitMinutes: z.number().int().min(1).max(1440).optional(),
  scopeCategory: z.string().trim().min(1).max(40).optional(),
  alarmEnabled: z.boolean().optional(),
  activeTimerStart: z.string().nullable().optional(),
  activeTimerLabel: z.string().max(160).nullable().optional(),
  lastAlarmDate: z.string().nullable().optional(),
});

apiRouter.put('/time-goal', async (req: AuthRequest, res) => {
  const parsed = timeGoalSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid time limit settings.' });
  try {
    const userId = req.userId!;
    const [settingsRow] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
    const current = settingsRow.timeLimits;
    const updatedLimits = {
      ...current,
      ...parsed.data,
    };
    await db
      .update(userSettings)
      .set({ timeLimits: updatedLimits, updatedAt: new Date() })
      .where(eq(userSettings.userId, userId));
    res.json({ timeGoal: updatedLimits });
  } catch (error) {
    handleError(res, error, 'Unable to save daily time limit.');
  }
});

apiRouter.post('/time-goal/complete', async (req: AuthRequest, res) => {
  const schema = z.object({
    logActivity: z.boolean().default(true),
    title: z.string().trim().max(160).optional(),
    durationMinutes: z.number().int().min(1).max(1440).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid completion request.' });
  try {
    const userId = req.userId!;
    const today = todayStr();
    const [settingsRow] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
    const current = settingsRow.timeLimits;
    const dur = parsed.data.durationMinutes || current.dailyLimitMinutes || 120;

    if (parsed.data.logActivity) {
      const end = new Date();
      const start = new Date(end.getTime() - dur * 60 * 1000);
      const fmt = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      await db.insert(dailyActivities).values({
        userId,
        activityDate: today,
        title: parsed.data.title || `${current.scopeCategory === 'all' ? 'Daily Focus' : current.scopeCategory} Streak Session`,
        category: current.scopeCategory === 'all' ? 'study' : current.scopeCategory,
        startTime: fmt(start),
        endTime: fmt(end),
        durationMinutes: dur,
        notes: 'Completed daily time limit goal',
      });
    }

    const completedSet = new Set<string>(current.completedDates || []);
    completedSet.add(today);
    const stats = computeStreakStats(completedSet, today);
    const updatedLimits = {
      ...current,
      ...stats,
      lastAlarmDate: today,
      activeTimerStart: null,
      activeTimerLabel: null,
    };

    await db
      .update(userSettings)
      .set({ timeLimits: updatedLimits, updatedAt: new Date() })
      .where(eq(userSettings.userId, userId));

    await db
      .insert(notifications)
      .values({
        userId,
        type: 'goal',
        title: `Daily Time Limit Reached (${stats.currentStreak}-day streak)`,
        message: `You completed your ${Math.round(dur / 60 * 10) / 10}h daily timer for ${current.scopeCategory}.`,
        sourceType: 'time_goal',
        dedupeKey: `streak:${today}:${dur}`,
      })
      .onConflictDoNothing();

    res.json({ timeGoal: updatedLimits });
  } catch (error) {
    handleError(res, error, 'Unable to record streak completion.');
  }
});

// ---------- EXPENSE TRACKER ----------

apiRouter.get('/expense-categories', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.userId, req.userId!))
      .orderBy(expenseCategories.type, expenseCategories.name);
    res.json({ categories: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load categories.');
  }
});

apiRouter.post('/expense-categories', async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().trim().min(1).max(60),
    type: z.enum(['expense', 'income']).default('expense'),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#746194'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid category name.' });
  try {
    const [created] = await db
      .insert(expenseCategories)
      .values({ userId: req.userId!, ...parsed.data, isDefault: false })
      .returning();
    res.status(201).json({ category: created });
  } catch (error) {
    handleError(res, error, 'Category may already exist.');
  }
});

apiRouter.delete('/expense-categories/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid category ID.' });
  try {
    await db.delete(expenseCategories).where(and(eq(expenseCategories.id, id), eq(expenseCategories.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete category.');
  }
});

apiRouter.get('/transactions', async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const conditions = [eq(transactions.userId, userId)];
    if (typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)) {
      conditions.push(gte(transactions.date, `${req.query.month}-01`), lte(transactions.date, `${req.query.month}-31`));
    }
    if (typeof req.query.type === 'string' && (req.query.type === 'income' || req.query.type === 'expense')) {
      conditions.push(eq(transactions.type, req.query.type));
    }
    if (typeof req.query.category === 'string' && req.query.category.trim()) {
      conditions.push(eq(transactions.categoryName, req.query.category.trim()));
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const q = `%${req.query.search.trim()}%`;
      conditions.push(or(ilike(transactions.description, q), ilike(transactions.categoryName, q), ilike(transactions.paymentMethod, q))!);
    }

    const rows = await db
      .select()
      .from(transactions)
      .where(and(...conditions))
      .orderBy(desc(transactions.date), desc(transactions.id));

    res.json({ transactions: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load transactions.');
  }
});

const txSchema = z.object({
  type: z.enum(['income', 'expense']),
  amount: z.number().positive().max(1000000000),
  currency: z.enum(['INR', 'USD', 'EUR', 'GBP']).default('INR'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  categoryId: z.number().int().nullable().optional(),
  categoryName: z.string().trim().min(1).max(60),
  paymentMethod: z.string().trim().min(1).max(60).default('UPI'),
  description: z.string().max(500).optional(),
});

apiRouter.post('/transactions', async (req: AuthRequest, res) => {
  const parsed = txSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please enter a valid amount, date, and category.' });
  try {
    const [created] = await db
      .insert(transactions)
      .values({
        userId: req.userId!,
        ...parsed.data,
        categoryId: parsed.data.categoryId ?? null,
        description: parsed.data.description ?? '',
      })
      .returning();
    await syncUserNotifications(req.userId!);
    res.status(201).json({ transaction: created });
  } catch (error) {
    handleError(res, error, 'Unable to save transaction.');
  }
});

apiRouter.put('/transactions/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  const parsed = txSchema.safeParse(req.body);
  if (!id || !parsed.success) return res.status(400).json({ error: 'Invalid transaction data.' });
  try {
    const [updated] = await db
      .update(transactions)
      .set({ ...parsed.data, categoryId: parsed.data.categoryId ?? null, description: parsed.data.description ?? '' })
      .where(and(eq(transactions.id, id), eq(transactions.userId, req.userId!)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Transaction not found.' });
    res.json({ transaction: updated });
  } catch (error) {
    handleError(res, error, 'Unable to update transaction.');
  }
});

apiRouter.delete('/transactions/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid transaction ID.' });
  try {
    await db.delete(transactions).where(and(eq(transactions.id, id), eq(transactions.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete transaction.');
  }
});

apiRouter.get('/budgets', async (req: AuthRequest, res) => {
  try {
    const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : monthStr();
    const rows = await db
      .select()
      .from(budgets)
      .where(and(eq(budgets.userId, req.userId!), eq(budgets.month, month)));
    res.json({ budgets: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load budgets.');
  }
});

apiRouter.post('/budgets', async (req: AuthRequest, res) => {
  const schema = z.object({
    month: z.string().regex(/^\d{4}-\d{2}$/),
    categoryName: z.string().trim().min(1).max(60),
    limitAmount: z.number().positive(),
    alertThreshold: z.number().int().min(10).max(100).default(80),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid budget details.' });
  try {
    const [saved] = await db
      .insert(budgets)
      .values({ userId: req.userId!, ...parsed.data })
      .onConflictDoUpdate({
        target: [budgets.userId, budgets.month, budgets.categoryName],
        set: { limitAmount: parsed.data.limitAmount, alertThreshold: parsed.data.alertThreshold },
      })
      .returning();
    if (parsed.data.categoryName === 'Overall') {
      await db
        .update(userSettings)
        .set({ monthlyBudget: parsed.data.limitAmount, updatedAt: new Date() })
        .where(eq(userSettings.userId, req.userId!));
    }
    res.json({ budget: saved });
  } catch (error) {
    handleError(res, error, 'Unable to save budget.');
  }
});

apiRouter.delete('/budgets/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid budget ID.' });
  try {
    await db.delete(budgets).where(and(eq(budgets.id, id), eq(budgets.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete budget.');
  }
});

// ---------- CALENDAR & REMINDERS ----------

apiRouter.get('/events', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(calendarEvents)
      .where(eq(calendarEvents.userId, req.userId!))
      .orderBy(calendarEvents.eventDate, calendarEvents.startTime);
    res.json({ events: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load events.');
  }
});

const eventSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().max(1500).optional(),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  category: z.string().trim().min(1).max(60).default('Personal'),
  recurrence: z.enum(['none', 'daily', 'weekly', 'monthly', 'yearly']).default('none'),
  isCompleted: z.boolean().default(false),
  reminderMinutes: z.array(z.number().int().min(0).max(10080)).default([30]),
});

async function rebuildEventReminders(userId: number, eventId: number, eventDate: string, startTime: string, minutesList: number[]) {
  await db.delete(eventReminders).where(and(eq(eventReminders.userId, userId), eq(eventReminders.eventId, eventId)));
  const eventTs = new Date(`${eventDate}T${startTime || '09:00'}:00`);
  if (Number.isNaN(eventTs.getTime())) return;
  const rows = [...new Set(minutesList)].map((m) => ({
    userId,
    eventId,
    minutesBefore: m,
    remindAt: new Date(eventTs.getTime() - m * 60 * 1000),
    isSent: false,
  }));
  if (rows.length > 0) await db.insert(eventReminders).values(rows);
}

apiRouter.post('/events', async (req: AuthRequest, res) => {
  const parsed = eventSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please fill in event title and date.' });
  try {
    const [created] = await db
      .insert(calendarEvents)
      .values({
        userId: req.userId!,
        ...parsed.data,
        description: parsed.data.description ?? '',
        startTime: parsed.data.startTime ?? '09:00',
        endTime: parsed.data.endTime ?? '10:00',
      })
      .returning();
    await rebuildEventReminders(req.userId!, created.id, created.eventDate, created.startTime || '09:00', created.reminderMinutes);
    await syncUserNotifications(req.userId!);
    res.status(201).json({ event: created });
  } catch (error) {
    handleError(res, error, 'Unable to create event.');
  }
});

apiRouter.put('/events/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  const parsed = eventSchema.safeParse(req.body);
  if (!id || !parsed.success) return res.status(400).json({ error: 'Invalid event data.' });
  try {
    const [updated] = await db
      .update(calendarEvents)
      .set({
        ...parsed.data,
        description: parsed.data.description ?? '',
        startTime: parsed.data.startTime ?? '09:00',
        endTime: parsed.data.endTime ?? '10:00',
      })
      .where(and(eq(calendarEvents.id, id), eq(calendarEvents.userId, req.userId!)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Event not found.' });
    await rebuildEventReminders(req.userId!, updated.id, updated.eventDate, updated.startTime || '09:00', updated.reminderMinutes);
    res.json({ event: updated });
  } catch (error) {
    handleError(res, error, 'Unable to update event.');
  }
});

apiRouter.delete('/events/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid event ID.' });
  try {
    await db.delete(calendarEvents).where(and(eq(calendarEvents.id, id), eq(calendarEvents.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete event.');
  }
});

// ---------- NOTIFICATIONS ----------

apiRouter.get('/notifications', async (req: AuthRequest, res) => {
  try {
    await syncUserNotifications(req.userId!);
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.userId!))
      .orderBy(notifications.isRead, desc(notifications.createdAt))
      .limit(100);
    res.json({ notifications: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load notifications.');
  }
});

apiRouter.post('/notifications', async (req: AuthRequest, res) => {
  const schema = z.object({
    title: z.string().trim().min(1).max(120),
    message: z.string().trim().min(1).max(500),
    type: z.enum(['reminder', 'custom']).default('custom'),
    scheduledFor: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please provide a reminder title and message.' });
  try {
    const [created] = await db
      .insert(notifications)
      .values({
        userId: req.userId!,
        title: parsed.data.title,
        message: parsed.data.message,
        type: parsed.data.type,
        scheduledFor: parsed.data.scheduledFor ? new Date(parsed.data.scheduledFor) : new Date(),
      })
      .returning();
    res.status(201).json({ notification: created });
  } catch (error) {
    handleError(res, error, 'Unable to create reminder.');
  }
});

apiRouter.put('/notifications/:id/read', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID.' });
  try {
    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.userId!)))
      .returning();
    res.json({ notification: updated });
  } catch (error) {
    handleError(res, error, 'Unable to update notification.');
  }
});

apiRouter.put('/notifications/read-all', async (req: AuthRequest, res) => {
  try {
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.userId, req.userId!));
    res.json({ ok: true });
  } catch (error) {
    handleError(res, error, 'Unable to mark notifications read.');
  }
});

apiRouter.delete('/notifications/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID.' });
  try {
    await db.delete(notifications).where(and(eq(notifications.id, id), eq(notifications.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete notification.');
  }
});

// ---------- FAVOURITES ----------

apiRouter.get('/favourite-categories', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(favouriteCategories)
      .where(eq(favouriteCategories.userId, req.userId!))
      .orderBy(favouriteCategories.name);
    res.json({ categories: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load favourite categories.');
  }
});

apiRouter.post('/favourite-categories', async (req: AuthRequest, res) => {
  const schema = z.object({ name: z.string().trim().min(1).max(60) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid category name.' });
  try {
    const [created] = await db
      .insert(favouriteCategories)
      .values({ userId: req.userId!, name: parsed.data.name, isDefault: false })
      .returning();
    res.status(201).json({ category: created });
  } catch (error) {
    handleError(res, error, 'Category may already exist.');
  }
});

apiRouter.get('/favourites', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(favourites)
      .where(eq(favourites.userId, req.userId!))
      .orderBy(desc(favourites.isFavourite), desc(favourites.dateAdded), desc(favourites.id));
    res.json({ favourites: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load favourites.');
  }
});

const favouriteSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().max(1500).optional(),
  categoryName: z.string().trim().min(1).max(60),
  imageUrl: z.string().max(4_000_000).optional(),
  externalUrl: z.string().max(1000).optional(),
  personalNotes: z.string().max(2000).optional(),
  isFavourite: z.boolean().default(true),
  dateAdded: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

apiRouter.post('/favourites', async (req: AuthRequest, res) => {
  const parsed = favouriteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please enter a valid title and category.' });
  try {
    const [created] = await db
      .insert(favourites)
      .values({
        userId: req.userId!,
        title: parsed.data.title,
        description: parsed.data.description ?? '',
        categoryName: parsed.data.categoryName,
        imageUrl: sanitizeImageDataUrl(parsed.data.imageUrl),
        externalUrl: safeUrl(parsed.data.externalUrl),
        personalNotes: parsed.data.personalNotes ?? '',
        isFavourite: parsed.data.isFavourite,
        dateAdded: parsed.data.dateAdded ?? todayStr(),
      })
      .returning();
    res.status(201).json({ favourite: created });
  } catch (error) {
    handleError(res, error, 'Unable to save favourite.');
  }
});

apiRouter.put('/favourites/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  const parsed = favouriteSchema.safeParse(req.body);
  if (!id || !parsed.success) return res.status(400).json({ error: 'Invalid favourite data.' });
  try {
    const [updated] = await db
      .update(favourites)
      .set({
        title: parsed.data.title,
        description: parsed.data.description ?? '',
        categoryName: parsed.data.categoryName,
        imageUrl: sanitizeImageDataUrl(parsed.data.imageUrl),
        externalUrl: safeUrl(parsed.data.externalUrl),
        personalNotes: parsed.data.personalNotes ?? '',
        isFavourite: parsed.data.isFavourite,
        dateAdded: parsed.data.dateAdded ?? todayStr(),
      })
      .where(and(eq(favourites.id, id), eq(favourites.userId, req.userId!)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Favourite not found.' });
    res.json({ favourite: updated });
  } catch (error) {
    handleError(res, error, 'Unable to update favourite.');
  }
});

apiRouter.delete('/favourites/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID.' });
  try {
    await db.delete(favourites).where(and(eq(favourites.id, id), eq(favourites.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete favourite.');
  }
});

// ---------- DIARY & JOURNAL ----------

apiRouter.get('/diary', async (req: AuthRequest, res) => {
  try {
    const vaultToken = typeof req.headers['x-diary-unlock'] === 'string' ? req.headers['x-diary-unlock'] : undefined;
    const isUnlocked = verifyVaultToken(vaultToken, req.userId!);
    const rows = await db
      .select()
      .from(diaryEntries)
      .where(eq(diaryEntries.userId, req.userId!))
      .orderBy(desc(diaryEntries.entryDate), desc(diaryEntries.createdAt));

    const safeRows = rows.map((entry) => {
      if (entry.isLocked && !isUnlocked) {
        return {
          ...entry,
          content: '',
          images: [],
          redacted: true,
        };
      }
      return { ...entry, redacted: false };
    });

    res.json({ entries: safeRows, vaultUnlocked: isUnlocked });
  } catch (error) {
    handleError(res, error, 'Unable to load diary entries.');
  }
});

const diarySchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().min(1).max(50000),
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.string().trim().max(60).default('Reflection'),
  mood: z.string().trim().max(40).default('Peaceful'),
  tags: z.array(z.string().trim().max(40)).max(20).default([]),
  images: z.array(z.string().max(4_000_000)).max(6).default([]),
  isImportant: z.boolean().default(false),
  isLocked: z.boolean().default(false),
});

apiRouter.post('/diary', async (req: AuthRequest, res) => {
  const parsed = diarySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please add a title and your entry text.' });
  try {
    const safeImages = parsed.data.images.map(sanitizeImageDataUrl).filter(Boolean);
    const [created] = await db
      .insert(diaryEntries)
      .values({
        userId: req.userId!,
        ...parsed.data,
        images: safeImages,
      })
      .returning();
    res.status(201).json({ entry: { ...created, redacted: false } });
  } catch (error) {
    handleError(res, error, 'Unable to save diary entry.');
  }
});

apiRouter.put('/diary/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  const parsed = diarySchema.safeParse(req.body);
  if (!id || !parsed.success) return res.status(400).json({ error: 'Invalid diary entry.' });
  try {
    const [existing] = await db
      .select()
      .from(diaryEntries)
      .where(and(eq(diaryEntries.id, id), eq(diaryEntries.userId, req.userId!)));
    if (!existing) return res.status(404).json({ error: 'Entry not found.' });
    if (existing.isLocked) {
      const vaultToken = typeof req.headers['x-diary-unlock'] === 'string' ? req.headers['x-diary-unlock'] : undefined;
      if (!verifyVaultToken(vaultToken, req.userId!)) {
        return res.status(403).json({ error: 'Unlock your diary vault first to edit this private entry.' });
      }
    }
    const safeImages = parsed.data.images.map(sanitizeImageDataUrl).filter(Boolean);
    const [updated] = await db
      .update(diaryEntries)
      .set({ ...parsed.data, images: safeImages, updatedAt: new Date() })
      .where(and(eq(diaryEntries.id, id), eq(diaryEntries.userId, req.userId!)))
      .returning();
    res.json({ entry: { ...updated, redacted: false } });
  } catch (error) {
    handleError(res, error, 'Unable to update diary entry.');
  }
});

apiRouter.delete('/diary/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID.' });
  try {
    await db.delete(diaryEntries).where(and(eq(diaryEntries.id, id), eq(diaryEntries.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete entry.');
  }
});

// ---------- NOTES ----------

apiRouter.get('/note-categories', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(noteCategories)
      .where(eq(noteCategories.userId, req.userId!))
      .orderBy(noteCategories.folder, noteCategories.name);
    res.json({ categories: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load note folders.');
  }
});

apiRouter.post('/note-categories', async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().trim().min(1).max(60),
    folder: z.string().trim().min(1).max(60).default('Personal'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid folder name.' });
  try {
    const [created] = await db
      .insert(noteCategories)
      .values({ userId: req.userId!, ...parsed.data })
      .returning();
    res.status(201).json({ category: created });
  } catch (error) {
    handleError(res, error, 'Category may already exist.');
  }
});

apiRouter.get('/notes', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notes)
      .where(eq(notes.userId, req.userId!))
      .orderBy(desc(notes.isPinned), desc(notes.updatedAt));
    res.json({ notes: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load notes.');
  }
});

const noteSchema = z.object({
  title: z.string().trim().min(1).max(200),
  content: z.string().max(50000).default(''),
  folder: z.string().trim().min(1).max(60).default('Personal'),
  categoryName: z.string().trim().min(1).max(60).default('General'),
  tags: z.array(z.string().trim().max(40)).max(20).default([]),
  isPinned: z.boolean().default(false),
  isFavourite: z.boolean().default(false),
  isArchived: z.boolean().default(false),
});

apiRouter.post('/notes', async (req: AuthRequest, res) => {
  const parsed = noteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please add a note title.' });
  try {
    const [created] = await db
      .insert(notes)
      .values({ userId: req.userId!, ...parsed.data })
      .returning();
    res.status(201).json({ note: created });
  } catch (error) {
    handleError(res, error, 'Unable to save note.');
  }
});

apiRouter.put('/notes/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  const parsed = noteSchema.safeParse(req.body);
  if (!id || !parsed.success) return res.status(400).json({ error: 'Invalid note data.' });
  try {
    const [updated] = await db
      .update(notes)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(notes.id, id), eq(notes.userId, req.userId!)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Note not found.' });
    res.json({ note: updated });
  } catch (error) {
    handleError(res, error, 'Unable to update note.');
  }
});

apiRouter.delete('/notes/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID.' });
  try {
    await db.delete(notes).where(and(eq(notes.id, id), eq(notes.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete note.');
  }
});

// ---------- PHOTO GALLERY & ALBUMS ----------

apiRouter.get('/albums', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(photoAlbums)
      .where(eq(photoAlbums.userId, req.userId!))
      .orderBy(photoAlbums.name);
    res.json({ albums: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load albums.');
  }
});

apiRouter.post('/albums', async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().trim().min(1).max(80),
    description: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please provide an album name.' });
  try {
    const [created] = await db
      .insert(photoAlbums)
      .values({ userId: req.userId!, name: parsed.data.name, description: parsed.data.description ?? '' })
      .returning();
    res.status(201).json({ album: created });
  } catch (error) {
    handleError(res, error, 'Album name already exists.');
  }
});

apiRouter.delete('/albums/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID.' });
  try {
    await db.delete(photoAlbums).where(and(eq(photoAlbums.id, id), eq(photoAlbums.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete album.');
  }
});

apiRouter.get('/gallery', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(galleryImages)
      .where(eq(galleryImages.userId, req.userId!))
      .orderBy(desc(galleryImages.takenDate), desc(galleryImages.id));
    res.json({ images: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load gallery.');
  }
});

apiRouter.post('/gallery', async (req: AuthRequest, res) => {
  const schema = z.object({
    albumId: z.number().int().nullable().optional(),
    title: z.string().trim().min(1).max(160),
    caption: z.string().max(400).optional(),
    description: z.string().max(1500).optional(),
    takenDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    isFavourite: z.boolean().default(false),
    dataUrl: z.string().max(6_500_000).optional(),
    externalUrl: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please select a valid photo and title.' });

  try {
    let mimeType = 'image/jpeg';
    let base64Body: string | null = null;
    let extUrl: string | null = null;

    if (parsed.data.dataUrl) {
      const match = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(parsed.data.dataUrl);
      if (!match) return res.status(400).json({ error: 'Only JPEG, PNG, WebP, or GIF images are allowed.' });
      mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
      base64Body = match[2];
    } else if (parsed.data.externalUrl?.startsWith('/src/assets/')) {
      extUrl = parsed.data.externalUrl;
    } else {
      return res.status(400).json({ error: 'Image data is required.' });
    }

    const [created] = await db
      .insert(galleryImages)
      .values({
        userId: req.userId!,
        albumId: parsed.data.albumId ?? null,
        title: parsed.data.title,
        caption: parsed.data.caption ?? '',
        description: parsed.data.description ?? '',
        mimeType,
        externalUrl: extUrl,
        takenDate: parsed.data.takenDate ?? todayStr(),
        isFavourite: parsed.data.isFavourite,
      })
      .returning();

    if (base64Body) {
      await db.insert(galleryImageBlobs).values({
        userId: req.userId!,
        imageId: created.id,
        mimeType,
        dataBase64: base64Body,
      });
    }

    res.status(201).json({ image: created });
  } catch (error) {
    handleError(res, error, 'Unable to upload photo.');
  }
});

apiRouter.get('/gallery/:id/image', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid image ID.' });
  try {
    const [blob] = await db
      .select()
      .from(galleryImageBlobs)
      .where(and(eq(galleryImageBlobs.imageId, id), eq(galleryImageBlobs.userId, req.userId!)));
    if (!blob) return res.status(404).json({ error: 'Image not found.' });
    const buffer = Buffer.from(blob.dataBase64, 'base64');
    res.setHeader('Content-Type', blob.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(buffer);
  } catch (error) {
    handleError(res, error, 'Unable to load image.');
  }
});

apiRouter.put('/gallery/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  const schema = z.object({
    albumId: z.number().int().nullable().optional(),
    title: z.string().trim().min(1).max(160),
    caption: z.string().max(400).optional(),
    description: z.string().max(1500).optional(),
    isFavourite: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!id || !parsed.success) return res.status(400).json({ error: 'Invalid photo metadata.' });
  try {
    const [updated] = await db
      .update(galleryImages)
      .set({
        albumId: parsed.data.albumId ?? null,
        title: parsed.data.title,
        caption: parsed.data.caption ?? '',
        description: parsed.data.description ?? '',
        isFavourite: parsed.data.isFavourite,
      })
      .where(and(eq(galleryImages.id, id), eq(galleryImages.userId, req.userId!)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Photo not found.' });
    res.json({ image: updated });
  } catch (error) {
    handleError(res, error, 'Unable to update photo.');
  }
});

apiRouter.delete('/gallery/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID.' });
  try {
    await db.delete(galleryImages).where(and(eq(galleryImages.id, id), eq(galleryImages.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete photo.');
  }
});

// ---------- QUOTES ----------

apiRouter.get('/quotes', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(quotes)
      .where(eq(quotes.userId, req.userId!))
      .orderBy(desc(quotes.isImportant), desc(quotes.createdAt));
    res.json({ quotes: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load quotes.');
  }
});

const quoteSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  author: z.string().trim().max(120).optional(),
  source: z.string().trim().max(160).optional(),
  explanation: z.string().max(2000).optional(),
  category: z.string().trim().min(1).max(60).default('Life Lesson'),
  isFavourite: z.boolean().default(false),
  isImportant: z.boolean().default(false),
  isMemorizing: z.boolean().default(false),
  isLearned: z.boolean().default(false),
  reviewCount: z.number().int().min(0).optional(),
});

apiRouter.post('/quotes', async (req: AuthRequest, res) => {
  const parsed = quoteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please enter the quote text.' });
  try {
    const [created] = await db
      .insert(quotes)
      .values({
        userId: req.userId!,
        ...parsed.data,
        author: parsed.data.author?.trim() || 'Unknown',
        source: parsed.data.source ?? '',
        explanation: parsed.data.explanation ?? '',
      })
      .returning();
    res.status(201).json({ quote: created });
  } catch (error) {
    handleError(res, error, 'Unable to save quote.');
  }
});

apiRouter.put('/quotes/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  const parsed = quoteSchema.safeParse(req.body);
  if (!id || !parsed.success) return res.status(400).json({ error: 'Invalid quote data.' });
  try {
    const [updated] = await db
      .update(quotes)
      .set({
        ...parsed.data,
        author: parsed.data.author?.trim() || 'Unknown',
        source: parsed.data.source ?? '',
        explanation: parsed.data.explanation ?? '',
        lastReviewedAt: parsed.data.reviewCount !== undefined ? new Date() : undefined,
      })
      .where(and(eq(quotes.id, id), eq(quotes.userId, req.userId!)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Quote not found.' });
    res.json({ quote: updated });
  } catch (error) {
    handleError(res, error, 'Unable to update quote.');
  }
});

apiRouter.delete('/quotes/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID.' });
  try {
    await db.delete(quotes).where(and(eq(quotes.id, id), eq(quotes.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete quote.');
  }
});

// ---------- GOALS & ACHIEVEMENTS ----------

apiRouter.get('/goals', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(goals)
      .where(eq(goals.userId, req.userId!))
      .orderBy(goals.isCompleted, desc(goals.createdAt));
    res.json({ goals: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load goals.');
  }
});

const goalSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(1500).optional(),
  goalType: z.enum(['short_term', 'long_term', 'daily', 'weekly', 'monthly_challenge', 'bucket_list']).default('short_term'),
  targetDate: z.string().max(20).optional(),
  progress: z.number().int().min(0).max(100).default(0),
  isCompleted: z.boolean().default(false),
});

apiRouter.post('/goals', async (req: AuthRequest, res) => {
  const parsed = goalSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please enter a valid goal title.' });
  try {
    const completed = parsed.data.isCompleted || parsed.data.progress === 100;
    const [created] = await db
      .insert(goals)
      .values({
        userId: req.userId!,
        ...parsed.data,
        description: parsed.data.description ?? '',
        targetDate: parsed.data.targetDate ?? '',
        progress: completed ? 100 : parsed.data.progress,
        isCompleted: completed,
        completedAt: completed ? new Date() : null,
      })
      .returning();
    if (completed) {
      await db.insert(achievements).values({
        userId: req.userId!,
        goalId: created.id,
        title: created.title,
        description: created.description || 'Completed personal goal.',
        category: created.goalType,
        achievedDate: todayStr(),
      });
    }
    res.status(201).json({ goal: created });
  } catch (error) {
    handleError(res, error, 'Unable to save goal.');
  }
});

apiRouter.put('/goals/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  const parsed = goalSchema.safeParse(req.body);
  if (!id || !parsed.success) return res.status(400).json({ error: 'Invalid goal data.' });
  try {
    const [existing] = await db
      .select()
      .from(goals)
      .where(and(eq(goals.id, id), eq(goals.userId, req.userId!)));
    if (!existing) return res.status(404).json({ error: 'Goal not found.' });

    const completed = parsed.data.isCompleted || parsed.data.progress === 100;
    const [updated] = await db
      .update(goals)
      .set({
        ...parsed.data,
        description: parsed.data.description ?? '',
        targetDate: parsed.data.targetDate ?? '',
        progress: completed ? 100 : parsed.data.progress,
        isCompleted: completed,
        completedAt: completed ? existing.completedAt || new Date() : null,
      })
      .where(and(eq(goals.id, id), eq(goals.userId, req.userId!)))
      .returning();

    if (completed && !existing.isCompleted) {
      await db.insert(achievements).values({
        userId: req.userId!,
        goalId: updated.id,
        title: updated.title,
        description: updated.description || 'Completed personal goal.',
        category: updated.goalType,
        achievedDate: todayStr(),
      });
    }
    res.json({ goal: updated });
  } catch (error) {
    handleError(res, error, 'Unable to update goal.');
  }
});

apiRouter.delete('/goals/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID.' });
  try {
    await db.delete(goals).where(and(eq(goals.id, id), eq(goals.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete goal.');
  }
});

apiRouter.get('/achievements', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(achievements)
      .where(eq(achievements.userId, req.userId!))
      .orderBy(desc(achievements.achievedDate), desc(achievements.id));
    res.json({ achievements: rows });
  } catch (error) {
    handleError(res, error, 'Unable to load achievements.');
  }
});

apiRouter.post('/achievements', async (req: AuthRequest, res) => {
  const schema = z.object({
    title: z.string().trim().min(1).max(200),
    description: z.string().max(1500).optional(),
    category: z.string().trim().max(60).default('Personal Growth'),
    achievedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Please enter an achievement title.' });
  try {
    const [created] = await db
      .insert(achievements)
      .values({
        userId: req.userId!,
        title: parsed.data.title,
        description: parsed.data.description ?? '',
        category: parsed.data.category,
        achievedDate: parsed.data.achievedDate ?? todayStr(),
      })
      .returning();
    res.status(201).json({ achievement: created });
  } catch (error) {
    handleError(res, error, 'Unable to save achievement.');
  }
});

apiRouter.delete('/achievements/:id', async (req: AuthRequest, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid ID.' });
  try {
    await db.delete(achievements).where(and(eq(achievements.id, id), eq(achievements.userId, req.userId!)));
    res.json({ deleted: true });
  } catch (error) {
    handleError(res, error, 'Unable to delete achievement.');
  }
});

// ---------- GLOBAL SEARCH ----------

apiRouter.get('/search', async (req: AuthRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const type = typeof req.query.type === 'string' ? req.query.type : 'all';
  if (!q) return res.json({ results: [] });

  try {
    const userId = req.userId!;
    const pattern = `%${q}%`;
    const results: Array<{
      id: number;
      section: string;
      title: string;
      snippet: string;
      date: string;
    }> = [];

    const tasks: Promise<void>[] = [];

    if (type === 'all' || type === 'diary') {
      tasks.push(
        db
          .select()
          .from(diaryEntries)
          .where(and(eq(diaryEntries.userId, userId), or(ilike(diaryEntries.title, pattern), ilike(diaryEntries.category, pattern))))
          .limit(20)
          .then((rows) => {
            rows.forEach((r) =>
              results.push({
                id: r.id,
                section: 'diary',
                title: r.title,
                snippet: r.isLocked ? 'Locked private entry' : r.content.slice(0, 120),
                date: r.entryDate,
              })
            );
          })
      );
    }

    if (type === 'all' || type === 'favourites') {
      tasks.push(
        db
          .select()
          .from(favourites)
          .where(and(eq(favourites.userId, userId), or(ilike(favourites.title, pattern), ilike(favourites.description, pattern), ilike(favourites.categoryName, pattern))))
          .limit(20)
          .then((rows) => {
            rows.forEach((r) =>
              results.push({ id: r.id, section: 'favourites', title: r.title, snippet: `${r.categoryName} · ${r.description || ''}`.slice(0, 120), date: r.dateAdded })
            );
          })
      );
    }

    if (type === 'all' || type === 'quotes') {
      tasks.push(
        db
          .select()
          .from(quotes)
          .where(and(eq(quotes.userId, userId), or(ilike(quotes.text, pattern), ilike(quotes.author, pattern), ilike(quotes.category, pattern))))
          .limit(20)
          .then((rows) => {
            rows.forEach((r) =>
              results.push({ id: r.id, section: 'quotes', title: r.text.slice(0, 80), snippet: `${r.author || 'Unknown'} · ${r.category}`, date: r.createdAt.toISOString().slice(0, 10) })
            );
          })
      );
    }

    if (type === 'all' || type === 'gallery') {
      tasks.push(
        db
          .select()
          .from(galleryImages)
          .where(and(eq(galleryImages.userId, userId), or(ilike(galleryImages.title, pattern), ilike(galleryImages.caption, pattern))))
          .limit(20)
          .then((rows) => {
            rows.forEach((r) =>
              results.push({ id: r.id, section: 'gallery', title: r.title, snippet: r.caption || 'Gallery photo', date: r.takenDate })
            );
          })
      );
    }

    if (type === 'all' || type === 'calendar') {
      tasks.push(
        db
          .select()
          .from(calendarEvents)
          .where(and(eq(calendarEvents.userId, userId), or(ilike(calendarEvents.title, pattern), ilike(calendarEvents.description, pattern), ilike(calendarEvents.category, pattern))))
          .limit(20)
          .then((rows) => {
            rows.forEach((r) =>
              results.push({ id: r.id, section: 'calendar', title: r.title, snippet: `${r.category} · ${r.startTime || ''}`, date: r.eventDate })
            );
          })
      );
    }

    if (type === 'all' || type === 'expenses') {
      tasks.push(
        db
          .select()
          .from(transactions)
          .where(and(eq(transactions.userId, userId), or(ilike(transactions.description, pattern), ilike(transactions.categoryName, pattern))))
          .limit(20)
          .then((rows) => {
            rows.forEach((r) =>
              results.push({ id: r.id, section: 'expenses', title: `${r.categoryName} (${r.type})`, snippet: `${r.currency} ${r.amount} · ${r.description || ''}`, date: r.date })
            );
          })
      );
    }

    if (type === 'all' || type === 'goals') {
      tasks.push(
        db
          .select()
          .from(goals)
          .where(and(eq(goals.userId, userId), or(ilike(goals.title, pattern), ilike(goals.description, pattern))))
          .limit(20)
          .then((rows) => {
            rows.forEach((r) =>
              results.push({ id: r.id, section: 'goals', title: r.title, snippet: `${r.progress}% complete · ${r.description || ''}`.slice(0, 120), date: r.targetDate || r.createdAt.toISOString().slice(0, 10) })
            );
          })
      );
    }

    await Promise.all(tasks);
    results.sort((a, b) => (a.date < b.date ? 1 : -1));
    res.json({ results });
  } catch (error) {
    handleError(res, error, 'Search failed.');
  }
});

// ---------- DATA BACKUP & PRIVACY ----------

apiRouter.get('/export', async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    const [
      profileRows,
      activitiesRows,
      txRows,
      expCatRows,
      budgetRows,
      eventRows,
      notifRows,
      favRows,
      favCatRows,
      diaryRows,
      noteRows,
      noteCatRows,
      albumRows,
      photoRows,
      quoteRows,
      goalRows,
      achRows,
    ] = await Promise.all([
      db.select().from(profiles).where(eq(profiles.userId, userId)),
      db.select().from(dailyActivities).where(eq(dailyActivities.userId, userId)),
      db.select().from(transactions).where(eq(transactions.userId, userId)),
      db.select().from(expenseCategories).where(eq(expenseCategories.userId, userId)),
      db.select().from(budgets).where(eq(budgets.userId, userId)),
      db.select().from(calendarEvents).where(eq(calendarEvents.userId, userId)),
      db.select().from(notifications).where(eq(notifications.userId, userId)),
      db.select().from(favourites).where(eq(favourites.userId, userId)),
      db.select().from(favouriteCategories).where(eq(favouriteCategories.userId, userId)),
      db.select().from(diaryEntries).where(eq(diaryEntries.userId, userId)),
      db.select().from(notes).where(eq(notes.userId, userId)),
      db.select().from(noteCategories).where(eq(noteCategories.userId, userId)),
      db.select().from(photoAlbums).where(eq(photoAlbums.userId, userId)),
      db.select().from(galleryImages).where(eq(galleryImages.userId, userId)),
      db.select().from(quotes).where(eq(quotes.userId, userId)),
      db.select().from(goals).where(eq(goals.userId, userId)),
      db.select().from(achievements).where(eq(achievements.userId, userId)),
    ]);

    res.json({
      exportedAt: new Date().toISOString(),
      app: 'My Chronicle',
      profile: profileRows[0] ?? null,
      dailyActivities: activitiesRows,
      transactions: txRows,
      expenseCategories: expCatRows,
      budgets: budgetRows,
      calendarEvents: eventRows,
      notifications: notifRows,
      favourites: favRows,
      favouriteCategories: favCatRows,
      diaryEntries: diaryRows,
      notes: noteRows,
      noteCategories: noteCatRows,
      photoAlbums: albumRows,
      galleryImages: photoRows,
      quotes: quoteRows,
      goals: goalRows,
      achievements: achRows,
    });
  } catch (error) {
    handleError(res, error, 'Unable to export backup.');
  }
});

apiRouter.delete('/account/data', async (req: AuthRequest, res) => {
  try {
    const userId = req.userId!;
    await Promise.all([
      db.delete(dailyActivities).where(eq(dailyActivities.userId, userId)),
      db.delete(transactions).where(eq(transactions.userId, userId)),
      db.delete(budgets).where(eq(budgets.userId, userId)),
      db.delete(calendarEvents).where(eq(calendarEvents.userId, userId)),
      db.delete(notifications).where(eq(notifications.userId, userId)),
      db.delete(favourites).where(eq(favourites.userId, userId)),
      db.delete(diaryEntries).where(eq(diaryEntries.userId, userId)),
      db.delete(notes).where(eq(notes.userId, userId)),
      db.delete(galleryImages).where(eq(galleryImages.userId, userId)),
      db.delete(quotes).where(eq(quotes.userId, userId)),
      db.delete(goals).where(eq(goals.userId, userId)),
      db.delete(achievements).where(eq(achievements.userId, userId)),
    ]);
    res.json({ cleared: true });
  } catch (error) {
    handleError(res, error, 'Unable to clear account data.');
  }
});
