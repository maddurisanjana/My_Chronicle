import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Auth identity bridge
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Personal Profile ("About Me")
export const profiles = pgTable('profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  fullName: text('full_name').notNull().default('Sanjana'),
  avatarUrl: text('avatar_url').default('/src/assets/images/avatar_sanjana_1798195973075.jpg'),
  dateOfBirth: text('date_of_birth').default(''),
  bio: text('bio').default(''),
  hobbies: text('hobbies').default(''),
  favouriteThings: text('favourite_things').default(''),
  preferences: text('preferences').default(''),
  importantDates: jsonb('important_dates').$type<Array<{ id: string; label: string; date: string }>>().default([]),
  ambitions: text('ambitions').default(''),
  futurePlans: text('future_plans').default(''),
  milestones: jsonb('milestones').$type<Array<{ id: string; title: string; date: string; note: string }>>().default([]),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 3. User Settings & Privacy
export const userSettings = pgTable('user_settings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  theme: text('theme').notNull().default('light'),
  currency: text('currency').notNull().default('INR'),
  monthlyBudget: doublePrecision('monthly_budget').notNull().default(25000),
  dashboardWidgets: jsonb('dashboard_widgets')
    .$type<Record<string, boolean>>()
    .notNull()
    .default({
      schedule: true,
      events: true,
      expenses: true,
      activity: true,
      notesDiary: true,
      quote: true,
      gallery: true,
      goals: true,
      reminders: true,
    }),
  notificationPrefs: jsonb('notification_prefs')
    .$type<{
      browserEnabled: boolean;
      eventAlerts: boolean;
      budgetAlerts: boolean;
      goalAlerts: boolean;
      defaultReminderMinutes: number;
    }>()
    .notNull()
    .default({
      browserEnabled: false,
      eventAlerts: true,
      budgetAlerts: true,
      goalAlerts: true,
      defaultReminderMinutes: 30,
    }),
  diaryLockHash: text('diary_lock_hash'),
  diaryLockSalt: text('diary_lock_salt'),
  timeLimits: jsonb('time_limits')
    .$type<{
      dailyLimitMinutes: number;
      scopeCategory: string;
      alarmEnabled: boolean;
      currentStreak: number;
      longestStreak: number;
      lastCompletedDate: string | null;
      lastAlarmDate: string | null;
      activeTimerStart: string | null;
      activeTimerLabel: string | null;
      completedDates: string[];
    }>()
    .notNull()
    .default({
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
    }),
  avatarGender: text('avatar_gender').notNull().default('female'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 4. Daily Time Tracker
export const dailyActivities = pgTable(
  'daily_activities',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    activityDate: text('activity_date').notNull(), // YYYY-MM-DD
    title: text('title').notNull(),
    category: text('category').notNull(), // wake_up, sleep, study, work, exercise, leisure, screen, custom
    startTime: text('start_time').notNull(), // HH:mm
    endTime: text('end_time').notNull(), // HH:mm
    durationMinutes: integer('duration_minutes').notNull(),
    notes: text('notes').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('daily_activities_user_date_idx').on(table.userId, table.activityDate)]
);

// 5. Expense Categories
export const expenseCategories = pgTable(
  'expense_categories',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    type: text('type').notNull().default('expense'), // expense | income
    color: text('color').notNull().default('#746194'),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('expense_categories_user_name_type_idx').on(table.userId, table.name, table.type)]
);

// 6. Transactions (Income & Expenses)
export const transactions = pgTable(
  'transactions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(), // income | expense
    amount: doublePrecision('amount').notNull(),
    currency: text('currency').notNull().default('INR'),
    date: text('date').notNull(), // YYYY-MM-DD
    categoryId: integer('category_id').references(() => expenseCategories.id, { onDelete: 'set null' }),
    categoryName: text('category_name').notNull(),
    paymentMethod: text('payment_method').notNull().default('UPI'),
    description: text('description').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('transactions_user_date_idx').on(table.userId, table.date)]
);

// 7. Budgets
export const budgets = pgTable(
  'budgets',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    month: text('month').notNull(), // YYYY-MM
    categoryId: integer('category_id').references(() => expenseCategories.id, { onDelete: 'set null' }),
    categoryName: text('category_name').notNull().default('Overall'),
    limitAmount: doublePrecision('limit_amount').notNull(),
    alertThreshold: integer('alert_threshold').notNull().default(80), // %
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('budgets_user_month_cat_idx').on(table.userId, table.month, table.categoryName)]
);

// 8. Personal Calendar Events
export const calendarEvents = pgTable(
  'calendar_events',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description').default(''),
    eventDate: text('event_date').notNull(), // YYYY-MM-DD
    startTime: text('start_time').default('09:00'),
    endTime: text('end_time').default('10:00'),
    category: text('category').notNull().default('Personal'),
    recurrence: text('recurrence').notNull().default('none'), // none | daily | weekly | monthly | yearly
    isCompleted: boolean('is_completed').notNull().default(false),
    reminderMinutes: jsonb('reminder_minutes').$type<number[]>().notNull().default([30]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('calendar_events_user_date_idx').on(table.userId, table.eventDate)]
);

// 9. Event Reminders
export const eventReminders = pgTable(
  'event_reminders',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    eventId: integer('event_id')
      .references(() => calendarEvents.id, { onDelete: 'cascade' })
      .notNull(),
    remindAt: timestamp('remind_at').notNull(),
    minutesBefore: integer('minutes_before').notNull(),
    isSent: boolean('is_sent').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('event_reminders_user_time_idx').on(table.userId, table.remindAt)]
);

// 10. Notifications Center
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull().default('reminder'), // event | budget | goal | reminder | custom
    title: text('title').notNull(),
    message: text('message').notNull(),
    sourceType: text('source_type'),
    sourceId: integer('source_id'),
    dedupeKey: text('dedupe_key'),
    isRead: boolean('is_read').notNull().default(false),
    scheduledFor: timestamp('scheduled_for').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('notifications_user_dedupe_idx').on(table.userId, table.dedupeKey)]
);

// 11. Favourite Categories
export const favouriteCategories = pgTable(
  'favourite_categories',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('favourite_categories_user_name_idx').on(table.userId, table.name)]
);

// 12. My Favourites
export const favourites = pgTable(
  'favourites',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description').default(''),
    categoryId: integer('category_id').references(() => favouriteCategories.id, { onDelete: 'set null' }),
    categoryName: text('category_name').notNull().default('Memories'),
    imageUrl: text('image_url').default(''),
    externalUrl: text('external_url').default(''),
    personalNotes: text('personal_notes').default(''),
    isFavourite: boolean('is_favourite').notNull().default(true),
    dateAdded: text('date_added').notNull(), // YYYY-MM-DD
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('favourites_user_cat_idx').on(table.userId, table.categoryName)]
);

// 13. Personal Diary & Journal
export const diaryEntries = pgTable(
  'diary_entries',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    content: text('content').notNull(),
    entryDate: text('entry_date').notNull(), // YYYY-MM-DD
    category: text('category').notNull().default('Reflection'),
    mood: text('mood').default('Peaceful'),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    images: jsonb('images').$type<string[]>().notNull().default([]), // gallery image URLs or data URIs
    isImportant: boolean('is_important').notNull().default(false),
    isLocked: boolean('is_locked').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('diary_entries_user_date_idx').on(table.userId, table.entryDate)]
);

// 14. Note Categories
export const noteCategories = pgTable(
  'note_categories',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    folder: text('folder').notNull().default('Personal'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('note_categories_user_name_idx').on(table.userId, table.name)]
);

// 15. Notes Management
export const notes = pgTable(
  'notes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    content: text('content').notNull().default(''),
    categoryId: integer('category_id').references(() => noteCategories.id, { onDelete: 'set null' }),
    folder: text('folder').notNull().default('Personal'),
    categoryName: text('category_name').notNull().default('General'),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    isPinned: boolean('is_pinned').notNull().default(false),
    isFavourite: boolean('is_favourite').notNull().default(false),
    isArchived: boolean('is_archived').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('notes_user_folder_idx').on(table.userId, table.folder)]
);

// 16. Photo Albums
export const photoAlbums = pgTable(
  'photo_albums',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').default(''),
    coverUrl: text('cover_url').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('photo_albums_user_name_idx').on(table.userId, table.name)]
);

// 17. Gallery Images metadata
export const galleryImages = pgTable(
  'gallery_images',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    albumId: integer('album_id').references(() => photoAlbums.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    caption: text('caption').default(''),
    description: text('description').default(''),
    mimeType: text('mime_type').notNull().default('image/jpeg'),
    externalUrl: text('external_url'), // For optional static asset path
    takenDate: text('taken_date').notNull(), // YYYY-MM-DD
    isFavourite: boolean('is_favourite').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('gallery_images_user_album_idx').on(table.userId, table.albumId)]
);

// Private image blob storage in Postgres so uploads persist and require auth
export const galleryImageBlobs = pgTable('gallery_image_blobs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  imageId: integer('image_id')
    .references(() => galleryImages.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  mimeType: text('mime_type').notNull(),
  dataBase64: text('data_base64').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 18. Quotes & Words to Remember
export const quotes = pgTable(
  'quotes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    text: text('text').notNull(),
    author: text('author').default('Unknown'),
    source: text('source').default(''),
    explanation: text('explanation').default(''),
    category: text('category').notNull().default('Life Lesson'),
    isFavourite: boolean('is_favourite').notNull().default(false),
    isImportant: boolean('is_important').notNull().default(false),
    isMemorizing: boolean('is_memorizing').notNull().default(false),
    isLearned: boolean('is_learned').notNull().default(false),
    reviewCount: integer('review_count').notNull().default(0),
    lastReviewedAt: timestamp('last_reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('quotes_user_cat_idx').on(table.userId, table.category)]
);

// 19. Goals
export const goals = pgTable(
  'goals',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description').default(''),
    goalType: text('goal_type').notNull().default('short_term'), // short_term | long_term | daily | weekly | monthly_challenge | bucket_list
    targetDate: text('target_date').default(''),
    progress: integer('progress').notNull().default(0), // 0..100
    isCompleted: boolean('is_completed').notNull().default(false),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('goals_user_type_idx').on(table.userId, table.goalType)]
);

// 20. Achievements
export const achievements = pgTable(
  'achievements',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    goalId: integer('goal_id').references(() => goals.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').default(''),
    category: text('category').notNull().default('Personal Growth'),
    achievedDate: text('achieved_date').notNull(), // YYYY-MM-DD
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('achievements_user_date_idx').on(table.userId, table.achievedDate)]
);
