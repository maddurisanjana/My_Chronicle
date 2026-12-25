import React, { useEffect, useState } from 'react';
import {
  Plus,
  Wallet,
  CalendarDays,
  BookOpen,
  Heart,
  Images,
  Quote,
  Target,
  SlidersHorizontal,
  ArrowRight,
  Clock,
  Bell,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  Activity,
  CalendarEvent,
  DashboardWidgets,
  DiaryEntry,
  GalleryImage,
  GoalItem,
  NavSection,
  NotificationItem,
  Profile,
  QuoteItem,
  Transaction,
  UserSettings,
} from '../types/index.ts';
import {
  ASSETS,
  formatCurrency,
  formatDuration,
  formatReadableDate,
  getGreeting,
} from '../lib/utils.ts';
import { Modal, ProtectedImage, SkeletonRows } from './ui.tsx';

interface DashboardData {
  todaySchedule: Activity[];
  upcomingEvents: CalendarEvent[];
  todayExpenses: {
    total: number;
    items: Transaction[];
    monthIncome: number;
    monthExpense: number;
  };
  activitySummary: {
    totalMinutes: number;
    productiveMinutes: number;
    sleepMinutes: number;
    leisureMinutes: number;
    exerciseMinutes: number;
  };
  recentDiary: DiaryEntry[];
  quoteOfTheDay: QuoteItem | null;
  recentPhotos: GalleryImage[];
  activeGoals: GoalItem[];
  unreadReminders: NotificationItem[];
}

const WIDGET_LABELS: Array<{ key: keyof DashboardWidgets; label: string }> = [
  { key: 'schedule', label: "Today's schedule" },
  { key: 'events', label: 'Upcoming events' },
  { key: 'expenses', label: 'Expenses & budget' },
  { key: 'activity', label: 'Daily time summary' },
  { key: 'notesDiary', label: 'Recent diary' },
  { key: 'quote', label: 'Quote of the day' },
  { key: 'gallery', label: 'Recent gallery' },
  { key: 'goals', label: 'Goals & progress' },
  { key: 'reminders', label: 'Important reminders' },
];

export function DashboardPage({
  profile,
  settings,
  onNavigate,
  onUpdateSettings,
  onNotify,
}: {
  profile: Profile | null;
  settings: UserSettings;
  onNavigate: (section: NavSection, openCreate?: boolean) => void;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(new Date());
  const [widgetModalOpen, setWidgetModalOpen] = useState(false);

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    let active = true;
    authFetch('/api/dashboard')
      .then((res) => res.json())
      .then((json) => {
        if (active) setData(json);
      })
      .catch(() => onNotify('error', 'Could not load dashboard summary.'))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onNotify]);

  const widgets = settings.dashboardWidgets;
  const currency = settings.currency;
  const monthlyBudget = settings.monthlyBudget || 0;
  const monthSpent = data?.todayExpenses.monthExpense || 0;
  const budgetPct = monthlyBudget > 0 ? Math.min(100, Math.round((monthSpent / monthlyBudget) * 100)) : 0;

  const quickActions: Array<{ label: string; icon: React.ComponentType<{ className?: string }>; section: NavSection }> = [
    { label: 'Add Expense', icon: Wallet, section: 'expenses' },
    { label: 'Add Event', icon: CalendarDays, section: 'calendar' },
    { label: 'Write Diary', icon: BookOpen, section: 'diary' },
    { label: 'Time Limit', icon: Clock, section: 'time' },
    { label: 'Add Favourite', icon: Heart, section: 'favourites' },
    { label: 'Upload Photo', icon: Images, section: 'gallery' },
    { label: 'Add Quote', icon: Quote, section: 'quotes' },
    { label: 'Add Goal', icon: Target, section: 'goals' },
  ];

  const toggleWidget = async (key: string) => {
    const updated = { ...widgets, [key]: !widgets[key] };
    await onUpdateSettings({ dashboardWidgets: updated });
  };

  return (
    <div className="space-y-7 animate-enter">
      {/* Calm hero greeting banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[var(--border-hairline)] min-h-[190px] flex items-center">
        <img
          src={ASSETS.dashboardBanner}
          alt="Soft morning light through sheer linen curtains"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#FAF7F4]/95 via-[#FAF7F4]/86 to-[#FAF7F4]/30 dark:from-[#171419]/95 dark:via-[#171419]/84 dark:to-[#171419]/40" />
        <div className="relative z-10 w-full px-6 sm:px-9 py-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-4 min-w-0">
            <img
              src={profile?.avatarUrl || ASSETS.avatarSanjana}
              alt={profile?.fullName || 'Sanjana'}
              referrerPolicy="no-referrer"
              onError={(e) => {
                (e.target as HTMLImageElement).src = ASSETS.avatarSanjana;
              }}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-white/80 dark:border-[#3A3340] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--accent-lavender)]">
                {now.toLocaleDateString('en-IN', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[var(--ink-primary)] editorial-headline mt-0.5">
                {getGreeting(now.getHours())}, {profile?.fullName?.split(' ')[0] || 'Welcome Back'}
              </h1>
              <p className="text-xs text-[var(--ink-muted)] mt-1">
                My Life · My Memories · My Plans · My World
              </p>
            </div>
          </div>

          <div className="flex md:flex-col items-center md:items-end justify-between gap-3 shrink-0">
            <div className="font-mono text-2xl sm:text-3xl font-medium tabular-nums text-[var(--ink-primary)]">
              {now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </div>
            <button
              type="button"
              onClick={() => setWidgetModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-secondary text-xs font-medium whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Customize Widgets</span>
            </button>
          </div>
        </div>
      </section>

      {/* Quick actions row */}
      <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {quickActions.map((qa) => {
          const Icon = qa.icon;
          return (
            <button
              key={qa.label}
              type="button"
              onClick={() => onNavigate(qa.section, true)}
              className="surface-card px-3 py-3 flex flex-col items-center justify-center gap-1.5 text-center hover:bg-[var(--bg-subtle)] transition-colors group"
            >
              <Icon className="w-4 h-4 text-[var(--accent-lavender)] group-hover:scale-105 transition-transform" />
              <span className="text-xs font-medium text-[var(--ink-primary)] whitespace-nowrap">
                {qa.label}
              </span>
            </button>
          );
        })}
      </section>

      {loading ? (
        <SkeletonRows count={5} />
      ) : (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {widgets.expenses && (
              <div className="surface-card p-5">
                <p className="text-xs text-[var(--ink-muted)]">Today&apos;s Expenses</p>
                <p className="font-mono text-2xl font-medium tabular-nums text-[var(--ink-primary)] mt-1">
                  {formatCurrency(data?.todayExpenses.total || 0, currency)}
                </p>
                <p className="text-xs text-[var(--ink-muted)] mt-2 tabular-nums">
                  {formatCurrency(monthSpent, currency)} / {formatCurrency(monthlyBudget, currency)} this month
                </p>
                <div className="mt-2 h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      budgetPct >= 100
                        ? 'bg-[#B4535E]'
                        : budgetPct >= 80
                        ? 'bg-[#C48B45]'
                        : 'bg-[var(--accent-lavender)]'
                    }`}
                    style={{ width: `${budgetPct}%` }}
                  />
                </div>
              </div>
            )}

            {widgets.activity && (
              <>
                <div className="surface-card p-5">
                  <p className="text-xs text-[var(--ink-muted)]">Productive Time Today</p>
                  <p className="font-mono text-2xl font-medium tabular-nums text-[var(--ink-primary)] mt-1">
                    {formatDuration(data?.activitySummary.productiveMinutes || 0)}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)] mt-2 tabular-nums">
                    Total tracked · {formatDuration(data?.activitySummary.totalMinutes || 0)}
                  </p>
                </div>

                <div className="surface-card p-5">
                  <p className="text-xs text-[var(--ink-muted)]">Sleep &amp; Rest</p>
                  <p className="font-mono text-2xl font-medium tabular-nums text-[var(--ink-primary)] mt-1">
                    {formatDuration(data?.activitySummary.sleepMinutes || 0)}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)] mt-2 tabular-nums">
                    Leisure · {formatDuration(data?.activitySummary.leisureMinutes || 0)}
                  </p>
                </div>
              </>
            )}

            <div className="surface-card p-5">
              <p className="text-xs text-[var(--ink-muted)]">Active Goals</p>
              <p className="font-mono text-2xl font-medium tabular-nums text-[var(--ink-primary)] mt-1">
                {(data?.activeGoals || []).filter((g) => !g.isCompleted).length}
              </p>
              <p className="text-xs text-[var(--ink-muted)] mt-2">
                Upcoming events · {(data?.upcomingEvents || []).length}
              </p>
            </div>
          </div>

          {/* Quote of the Day */}
          {widgets.quote && (
            <section className="surface-card px-6 py-6 sm:px-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[var(--bg-lavender)]/55">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[var(--accent-lavender)] mb-1.5">
                  Quote of the Day
                </p>
                {data?.quoteOfTheDay ? (
                  <>
                    <p className="font-display text-2xl sm:text-[28px] italic text-[var(--ink-primary)] leading-snug">
                      &ldquo;{data.quoteOfTheDay.text}&rdquo;
                    </p>
                    <p className="text-xs text-[var(--ink-muted)] mt-2">
                      — {data.quoteOfTheDay.author || 'Unknown'}
                      {data.quoteOfTheDay.category ? ` · ${data.quoteOfTheDay.category}` : ''}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-[var(--ink-secondary)]">
                    Save meaningful quotes in Words to Remember to see your daily reflection here.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('quotes')}
                className="btn-secondary px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                {data?.quoteOfTheDay ? 'Open collection' : 'Add quote'}
              </button>
            </section>
          )}

          {/* Main 2-column grid */}
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-6">
              {widgets.schedule && (
                <section className="surface-card p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
                      Today&apos;s Schedule
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('time')}
                      className="text-xs font-medium text-[var(--accent-lavender)] hover:underline flex items-center gap-1 whitespace-nowrap"
                    >
                      Time tracker <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {data && data.todaySchedule.length > 0 ? (
                    <div className="divide-y divide-[var(--border-hairline)]">
                      {data.todaySchedule.map((a) => (
                        <div key={a.id} className="py-3 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[var(--ink-primary)] truncate">{a.title}</p>
                            <p className="text-xs text-[var(--ink-muted)] mt-0.5 capitalize">
                              {a.category.replace('_', ' ')} · {formatDuration(a.durationMinutes)}
                            </p>
                          </div>
                          <span className="font-mono text-xs tabular-nums text-[var(--ink-secondary)] shrink-0">
                            {a.startTime}–{a.endTime}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="py-6 text-center text-sm text-[var(--ink-muted)] flex flex-col items-center gap-2">
                      <Clock className="w-5 h-5 opacity-50" />
                      <span>Nothing logged yet today.</span>
                      <button
                        type="button"
                        onClick={() => onNavigate('time', true)}
                        className="text-xs font-medium text-[var(--accent-lavender)] hover:underline"
                      >
                        Log your first activity
                      </button>
                    </div>
                  )}
                </section>
              )}

              {widgets.notesDiary && (
                <section className="surface-card p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
                      Recent Diary
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('diary')}
                      className="text-xs font-medium text-[var(--accent-lavender)] hover:underline"
                    >
                      Open diary
                    </button>
                  </div>
                  {(data?.recentDiary.length || 0) === 0 ? (
                    <p className="py-6 text-center text-sm text-[var(--ink-muted)]">
                      Your recent journal entries will appear here.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--border-hairline)]">
                      {(data?.recentDiary || []).slice(0, 4).map((d) => (
                        <button
                          key={`d-${d.id}`}
                          type="button"
                          onClick={() => onNavigate('diary')}
                          className="w-full text-left py-3 hover:opacity-80 transition-opacity"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="text-sm font-medium text-[var(--ink-primary)] truncate">{d.title}</p>
                            <span className="text-xs text-[var(--ink-muted)] shrink-0">
                              {formatReadableDate(d.entryDate)}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--ink-muted)] mt-0.5 line-clamp-1">
                            Diary · {d.isLocked ? 'Private locked entry' : d.content}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {widgets.gallery && (
                <section className="surface-card p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
                      Recent Memories
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('gallery')}
                      className="text-xs font-medium text-[var(--accent-lavender)] hover:underline flex items-center gap-1"
                    >
                      Open gallery <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {data && data.recentPhotos.length > 0 ? (
                    <div className="grid grid-cols-3 gap-3">
                      {data.recentPhotos.slice(0, 6).map((img) => (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() => onNavigate('gallery')}
                          className="aspect-[4/3] rounded-xl overflow-hidden border border-[var(--border-hairline)] hover:opacity-90 transition-opacity"
                        >
                          <ProtectedImage
                            imageId={img.externalUrl ? undefined : img.id}
                            externalUrl={img.externalUrl}
                            alt={img.title}
                          />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => onNavigate('gallery', true)}
                        className="relative aspect-[16/10] rounded-xl overflow-hidden border border-[var(--border-hairline)] text-left group"
                      >
                        <img
                          src={ASSETS.galleryTravelCalm}
                          alt="Calm travel memory preview"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent flex items-end p-3">
                          <span className="text-xs font-medium text-white flex items-center gap-1">
                            <Plus className="w-3.5 h-3.5" /> Add travel memories
                          </span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('gallery', true)}
                        className="relative aspect-[16/10] rounded-xl overflow-hidden border border-[var(--border-hairline)] text-left group"
                      >
                        <img
                          src={ASSETS.galleryCozyCafe}
                          alt="Cozy café memory preview"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent flex items-end p-3">
                          <span className="text-xs font-medium text-white flex items-center gap-1">
                            <Plus className="w-3.5 h-3.5" /> Upload favourite moments
                          </span>
                        </div>
                      </button>
                    </div>
                  )}
                </section>
              )}
            </div>

            <div className="lg:col-span-5 space-y-6">
              {widgets.events && (
                <section className="surface-card p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
                      Upcoming Events
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('calendar')}
                      className="text-xs font-medium text-[var(--accent-lavender)] hover:underline"
                    >
                      Calendar
                    </button>
                  </div>
                  {data && data.upcomingEvents.length > 0 ? (
                    <div className="divide-y divide-[var(--border-hairline)]">
                      {data.upcomingEvents.map((ev) => (
                        <div key={ev.id} className="py-3 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[var(--ink-primary)] truncate">{ev.title}</p>
                            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                              {ev.category} · {ev.startTime || 'All day'}
                            </p>
                          </div>
                          <span className="font-mono text-xs tabular-nums text-[var(--ink-secondary)] shrink-0">
                            {formatReadableDate(ev.eventDate)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-5 text-center text-sm text-[var(--ink-muted)]">
                      No upcoming events yet. Add birthdays, exams, or personal plans.
                    </p>
                  )}
                </section>
              )}

              {widgets.goals && (
                <section className="surface-card p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
                      Goals &amp; Progress
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('goals')}
                      className="text-xs font-medium text-[var(--accent-lavender)] hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  {data && data.activeGoals.length > 0 ? (
                    <div className="space-y-4">
                      {data.activeGoals.slice(0, 4).map((g) => (
                        <div key={g.id}>
                          <div className="flex items-baseline justify-between gap-2 text-sm">
                            <span className="font-medium text-[var(--ink-primary)] truncate">{g.title}</span>
                            <span className="font-mono text-xs tabular-nums text-[var(--ink-muted)]">
                              {g.progress}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--accent-lavender)] transition-all"
                              style={{ width: `${g.progress}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-5 text-center text-sm text-[var(--ink-muted)]">
                      Set short-term goals, monthly challenges, or bucket-list dreams.
                    </p>
                  )}
                </section>
              )}

              {widgets.reminders && (
                <section className="surface-card p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
                      Important Reminders
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('notifications')}
                      className="text-xs font-medium text-[var(--accent-lavender)] hover:underline"
                    >
                      Center
                    </button>
                  </div>
                  {data && data.unreadReminders.length > 0 ? (
                    <div className="divide-y divide-[var(--border-hairline)]">
                      {data.unreadReminders.map((r) => (
                        <div key={r.id} className="py-2.5 flex items-start gap-2.5">
                          <Bell className="w-3.5 h-3.5 mt-1 text-[var(--accent-blush)] shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[var(--ink-primary)]">{r.title}</p>
                            <p className="text-xs text-[var(--ink-muted)] mt-0.5">{r.message}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-5 text-center text-sm text-[var(--ink-muted)]">
                      All caught up. Reminders and budget alerts will show here.
                    </p>
                  )}
                </section>
              )}
            </div>
          </div>
        </>
      )}

      <Modal
        open={widgetModalOpen}
        onClose={() => setWidgetModalOpen(false)}
        title="Customize Dashboard"
        subtitle="Choose which sections appear on your home screen."
        size="sm"
      >
        <div className="divide-y divide-[var(--border-hairline)]">
          {WIDGET_LABELS.map((w) => (
            <label
              key={w.key}
              className="flex items-center justify-between py-3 text-sm cursor-pointer"
            >
              <span className="text-[var(--ink-primary)]">{w.label}</span>
              <input
                type="checkbox"
                checked={widgets[w.key] !== false}
                onChange={() => toggleWidget(String(w.key))}
                className="w-4 h-4 accent-[var(--accent-lavender)]"
              />
            </label>
          ))}
        </div>
      </Modal>
    </div>
  );
}
