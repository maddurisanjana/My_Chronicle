export type NavSection =
  | 'dashboard'
  | 'time'
  | 'expenses'
  | 'calendar'
  | 'favourites'
  | 'diary'
  | 'gallery'
  | 'quotes'
  | 'goals'
  | 'profile'
  | 'notifications'
  | 'settings';

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

export interface Profile {
  id: number;
  userId: number;
  fullName: string;
  avatarUrl: string | null;
  dateOfBirth: string | null;
  bio: string | null;
  hobbies: string | null;
  favouriteThings: string | null;
  preferences: string | null;
  importantDates: Array<{ id: string; label: string; date: string }> | null;
  ambitions: string | null;
  futurePlans: string | null;
  milestones: Array<{ id: string; title: string; date: string; note: string }> | null;
}

export interface DashboardWidgets {
  schedule: boolean;
  events: boolean;
  expenses: boolean;
  activity: boolean;
  notesDiary: boolean;
  quote: boolean;
  gallery: boolean;
  goals: boolean;
  reminders: boolean;
  [key: string]: boolean;
}

export interface NotificationPrefs {
  browserEnabled: boolean;
  eventAlerts: boolean;
  budgetAlerts: boolean;
  goalAlerts: boolean;
  defaultReminderMinutes: number;
}

export interface TimeGoalSettings {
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
}

export interface UserSettings {
  theme: 'light' | 'dark';
  currency: CurrencyCode;
  monthlyBudget: number;
  dashboardWidgets: DashboardWidgets;
  notificationPrefs: NotificationPrefs;
  hasDiaryLock: boolean;
  timeLimits?: TimeGoalSettings;
  avatarGender?: 'female' | 'male';
}

export interface Activity {
  id: number;
  activityDate: string;
  title: string;
  category: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  notes: string | null;
}

export interface ExpenseCategory {
  id: number;
  name: string;
  type: 'expense' | 'income';
  color: string;
  isDefault: boolean;
}

export interface Transaction {
  id: number;
  type: 'income' | 'expense';
  amount: number;
  currency: CurrencyCode;
  date: string;
  categoryId: number | null;
  categoryName: string;
  paymentMethod: string;
  description: string | null;
}

export interface Budget {
  id: number;
  month: string;
  categoryName: string;
  limitAmount: number;
  alertThreshold: number;
}

export interface CalendarEvent {
  id: number;
  title: string;
  description: string | null;
  eventDate: string;
  startTime: string | null;
  endTime: string | null;
  category: string;
  recurrence: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  isCompleted: boolean;
  reminderMinutes: number[];
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  sourceType: string | null;
  sourceId: number | null;
  isRead: boolean;
  scheduledFor: string;
  createdAt: string;
}

export interface FavouriteCategory {
  id: number;
  name: string;
  isDefault: boolean;
}

export interface FavouriteItem {
  id: number;
  title: string;
  description: string | null;
  categoryName: string;
  imageUrl: string | null;
  externalUrl: string | null;
  personalNotes: string | null;
  isFavourite: boolean;
  dateAdded: string;
}

export interface DiaryEntry {
  id: number;
  title: string;
  content: string;
  entryDate: string;
  category: string;
  mood: string | null;
  tags: string[];
  images: string[];
  isImportant: boolean;
  isLocked: boolean;
  redacted?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NoteCategory {
  id: number;
  name: string;
  folder: string;
}

export interface NoteItem {
  id: number;
  title: string;
  content: string;
  folder: string;
  categoryName: string;
  tags: string[];
  isPinned: boolean;
  isFavourite: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PhotoAlbum {
  id: number;
  name: string;
  description: string | null;
  coverUrl: string | null;
}

export interface GalleryImage {
  id: number;
  albumId: number | null;
  title: string;
  caption: string | null;
  description: string | null;
  mimeType: string;
  externalUrl: string | null;
  takenDate: string;
  isFavourite: boolean;
  createdAt: string;
}

export interface QuoteItem {
  id: number;
  text: string;
  author: string | null;
  source: string | null;
  explanation: string | null;
  category: string;
  isFavourite: boolean;
  isImportant: boolean;
  isMemorizing: boolean;
  isLearned: boolean;
  reviewCount: number;
  lastReviewedAt: string | null;
  createdAt: string;
}

export interface GoalItem {
  id: number;
  title: string;
  description: string | null;
  goalType: 'short_term' | 'long_term' | 'daily' | 'weekly' | 'monthly_challenge' | 'bucket_list';
  targetDate: string | null;
  progress: number;
  isCompleted: boolean;
  completedAt: string | null;
  createdAt: string;
}

export interface AchievementItem {
  id: number;
  goalId: number | null;
  title: string;
  description: string | null;
  category: string;
  achievedDate: string;
}

export interface SearchResult {
  id: number;
  section: NavSection;
  title: string;
  snippet: string;
  date: string;
}
