import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Clock,
  Pencil,
  Trash2,
  Flame,
  BellRing,
  Play,
  Square,
  Volume2,
  VolumeX,
  Check,
  SlidersHorizontal,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { authFetch } from '../lib/firebase.ts';
import type { Activity, TimeGoalSettings } from '../types/index.ts';
import {
  formatDuration,
  formatReadableDate,
  todayISO,
  triggerBrowserNotification,
} from '../lib/utils.ts';
import { ConfirmDialog, EmptyState, Modal, PageHeader, SkeletonRows } from './ui.tsx';
import { GrowingPlant, getPlantStageLabel } from './GrowingPlant.tsx';

const CATEGORIES = [
  { id: 'wake_up', label: 'Wake Up', color: '#D4A373' },
  { id: 'sleep', label: 'Sleep', color: '#8C84A8' },
  { id: 'study', label: 'Study', color: '#746194' },
  { id: 'work', label: 'Work', color: '#6E7FA0' },
  { id: 'exercise', label: 'Exercise', color: '#5C7D6C' },
  { id: 'leisure', label: 'Leisure', color: '#B86F7D' },
  { id: 'screen', label: 'Screen Time', color: '#A87537' },
  { id: 'custom', label: 'Custom', color: '#8A807D' },
];

const SCOPE_OPTIONS = [
  { id: 'all', label: 'All Tracked Time' },
  { id: 'study', label: 'Study' },
  { id: 'work', label: 'Work' },
  { id: 'exercise', label: 'Exercise' },
  { id: 'screen', label: 'Screen Time' },
  { id: 'leisure', label: 'Leisure' },
];

const catColor = (id: string) => CATEGORIES.find((c) => c.id === id)?.color || '#746194';
const catLabel = (id: string) => CATEGORIES.find((c) => c.id === id)?.label || id.replace('_', ' ');

function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// Gentle Web Audio chime sequence (works offline, zero external audio assets)
function playAlarmChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99, 659.25];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.22;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  } catch {
    // Browser autoplay policy may block audio before interaction
  }
}

interface RecentDay {
  date: string;
  minutes: number;
  completed: boolean;
}

export function TimeTrackerPage({
  autoOpenCreate,
  onClearAutoOpen,
  onNotify,
}: {
  autoOpenCreate?: boolean;
  onClearAutoOpen?: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [range, setRange] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Activity | null>(null);

  // Daily time limit, live alarm & streak state
  const [timeGoal, setTimeGoal] = useState<TimeGoalSettings>({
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
  });
  const [todayGoalMinutes, setTodayGoalMinutes] = useState(0);
  const [todayGoalCompleted, setTodayGoalCompleted] = useState(false);
  const [recentDays, setRecentDays] = useState<RecentDay[]>([]);
  const [limitModalOpen, setLimitModalOpen] = useState(false);
  const [limitDraft, setLimitDraft] = useState({ hours: 2, minutes: 0, scopeCategory: 'study', alarmEnabled: true });

  const [remainingSeconds, setRemainingSeconds] = useState(120 * 60);
  const [timerMaximized, setTimerMaximized] = useState(false);
  const [alarmRinging, setAlarmRinging] = useState(false);
  const [alarmReason, setAlarmReason] = useState('');
  const alarmIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const alarmHandledRef = useRef<string | null>(null);

  const [form, setForm] = useState({
    activityDate: todayISO(),
    title: '',
    category: 'study',
    startTime: '09:00',
    endTime: '11:00',
    notes: '',
  });

  const stopAlarm = useCallback(() => {
    setAlarmRinging(false);
    if (alarmIntervalRef.current) {
      clearInterval(alarmIntervalRef.current);
      alarmIntervalRef.current = null;
    }
  }, []);

  const startAlarm = useCallback(
    (reason: string, shouldPlaySound: boolean) => {
      setAlarmReason(reason);
      setAlarmRinging(true);
      if (shouldPlaySound) {
        playAlarmChime();
        if (alarmIntervalRef.current) clearInterval(alarmIntervalRef.current);
        alarmIntervalRef.current = setInterval(playAlarmChime, 3200);
      }
      triggerBrowserNotification('My Chronicle — Time Limit Reached', reason, `time-alarm-${todayISO()}`);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (alarmIntervalRef.current) clearInterval(alarmIntervalRef.current);
    };
  }, []);

  useEffect(() => {
    if (!timerMaximized) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !limitModalOpen && !modalOpen && !deleteTarget) {
        setTimerMaximized(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [timerMaximized, limitModalOpen, modalOpen, deleteTarget]);

  const loadTimeGoal = useCallback(
    async (checkThresholdAlarm = false) => {
      try {
        const res = await authFetch('/api/time-goal');
        if (!res.ok) return;
        const data = await res.json();
        const tg: TimeGoalSettings = data.timeGoal;
        setTimeGoal(tg);
        setTodayGoalMinutes(data.todayMinutes || 0);
        setTodayGoalCompleted(Boolean(data.todayCompleted));
        setRecentDays(data.recentDays || []);
        setLimitDraft({
          hours: Math.floor((tg.dailyLimitMinutes || 120) / 60),
          minutes: (tg.dailyLimitMinutes || 120) % 60,
          scopeCategory: tg.scopeCategory || 'study',
          alarmEnabled: tg.alarmEnabled !== false,
        });

        // Trigger alarm if logged today's minutes just hit or crossed daily limit
        const today = todayISO();
        if (
          checkThresholdAlarm &&
          tg.alarmEnabled &&
          data.todayMinutes >= tg.dailyLimitMinutes &&
          tg.lastAlarmDate !== today
        ) {
          startAlarm(
            `You reached your ${formatDuration(tg.dailyLimitMinutes)} daily limit for ${tg.scopeCategory === 'all' ? 'total tracked time' : catLabel(tg.scopeCategory)}. Your streak is now ${tg.currentStreak} day${tg.currentStreak === 1 ? '' : 's'}!`,
            true
          );
          await authFetch('/api/time-goal', {
            method: 'PUT',
            body: JSON.stringify({ lastAlarmDate: today }),
          });
        }
      } catch {
        // Silent fail if goal endpoint briefly unreachable
      }
    },
    [startAlarm]
  );

  const loadActivities = async (checkThresholdAlarm = false) => {
    setLoading(true);
    try {
      let query = `?date=${selectedDate}`;
      if (range === 'weekly') {
        const end = new Date(`${selectedDate}T00:00:00`);
        const start = new Date(end.getTime() - 6 * 24 * 60 * 60 * 1000);
        query = `?start=${start.toISOString().slice(0, 10)}&end=${selectedDate}`;
      } else if (range === 'monthly') {
        const m = selectedDate.slice(0, 7);
        query = `?start=${m}-01&end=${m}-31`;
      }
      const res = await authFetch(`/api/activities${query}`);
      const data = await res.json();
      setActivities(data.activities || []);
      await loadTimeGoal(checkThresholdAlarm);
    } catch {
      onNotify('error', 'Unable to load time tracker records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadActivities(false);
  }, [selectedDate, range]);

  useEffect(() => {
    if (autoOpenCreate) {
      openNew();
      onClearAutoOpen?.();
    }
  }, [autoOpenCreate]);

  // Live countdown ticker synced to persisted activeTimerStart
  useEffect(() => {
    const limitSec = Math.max(60, (timeGoal.dailyLimitMinutes || 120) * 60);
    if (!timeGoal.activeTimerStart) {
      setRemainingSeconds(limitSec);
      alarmHandledRef.current = null;
      return;
    }

    const tick = async () => {
      const startMs = new Date(timeGoal.activeTimerStart!).getTime();
      const elapsedSec = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
      const rem = limitSec - elapsedSec;
      setRemainingSeconds(Math.max(0, rem));

      if (rem <= 0 && alarmHandledRef.current !== timeGoal.activeTimerStart) {
        alarmHandledRef.current = timeGoal.activeTimerStart;
        try {
          const res = await authFetch('/api/time-goal/complete', {
            method: 'POST',
            body: JSON.stringify({
              logActivity: true,
              title: timeGoal.activeTimerLabel || `${timeGoal.scopeCategory === 'all' ? 'Daily Focus' : catLabel(timeGoal.scopeCategory)} Session`,
              durationMinutes: timeGoal.dailyLimitMinutes || 120,
            }),
          });
          const data = await res.json();
          const newStreak = data.timeGoal?.currentStreak ?? timeGoal.currentStreak + 1;
          startAlarm(
            `Time is up! ${formatDuration(timeGoal.dailyLimitMinutes)} completed and logged. Your streak is now ${newStreak} day${newStreak === 1 ? '' : 's'}.`,
            timeGoal.alarmEnabled
          );
          loadActivities(false);
        } catch {
          startAlarm(`Your ${formatDuration(timeGoal.dailyLimitMinutes)} timer has finished!`, timeGoal.alarmEnabled);
        }
      }
    };

    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [timeGoal.activeTimerStart, timeGoal.dailyLimitMinutes, timeGoal.alarmEnabled, timeGoal.scopeCategory, startAlarm]);

  const handleStartTimer = async () => {
    try {
      const nowIso = new Date().toISOString();
      const label = `${timeGoal.scopeCategory === 'all' ? 'Daily Focus' : catLabel(timeGoal.scopeCategory)} Timer`;
      const res = await authFetch('/api/time-goal', {
        method: 'PUT',
        body: JSON.stringify({ activeTimerStart: nowIso, activeTimerLabel: label }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not start timer.');
      setTimeGoal(data.timeGoal);
      // Warm up notification permission gently when user interacts
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
      onNotify('success', `Alarm timer started for ${formatDuration(timeGoal.dailyLimitMinutes)}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to start timer.');
    }
  };

  const handleStopTimer = async () => {
    try {
      const res = await authFetch('/api/time-goal', {
        method: 'PUT',
        body: JSON.stringify({ activeTimerStart: null, activeTimerLabel: null }),
      });
      const data = await res.json();
      if (res.ok) setTimeGoal(data.timeGoal);
      stopAlarm();
      onNotify('success', 'Timer stopped.');
    } catch {
      onNotify('error', 'Unable to stop timer.');
    }
  };

  const saveLimit = async (maximizeAfter = false) => {
    const totalMins = Math.max(1, Number(limitDraft.hours) * 60 + Number(limitDraft.minutes));
    try {
      const res = await authFetch('/api/time-goal', {
        method: 'PUT',
        body: JSON.stringify({
          dailyLimitMinutes: totalMins,
          scopeCategory: limitDraft.scopeCategory,
          alarmEnabled: limitDraft.alarmEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invalid time limit.');
      setLimitModalOpen(false);
      setTimeGoal(data.timeGoal);
      if (maximizeAfter) setTimerMaximized(true);
      onNotify('success', `Daily time limit set to ${formatDuration(totalMins)}.`);
      loadTimeGoal(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update time limit.');
    }
  };

  const handleSaveLimit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveLimit(false);
  };

  const applyPreset = async (mins: number) => {
    setLimitDraft((p) => ({ ...p, hours: Math.floor(mins / 60), minutes: mins % 60 }));
  };

  const handleTestAlarm = () => {
    startAlarm(
      `Alarm preview for your ${formatDuration(timeGoal.dailyLimitMinutes)} daily limit. When your timer finishes, you will hear this chime and earn your streak.`,
      true
    );
  };

  const openNew = () => {
    setEditing(null);
    setForm({
      activityDate: selectedDate,
      title: '',
      category: 'study',
      startTime: '09:00',
      endTime: '10:30',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (a: Activity) => {
    setEditing(a);
    setForm({
      activityDate: a.activityDate,
      title: a.title,
      category: a.category,
      startTime: a.startTime,
      endTime: a.endTime,
      notes: a.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const url = editing ? `/api/activities/${editing.id}` : '/api/activities';
      const method = editing ? 'PUT' : 'POST';
      const res = await authFetch(url, { method, body: JSON.stringify(form) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save activity.');
      setModalOpen(false);
      onNotify('success', editing ? 'Activity updated.' : 'Activity logged.');
      loadActivities(true);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save activity.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await authFetch(`/api/activities/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      onNotify('success', 'Activity deleted.');
      loadActivities(false);
    } catch {
      onNotify('error', 'Unable to delete activity.');
    }
  };

  const summary = useMemo(() => {
    return activities.reduce(
      (acc, a) => {
        const m = a.durationMinutes;
        acc.total += m;
        if (a.category === 'study' || a.category === 'work') acc.productive += m;
        else if (a.category === 'sleep') acc.sleep += m;
        else if (a.category === 'leisure' || a.category === 'screen') acc.leisure += m;
        else if (a.category === 'exercise') acc.exercise += m;
        return acc;
      },
      { total: 0, productive: 0, sleep: 0, leisure: 0, exercise: 0 }
    );
  }, [activities]);

  const byCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of activities) {
      map[a.category] = (map[a.category] || 0) + a.durationMinutes;
    }
    return Object.entries(map).map(([cat, mins]) => ({
      name: catLabel(cat),
      minutes: mins,
      hours: Number((mins / 60).toFixed(2)),
      color: catColor(cat),
    }));
  }, [activities]);

  const byDate = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of activities) {
      map[a.activityDate] = (map[a.activityDate] || 0) + a.durationMinutes;
    }
    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, mins]) => ({
        date: date.slice(5),
        hours: Number((mins / 60).toFixed(1)),
      }));
  }, [activities]);

  const limitPct = Math.min(100, Math.round((todayGoalMinutes / Math.max(1, timeGoal.dailyLimitMinutes)) * 100));
  const timerRunning = Boolean(timeGoal.activeTimerStart);
  const limitSeconds = Math.max(60, (timeGoal.dailyLimitMinutes || 120) * 60);
  const timerProgress = alarmRinging
    ? 1
    : timerRunning
    ? Math.min(1, Math.max(0, (limitSeconds - remainingSeconds) / limitSeconds))
    : Math.min(1, Math.max(0, todayGoalMinutes / Math.max(1, timeGoal.dailyLimitMinutes)));
  const timerElapsedPct = Math.round(timerProgress * 100);
  const plantStage = getPlantStageLabel(timerProgress, alarmRinging);
  const ringRadius = 148;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - timerProgress);

  return (
    <div className="space-y-6 animate-enter">
      <PageHeader
        title="Daily Time Tracker"
        subtitle="Set a daily time limit with an automatic alarm, earn daily streaks, and review how you spend your hours."
        action={
          <button
            type="button"
            onClick={openNew}
            className="btn-primary px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> Log Activity
          </button>
        }
      />

      {/* Daily Streak & Alarm Timer Panel */}
      <section className="surface-card p-6 grid lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs text-[var(--ink-muted)]">
                Daily Streak · {timeGoal.scopeCategory === 'all' ? 'All Tracked Time' : catLabel(timeGoal.scopeCategory)}
              </p>
              <div className="flex items-baseline gap-3 mt-1">
                <span className="inline-flex items-center gap-1.5 font-mono text-3xl font-semibold tabular-nums text-[var(--ink-primary)]">
                  <Flame className={`w-6 h-6 ${timeGoal.currentStreak > 0 ? 'text-[var(--accent-blush)]' : 'text-[var(--ink-muted)]'}`} />
                  {timeGoal.currentStreak}
                </span>
                <span className="text-sm text-[var(--ink-secondary)]">
                  day{timeGoal.currentStreak === 1 ? '' : 's'}
                </span>
                <span className="text-xs text-[var(--ink-muted)]">
                  · Best: <span className="font-mono tabular-nums">{timeGoal.longestStreak}</span> days
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLimitModalOpen(true)}
              className="btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" /> Set Limit
            </button>
          </div>

          {/* Daily progress bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--ink-secondary)]">
                Today&apos;s progress
                {todayGoalCompleted && (
                  <span className="ml-2 inline-flex items-center gap-0.5 text-[var(--accent-sage)] font-medium">
                    <Check className="w-3.5 h-3.5" /> Goal reached
                  </span>
                )}
              </span>
              <span className="font-mono tabular-nums text-[var(--ink-muted)]">
                {formatDuration(todayGoalMinutes)} / {formatDuration(timeGoal.dailyLimitMinutes)}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  todayGoalCompleted ? 'bg-[var(--accent-sage)]' : 'bg-[var(--accent-lavender)]'
                }`}
                style={{ width: `${limitPct}%` }}
              />
            </div>
          </div>

          {/* Last 7 days streak strip */}
          <div className="flex items-center gap-2 pt-1">
            {recentDays.map((d) => {
              const dayLetter = new Date(`${d.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 2);
              return (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-1" title={`${formatReadableDate(d.date)}: ${formatDuration(d.minutes)}`}>
                  <div
                    className={`w-full h-7 rounded-lg border flex items-center justify-center transition-colors ${
                      d.completed
                        ? 'bg-[var(--accent-lavender)] border-[var(--accent-lavender)] text-white'
                        : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--ink-muted)]'
                    }`}
                  >
                    {d.completed && <Check className="w-3.5 h-3.5" />}
                  </div>
                  <span className="text-[10px] text-[var(--ink-muted)]">{dayLetter}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live countdown timer & alarm controls */}
        <div className="lg:col-span-6 lg:pl-6 lg:border-l border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div>
            <p className="text-xs text-[var(--ink-muted)] flex items-center gap-1.5">
              {timeGoal.alarmEnabled ? <Volume2 className="w-3.5 h-3.5 text-[var(--accent-lavender)]" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{timerRunning ? 'Timer running — alarm armed' : `Limit alarm (${formatDuration(timeGoal.dailyLimitMinutes)})`}</span>
            </p>
            <button
              type="button"
              onClick={() => setTimerMaximized(true)}
              title="Click to maximize timer"
              className="group text-left font-mono text-4xl sm:text-5xl font-medium tabular-nums tracking-tight text-[var(--ink-primary)] mt-1 hover:text-[var(--accent-lavender)] transition-colors"
            >
              {formatCountdown(remainingSeconds)}
            </button>
            <button
              type="button"
              onClick={handleTestAlarm}
              className="mt-2 text-xs text-[var(--accent-lavender)] hover:underline inline-flex items-center gap-1"
            >
              <BellRing className="w-3 h-3" /> Test alarm sound
            </button>
          </div>

          <div className="flex sm:flex-col gap-2 shrink-0">
            {timerRunning ? (
              <button
                type="button"
                onClick={handleStopTimer}
                className="px-5 py-2.5 rounded-xl bg-[#B4535E] text-white hover:bg-[#9D434E] text-sm font-medium flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
              >
                <Square className="w-4 h-4 fill-current" /> Stop Timer
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartTimer}
                className="btn-primary px-5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" /> Start {formatDuration(timeGoal.dailyLimitMinutes)} Timer
              </button>
            )}
            <button
              type="button"
              onClick={() => setTimerMaximized(true)}
              className="btn-secondary px-4 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Maximize2 className="w-3.5 h-3.5" /> Fullscreen Timer
            </button>
          </div>
        </div>
      </section>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] self-start">
          {(['daily', 'weekly', 'monthly'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors whitespace-nowrap ${
                range === r
                  ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        <input
          type="date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
          className="input-field px-3.5 py-2 text-sm tabular-nums self-start sm:self-auto"
        />
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Productive Hours', value: formatDuration(summary.productive), sub: 'Study & work' },
          { label: 'Sleep Duration', value: formatDuration(summary.sleep), sub: 'Rest recorded' },
          { label: 'Leisure & Screen', value: formatDuration(summary.leisure), sub: 'Breaks & screen time' },
          { label: 'Total Tracked', value: formatDuration(summary.total), sub: `Exercise · ${formatDuration(summary.exercise)}` },
        ].map((kpi) => (
          <div key={kpi.label} className="surface-card p-5">
            <p className="text-xs text-[var(--ink-muted)]">{kpi.label}</p>
            <p className="font-mono text-2xl font-medium tabular-nums text-[var(--ink-primary)] mt-1">
              {kpi.value}
            </p>
            <p className="text-xs text-[var(--ink-muted)] mt-1.5">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Charts */}
      {activities.length > 0 && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 surface-card p-6">
            <h3 className="font-display text-xl font-semibold mb-4">
              {range === 'daily' ? 'Hours by Category' : 'Hours Tracked Over Time'}
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {range === 'daily' ? (
                  <BarChart data={byCategory}>
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#786c68' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 12, fill: '#786c68' }} axisLine={false} tickLine={false} unit="h" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-hairline)',
                        borderRadius: 10,
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="hours" radius={[6, 6, 0, 0]} fill="#746194">
                      {byCategory.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                ) : (
                  <BarChart data={byDate}>
                    <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#786c68' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 12, fill: '#786c68' }} axisLine={false} tickLine={false} unit="h" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-hairline)',
                        borderRadius: 10,
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="hours" radius={[6, 6, 0, 0]} fill="#746194" />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 surface-card p-6">
            <h3 className="font-display text-xl font-semibold mb-4">Time Breakdown</h3>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={byCategory}
                    dataKey="minutes"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={2}
                  >
                    {byCategory.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => formatDuration(Number(val))} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
              {byCategory.map((c) => (
                <div key={c.name} className="flex items-center justify-between gap-2 text-[var(--ink-secondary)]">
                  <span className="flex items-center gap-1.5 truncate">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: c.color }} />
                    {c.name}
                  </span>
                  <span className="font-mono tabular-nums">{formatDuration(c.minutes)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Timeline List */}
      {loading ? (
        <SkeletonRows count={4} />
      ) : activities.length === 0 ? (
        <EmptyState
          icon={<Clock className="w-5 h-5" />}
          title="No activities logged yet"
          description="Track your wake-up time, focused study sessions, workouts, breaks, and sleep — or start your daily streak timer above."
          actionLabel="Log First Activity"
          onAction={openNew}
        />
      ) : (
        <section className="surface-card overflow-hidden">
          <div className="px-6 py-4 border-b border-[var(--border-hairline)]">
            <h3 className="font-display text-xl font-semibold">
              {range === 'daily' ? `Timeline for ${formatReadableDate(selectedDate)}` : 'Activity Log'}
            </h3>
          </div>
          <div className="divide-y divide-[var(--border-hairline)]">
            {activities.map((a) => (
              <div
                key={a.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--bg-subtle)]/50 transition-colors"
              >
                <div className="flex items-start gap-4 min-w-0">
                  <div className="font-mono text-xs tabular-nums text-[var(--ink-muted)] pt-0.5 w-24 shrink-0">
                    {a.startTime}–{a.endTime}
                    {range !== 'daily' && (
                      <div className="text-[11px] mt-0.5">{a.activityDate.slice(5)}</div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--ink-primary)] truncate">{a.title}</p>
                    <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                      <span style={{ color: catColor(a.category) }} className="font-medium capitalize">
                        {catLabel(a.category)}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatDuration(a.durationMinutes)}</span>
                      {a.notes && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{a.notes}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 self-end sm:self-center shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(a)}
                    className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                    aria-label="Edit activity"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(a)}
                    className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[#B4535E] hover:bg-[var(--bg-blush)]"
                    aria-label="Delete activity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Maximized Focus Timer Overlay */}
      {timerMaximized && (
        <div
          className="fixed inset-0 z-40 bg-[var(--bg-canvas)] flex flex-col animate-enter"
          role="dialog"
          aria-modal="true"
          aria-label="Maximized daily limit timer"
        >
          {/* Top Bar */}
          <div className="flex items-center justify-between gap-4 px-5 sm:px-8 py-4 border-b border-[var(--border-hairline)]">
            <div className="min-w-0">
              <p className="text-xs text-[var(--ink-muted)] truncate flex items-center gap-1.5">
                {timeGoal.alarmEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-[var(--accent-lavender)] shrink-0" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {timeGoal.scopeCategory === 'all' ? 'All Tracked Time' : catLabel(timeGoal.scopeCategory)} · Limit {formatDuration(timeGoal.dailyLimitMinutes)}
                </span>
              </p>
              <p className="font-display text-xl font-semibold text-[var(--ink-primary)] truncate">
                {timerRunning ? 'Focus Session in Progress' : 'Daily Limit Timer'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLimitModalOpen(true)}
                className="btn-secondary px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" /> Set Limit
              </button>
              <button
                type="button"
                onClick={() => setTimerMaximized(false)}
                className="btn-secondary px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                aria-label="Minimize timer"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Minimize</span>
              </button>
            </div>
          </div>

          {/* Center Growing Plant Ring & Countdown */}
          <div className="flex-1 flex flex-col items-center justify-center px-6 py-6 overflow-y-auto">
            <div className="relative w-64 h-64 sm:w-80 sm:h-80 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 320 320" aria-hidden="true">
                <circle
                  cx="160"
                  cy="160"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--bg-subtle)"
                  strokeWidth="8"
                />
                <circle
                  cx="160"
                  cy="160"
                  r={ringRadius}
                  fill="none"
                  stroke={
                    alarmRinging
                      ? 'var(--accent-blush)'
                      : timerProgress >= 0.99
                      ? 'var(--accent-sage)'
                      : 'var(--accent-lavender)'
                  }
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-500 ease-out"
                />
              </svg>

              <div className="absolute inset-0 flex items-center justify-center p-7 sm:p-8">
                <GrowingPlant
                  progress={timerProgress}
                  bloomed={alarmRinging}
                  className="w-full h-full drop-shadow-sm"
                />
              </div>
            </div>

            {/* Countdown & Growth Status */}
            <div className="mt-5 text-center space-y-1.5">
              {alarmRinging ? (
                <>
                  <div className="inline-flex items-center gap-2 text-[var(--accent-blush)]">
                    <BellRing className="w-5 h-5 animate-pulse" />
                    <span className="font-display text-3xl sm:text-4xl font-semibold text-[var(--ink-primary)]">
                      Fully Bloomed — Time&apos;s Up!
                    </span>
                  </div>
                  <p className="text-sm text-[var(--ink-secondary)] max-w-md mx-auto leading-relaxed">
                    {alarmReason}
                  </p>
                </>
              ) : (
                <>
                  <div className="font-mono text-5xl sm:text-6xl font-medium tabular-nums tracking-tight text-[var(--ink-primary)]">
                    {formatCountdown(remainingSeconds)}
                  </div>
                  <p className="text-xs sm:text-sm text-[var(--ink-muted)] font-medium">
                    {plantStage} · <span className="font-mono tabular-nums">{timerElapsedPct}%</span>
                  </p>
                </>
              )}
            </div>

            {/* Primary Controls */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {alarmRinging ? (
                <button
                  type="button"
                  onClick={stopAlarm}
                  className="px-7 py-3 rounded-xl bg-[#B4535E] text-white hover:bg-[#9D434E] text-sm font-medium flex items-center gap-2 transition-colors"
                >
                  <BellRing className="w-4 h-4" /> Stop Alarm
                </button>
              ) : timerRunning ? (
                <button
                  type="button"
                  onClick={handleStopTimer}
                  className="px-7 py-3 rounded-xl bg-[#B4535E] text-white hover:bg-[#9D434E] text-sm font-medium flex items-center gap-2 transition-colors"
                >
                  <Square className="w-4 h-4 fill-current" /> Stop Timer
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartTimer}
                  className="btn-primary px-7 py-3 rounded-xl text-sm font-medium flex items-center gap-2"
                >
                  <Play className="w-4 h-4 fill-current" /> Start {formatDuration(timeGoal.dailyLimitMinutes)} Timer
                </button>
              )}

              <button
                type="button"
                onClick={handleTestAlarm}
                className="btn-secondary px-4 py-3 rounded-xl text-sm font-medium flex items-center gap-2"
              >
                <BellRing className="w-4 h-4 text-[var(--accent-lavender)]" /> Test Alarm
              </button>
            </div>
          </div>

          {/* Bottom Streak Summary Strip */}
          <div className="border-t border-[var(--border-hairline)] px-5 sm:px-8 py-4 bg-[var(--bg-surface)]">
            <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs sm:text-sm">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
                  <Flame className={`w-4 h-4 ${timeGoal.currentStreak > 0 ? 'text-[var(--accent-blush)]' : 'text-[var(--ink-muted)]'}`} />
                  <span className="font-mono tabular-nums">{timeGoal.currentStreak}</span> day streak
                </span>
                <span className="text-[var(--ink-muted)]">
                  Best: <span className="font-mono tabular-nums text-[var(--ink-secondary)]">{timeGoal.longestStreak}</span> days
                </span>
              </div>
              <div className="text-[var(--ink-secondary)] flex items-center gap-2">
                <span>Today:</span>
                <span className="font-mono tabular-nums font-medium text-[var(--ink-primary)]">
                  {formatDuration(todayGoalMinutes)} / {formatDuration(timeGoal.dailyLimitMinutes)}
                </span>
                {todayGoalCompleted && (
                  <span className="inline-flex items-center gap-0.5 text-[var(--accent-sage)] font-medium">
                    <Check className="w-3.5 h-3.5" /> Done
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Alarm Ringing Modal (shown when not maximized) */}
      <Modal open={alarmRinging && !timerMaximized} onClose={stopAlarm} title="Time Limit Alarm" size="sm">
        <div className="text-center py-2 space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--bg-blush)] text-[var(--accent-blush)] flex items-center justify-center">
            <BellRing className="w-7 h-7" />
          </div>
          <p className="text-sm text-[var(--ink-primary)] leading-relaxed">{alarmReason}</p>
          <button
            type="button"
            onClick={stopAlarm}
            className="btn-primary w-full py-2.5 rounded-xl text-sm font-medium"
          >
            Stop Alarm
          </button>
        </div>
      </Modal>

      {/* Configure Daily Limit Modal */}
      <Modal
        open={limitModalOpen}
        onClose={() => setLimitModalOpen(false)}
        title="Daily Time Limit & Streak"
        subtitle="Set how long to track each day. An alarm sounds when you reach this duration."
        size="sm"
      >
        <form onSubmit={handleSaveLimit} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {[
              { label: '30m', mins: 30 },
              { label: '1h', mins: 60 },
              { label: '2h', mins: 120 },
              { label: '3h', mins: 180 },
              { label: '4h', mins: 240 },
            ].map((p) => (
              <button
                key={p.mins}
                type="button"
                onClick={() => applyPreset(p.mins)}
                className="btn-secondary px-3 py-1.5 rounded-lg text-xs font-mono"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Hours</label>
              <input
                type="number"
                min={0}
                max={23}
                value={limitDraft.hours}
                onChange={(e) => setLimitDraft({ ...limitDraft, hours: Math.max(0, Number(e.target.value)) })}
                className="input-field w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Minutes</label>
              <input
                type="number"
                min={0}
                max={59}
                value={limitDraft.minutes}
                onChange={(e) => setLimitDraft({ ...limitDraft, minutes: Math.max(0, Math.min(59, Number(e.target.value))) })}
                className="input-field w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Track Category</label>
            <select
              value={limitDraft.scopeCategory}
              onChange={(e) => setLimitDraft({ ...limitDraft, scopeCategory: e.target.value })}
              className="input-field w-full px-3 py-2 text-sm"
            >
              {SCOPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center justify-between text-sm cursor-pointer pt-1">
            <span className="text-[var(--ink-secondary)]">Play alarm sound when limit is reached</span>
            <input
              type="checkbox"
              checked={limitDraft.alarmEnabled}
              onChange={(e) => setLimitDraft({ ...limitDraft, alarmEnabled: e.target.checked })}
              className="w-4 h-4 accent-[var(--accent-lavender)]"
            />
          </label>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button type="button" onClick={() => setLimitModalOpen(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm">
              Cancel
            </button>
            <button type="submit" className="btn-secondary px-4 py-2 rounded-lg text-sm font-medium">
              Save Limit
            </button>
            <button
              type="button"
              onClick={() => saveLimit(true)}
              className="btn-primary px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-1.5"
            >
              <Maximize2 className="w-3.5 h-3.5" /> Save & Maximize
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Activity' : 'Log Activity'}
        subtitle="Duration is automatically calculated from your start and end times."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Date</label>
              <input
                type="date"
                required
                value={form.activityDate}
                onChange={(e) => setForm({ ...form, activityDate: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Activity Title</label>
            <input
              type="text"
              required
              placeholder="e.g., Morning revision, Evening walk, Deep sleep"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="input-field w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Start Time</label>
              <input
                type="time"
                required
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">End Time</label>
              <input
                type="time"
                required
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Notes (optional)</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="How did this session feel?"
              className="input-field w-full px-3 py-2 text-sm resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm font-medium">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
              {editing ? 'Save Changes' : 'Save Activity'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Activity"
        message={`Remove "${deleteTarget?.title}" from your time tracker?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
