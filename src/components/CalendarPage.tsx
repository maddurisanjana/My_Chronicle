import React, { useEffect, useMemo, useState } from 'react';
import {
  addDays,
  addMonths,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Check,
  Pencil,
  Trash2,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { CalendarEvent } from '../types/index.ts';
import { formatReadableDate, todayISO } from '../lib/utils.ts';
import { ConfirmDialog, EmptyState, Modal, PageHeader, SkeletonRows } from './ui.tsx';

const EVENT_CATEGORIES = [
  'Personal',
  'Birthday',
  'Wedding',
  'Anniversary',
  'Study / Exam',
  'Appointment',
  'Meeting',
  'Travel',
  'Future Plan',
];

const OCCASION_IMAGES = {
  birthday: '/src/assets/images/calendar_birthday_cake_1798198581059.jpg',
  wedding: '/src/assets/images/calendar_wedding_couple_1798198582056.jpg',
} as const;

type EventOccasion = 'birthday' | 'wedding' | null;

function getEventOccasion(category: string, title: string): EventOccasion {
  const cat = (category || '').toLowerCase();
  const text = `${cat} ${(title || '').toLowerCase()}`;
  if (cat === 'birthday' || /\b(birthday|bday|b'day)\b/i.test(text)) {
    return 'birthday';
  }
  if (
    cat === 'wedding' ||
    cat === 'anniversary' ||
    /\b(wedding|marriage|anniversary|nikah|shaadi|engagement|bride|groom)\b/i.test(text)
  ) {
    return 'wedding';
  }
  return null;
}

function OccasionThumb({
  occasion,
  size = 'sm',
}: {
  occasion: Exclude<EventOccasion, null>;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const sizeClass = {
    xs: 'w-4 h-4 rounded-sm',
    sm: 'w-6 h-6 rounded-md',
    md: 'w-10 h-10 rounded-xl',
    lg: 'w-14 h-14 rounded-2xl',
  }[size];
  return (
    <img
      src={OCCASION_IMAGES[occasion]}
      alt={occasion === 'birthday' ? 'Birthday cake' : 'Wedding couple'}
      className={`${sizeClass} object-cover border border-[var(--border-hairline)] bg-[#FAF7F4] shrink-0`}
    />
  );
}

const REMINDER_OPTIONS = [
  { mins: 0, label: 'At time of event' },
  { mins: 15, label: '15 minutes before' },
  { mins: 30, label: '30 minutes before' },
  { mins: 60, label: '1 hour before' },
  { mins: 1440, label: '1 day before' },
];

export function CalendarPage({
  autoOpenCreate,
  onClearAutoOpen,
  onNotify,
}: {
  autoOpenCreate?: boolean;
  onClearAutoOpen?: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [view, setView] = useState<'month' | 'week' | 'day'>('month');
  const [cursorDate, setCursorDate] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState(todayISO());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CalendarEvent | null>(null);

  const [form, setForm] = useState({
    title: '',
    description: '',
    eventDate: todayISO(),
    startTime: '09:00',
    endTime: '10:00',
    category: 'Personal',
    recurrence: 'none' as CalendarEvent['recurrence'],
    isCompleted: false,
    reminderMinutes: [30] as number[],
  });

  const loadEvents = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/events');
      const data = await res.json();
      setEvents(data.events || []);
    } catch {
      onNotify('error', 'Unable to load calendar events.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEvents();
  }, []);

  useEffect(() => {
    if (autoOpenCreate) {
      openNew(selectedDay);
      onClearAutoOpen?.();
    }
  }, [autoOpenCreate]);

  const openNew = (dateStr = selectedDay) => {
    setEditing(null);
    setForm({
      title: '',
      description: '',
      eventDate: dateStr,
      startTime: '09:00',
      endTime: '10:00',
      category: 'Personal',
      recurrence: 'none',
      isCompleted: false,
      reminderMinutes: [30],
    });
    setModalOpen(true);
  };

  const openEdit = (ev: CalendarEvent) => {
    setEditing(ev);
    setForm({
      title: ev.title,
      description: ev.description || '',
      eventDate: ev.eventDate,
      startTime: ev.startTime || '09:00',
      endTime: ev.endTime || '10:00',
      category: ev.category,
      recurrence: ev.recurrence,
      isCompleted: ev.isCompleted,
      reminderMinutes: ev.reminderMinutes || [30],
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = editing ? `/api/events/${editing.id}` : '/api/events';
      const res = await authFetch(url, {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save event.');
      setModalOpen(false);
      onNotify('success', editing ? 'Event updated.' : 'Event & reminders saved.');
      loadEvents();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save event.');
    }
  };

  const toggleCompleted = async (ev: CalendarEvent) => {
    try {
      await authFetch(`/api/events/${ev.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...ev, isCompleted: !ev.isCompleted }),
      });
      loadEvents();
    } catch {
      onNotify('error', 'Unable to update event status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await authFetch(`/api/events/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      onNotify('success', 'Event deleted.');
      loadEvents();
    } catch {
      onNotify('error', 'Unable to delete event.');
    }
  };

  const toggleReminder = (mins: number) => {
    setForm((prev) => ({
      ...prev,
      reminderMinutes: prev.reminderMinutes.includes(mins)
        ? prev.reminderMinutes.filter((m) => m !== mins)
        : [...prev.reminderMinutes, mins].sort((a, b) => a - b),
    }));
  };

  const monthDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(cursorDate));
    const end = endOfWeek(endOfMonth(cursorDate));
    const days: Date[] = [];
    let d = start;
    while (d <= end) {
      days.push(d);
      d = addDays(d, 1);
    }
    return days;
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const start = startOfWeek(new Date(`${selectedDay}T00:00:00`));
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [selectedDay]);

  const eventsByDate = (dateStr: string) => events.filter((e) => e.eventDate === dateStr);
  const selectedDayEvents = eventsByDate(selectedDay);
  const today = todayISO();
  const overdueEvents = events.filter((e) => !e.isCompleted && e.eventDate < today);

  return (
    <div className="space-y-6 animate-enter">
      <PageHeader
        title="Personal Calendar"
        subtitle="Birthdays, exams, appointments, recurring plans, and custom reminders."
        action={
          <button
            type="button"
            onClick={() => openNew(selectedDay)}
            className="btn-primary px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> Add Event
          </button>
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCursorDate(subMonths(cursorDate, 1))}
            className="p-2 rounded-lg btn-secondary"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <h2 className="font-display text-2xl font-semibold min-w-[170px] text-center">
            {format(cursorDate, 'MMMM yyyy')}
          </h2>
          <button
            type="button"
            onClick={() => setCursorDate(addMonths(cursorDate, 1))}
            className="p-2 rounded-lg btn-secondary"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              setCursorDate(now);
              setSelectedDay(todayISO());
            }}
            className="px-3 py-1.5 rounded-lg btn-secondary text-xs font-medium ml-1"
          >
            Today
          </button>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] self-start">
          {(['month', 'week', 'day'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg capitalize ${
                view === v
                  ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <SkeletonRows count={5} />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8">
            {view === 'month' && (
              <div className="surface-card overflow-hidden">
                <div className="grid grid-cols-7 border-b border-[var(--border-hairline)] text-center text-xs text-[var(--ink-muted)] py-2.5">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                    <div key={d}>{d}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7">
                  {monthDays.map((day) => {
                    const iso = format(day, 'yyyy-MM-dd');
                    const dayEvs = eventsByDate(iso);
                    const isSelected = iso === selectedDay;
                    const isToday = isSameDay(day, new Date());
                    const inMonth = isSameMonth(day, cursorDate);
                    const dayOccasion: EventOccasion = dayEvs.reduce<EventOccasion>(
                      (found, ev) => found || getEventOccasion(ev.category, ev.title),
                      null
                    );
                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => setSelectedDay(iso)}
                        className={`min-h-[82px] p-2 border-b border-r border-[var(--border-hairline)] text-left flex flex-col gap-1 transition-colors ${
                          isSelected
                            ? 'bg-[var(--bg-lavender)]/70'
                            : dayOccasion === 'birthday'
                            ? 'bg-[var(--bg-blush)]/45 hover:bg-[var(--bg-blush)]/70'
                            : dayOccasion === 'wedding'
                            ? 'bg-[var(--bg-lavender)]/35 hover:bg-[var(--bg-lavender)]/60'
                            : 'hover:bg-[var(--bg-subtle)]/50'
                        } ${!inMonth ? 'opacity-40' : ''}`}
                      >
                        <div className="w-full flex items-center justify-between gap-1">
                          <span
                            className={`text-xs font-mono tabular-nums w-6 h-6 flex items-center justify-center rounded-full ${
                              isToday
                                ? 'bg-[var(--accent-lavender)] text-white font-semibold'
                                : 'text-[var(--ink-secondary)]'
                            }`}
                          >
                            {format(day, 'd')}
                          </span>
                          {dayOccasion && <OccasionThumb occasion={dayOccasion} size="sm" />}
                        </div>
                        <div className="space-y-0.5 w-full">
                          {dayEvs.slice(0, 2).map((ev) => {
                            const occ = getEventOccasion(ev.category, ev.title);
                            return (
                              <div
                                key={ev.id}
                                className={`text-[11px] flex items-center gap-1 truncate px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-primary)] ${
                                  ev.isCompleted ? 'line-through opacity-55' : ''
                                }`}
                              >
                                {occ && <OccasionThumb occasion={occ} size="xs" />}
                                <span className="truncate">{ev.title}</span>
                              </div>
                            );
                          })}
                          {dayEvs.length > 2 && (
                            <div className="text-[10px] text-[var(--ink-muted)] pl-1">
                              +{dayEvs.length - 2} more
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {view === 'week' && (
              <div className="surface-card divide-y divide-[var(--border-hairline)]">
                {weekDays.map((day) => {
                  const iso = format(day, 'yyyy-MM-dd');
                  const dayEvs = eventsByDate(iso);
                  return (
                    <div key={iso} className="p-4 flex flex-col sm:flex-row gap-4">
                      <button
                        type="button"
                        onClick={() => setSelectedDay(iso)}
                        className="w-28 shrink-0 text-left"
                      >
                        <div className="text-xs text-[var(--ink-muted)]">{format(day, 'EEEE')}</div>
                        <div className="font-display text-xl font-semibold">{format(day, 'd MMM')}</div>
                      </button>
                      <div className="flex-1 space-y-2">
                        {dayEvs.length === 0 ? (
                          <p className="text-xs text-[var(--ink-muted)] pt-1">No events scheduled.</p>
                        ) : (
                          dayEvs.map((ev) => {
                            const occ = getEventOccasion(ev.category, ev.title);
                            return (
                              <div
                                key={ev.id}
                                className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[var(--bg-subtle)]"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  {occ && <OccasionThumb occasion={occ} size="md" />}
                                  <div className="min-w-0">
                                    <p className={`text-sm font-medium truncate ${ev.isCompleted ? 'line-through opacity-60' : ''}`}>
                                      {ev.title}
                                    </p>
                                    <p className="text-xs text-[var(--ink-muted)]">
                                      {ev.startTime}–{ev.endTime} · {ev.category}
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openEdit(ev)}
                                  className="text-xs text-[var(--accent-lavender)] hover:underline shrink-0"
                                >
                                  Edit
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {view === 'day' && (
              <div className="surface-card p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-display text-2xl font-semibold">{formatReadableDate(selectedDay)}</h3>
                  <button
                    type="button"
                    onClick={() => openNew(selectedDay)}
                    className="btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium"
                  >
                    + Add on this day
                  </button>
                </div>
                {selectedDayEvents.length === 0 ? (
                  <EmptyState
                    icon={<CalendarDays className="w-5 h-5" />}
                    title="Quiet day"
                    description="No events scheduled on this date."
                    actionLabel="Schedule Event"
                    onAction={() => openNew(selectedDay)}
                  />
                ) : (
                  <div className="divide-y divide-[var(--border-hairline)]">
                    {selectedDayEvents.map((ev) => {
                      const occ = getEventOccasion(ev.category, ev.title);
                      return (
                        <div key={ev.id} className="py-4 flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={() => toggleCompleted(ev)}
                              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                ev.isCompleted
                                  ? 'bg-[var(--accent-lavender)] border-[var(--accent-lavender)] text-white'
                                  : 'border-[var(--border-hairline)]'
                              }`}
                              aria-label="Toggle completed"
                            >
                              {ev.isCompleted && <Check className="w-3 h-3" />}
                            </button>
                            {occ && <OccasionThumb occasion={occ} size="lg" />}
                            <div className="min-w-0">
                              <p className={`text-sm font-medium ${ev.isCompleted ? 'line-through opacity-60' : ''}`}>
                                {ev.title}
                              </p>
                              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                                {ev.startTime}–{ev.endTime} · {ev.category}
                                {ev.recurrence !== 'none' ? ` · Repeats ${ev.recurrence}` : ''}
                              </p>
                              {ev.description && (
                                <p className="text-xs text-[var(--ink-secondary)] mt-1">{ev.description}</p>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button type="button" onClick={() => openEdit(ev)} className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)]">
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => setDeleteTarget(ev)} className="p-1.5 rounded-lg hover:bg-[var(--bg-blush)] text-[var(--ink-muted)] hover:text-[#B4535E]">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Day Detail & Overdue Sidebar */}
          <div className="lg:col-span-4 space-y-5">
            <section className="surface-card p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-xl font-semibold">{formatReadableDate(selectedDay)}</h3>
                <button
                  type="button"
                  onClick={() => openNew(selectedDay)}
                  className="text-xs font-medium text-[var(--accent-lavender)] hover:underline"
                >
                  + Add
                </button>
              </div>
              {selectedDayEvents.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)] py-4">No events scheduled on this day.</p>
              ) : (
                <div className="divide-y divide-[var(--border-hairline)]">
                  {selectedDayEvents.map((ev) => {
                    const occ = getEventOccasion(ev.category, ev.title);
                    return (
                      <div key={ev.id} className="py-3 flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleCompleted(ev)}
                            className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              ev.isCompleted
                                ? 'bg-[var(--accent-lavender)] border-[var(--accent-lavender)] text-white'
                                : 'border-[var(--border-hairline)]'
                            }`}
                          >
                            {ev.isCompleted && <Check className="w-2.5 h-2.5" />}
                          </button>
                          {occ && <OccasionThumb occasion={occ} size="md" />}
                          <div className="min-w-0">
                            <p className={`text-sm font-medium truncate ${ev.isCompleted ? 'line-through opacity-60' : ''}`}>
                              {ev.title}
                            </p>
                            <p className="text-xs text-[var(--ink-muted)]">
                              {ev.startTime || 'All day'} · {ev.category}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button type="button" onClick={() => openEdit(ev)} className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => setDeleteTarget(ev)} className="p-1 text-[var(--ink-muted)] hover:text-[#B4535E]">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {overdueEvents.length > 0 && (
              <section className="surface-card p-5 border-[#EBC6CC] dark:border-[#63363F]">
                <h3 className="font-display text-lg font-semibold text-[#9D434E] dark:text-[#F0BAC2] mb-2">
                  Overdue ({overdueEvents.length})
                </h3>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {overdueEvents.slice(0, 5).map((ev) => (
                    <div key={ev.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium">{ev.title}</span>
                      <button
                        type="button"
                        onClick={() => toggleCompleted(ev)}
                        className="text-[var(--accent-lavender)] hover:underline shrink-0"
                      >
                        Mark done
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Event' : 'Add Personal Event'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Event Title</label>
            <input
              type="text"
              required
              placeholder="e.g., Mom's Birthday, Data Structures Exam"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="input-field w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Date</label>
              <input
                type="date"
                required
                value={form.eventDate}
                onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Start</label>
              <input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">End</label>
              <input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm"
              >
                {EVENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Repeat</label>
              <select
                value={form.recurrence}
                onChange={(e) => setForm({ ...form, recurrence: e.target.value as CalendarEvent['recurrence'] })}
                className="input-field w-full px-3 py-2 text-sm"
              >
                <option value="none">Does not repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>

          {(() => {
            const previewOcc = getEventOccasion(form.category, form.title);
            if (!previewOcc) return null;
            return (
              <div className="flex items-center gap-3 p-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                <OccasionThumb occasion={previewOcc} size="lg" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--ink-primary)]">
                    {previewOcc === 'birthday' ? 'Birthday cake illustration enabled' : 'Wedding couple illustration enabled'}
                  </p>
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    This artwork will appear automatically on your calendar date and event card.
                  </p>
                </div>
              </div>
            );
          })()}

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-2">Reminders</label>
            <div className="flex flex-wrap gap-2">
              {REMINDER_OPTIONS.map((opt) => {
                const active = form.reminderMinutes.includes(opt.mins);
                return (
                  <button
                    key={opt.mins}
                    type="button"
                    onClick={() => toggleReminder(opt.mins)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-[var(--bg-lavender)] border-[var(--accent-lavender)] text-[var(--accent-lavender)]'
                        : 'border-[var(--border-hairline)] text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="input-field w-full px-3 py-2 text-sm resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm font-medium">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
              {editing ? 'Save Changes' : 'Save Event'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Event"
        message={`Delete "${deleteTarget?.title}" and its reminders?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
