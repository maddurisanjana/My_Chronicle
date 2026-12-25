import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Target, Trophy, Check, Pencil, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { AchievementItem, GoalItem } from '../types/index.ts';
import { formatReadableDate, todayISO } from '../lib/utils.ts';
import { ConfirmDialog, EmptyState, Modal, PageHeader, SkeletonRows } from './ui.tsx';

const GOAL_TYPES: Array<{ id: GoalItem['goalType']; label: string }> = [
  { id: 'short_term', label: 'Short-term' },
  { id: 'long_term', label: 'Long-term' },
  { id: 'daily', label: 'Daily Goal' },
  { id: 'weekly', label: 'Weekly Goal' },
  { id: 'monthly_challenge', label: 'Monthly Challenge' },
  { id: 'bucket_list', label: 'Bucket List' },
];

export function GoalsPage({
  autoOpenCreate,
  onClearAutoOpen,
  onNotify,
}: {
  autoOpenCreate?: boolean;
  onClearAutoOpen?: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [achievements, setAchievements] = useState<AchievementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'active' | 'completed' | 'achievements'>('active');
  const [typeFilter, setTypeFilter] = useState('');

  const [goalModal, setGoalModal] = useState(false);
  const [achModal, setAchModal] = useState(false);
  const [editing, setEditing] = useState<GoalItem | null>(null);
  const [deleteGoal, setDeleteGoal] = useState<GoalItem | null>(null);

  const [form, setForm] = useState({
    title: '',
    description: '',
    goalType: 'short_term' as GoalItem['goalType'],
    targetDate: '',
    progress: 0,
    isCompleted: false,
  });

  const [achForm, setAchForm] = useState({
    title: '',
    description: '',
    category: 'Personal Growth',
    achievedDate: todayISO(),
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [gRes, aRes] = await Promise.all([authFetch('/api/goals'), authFetch('/api/achievements')]);
      const gJson = await gRes.json();
      const aJson = await aRes.json();
      setGoals(gJson.goals || []);
      setAchievements(aJson.achievements || []);
    } catch {
      onNotify('error', 'Unable to load goals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (autoOpenCreate) {
      openNewGoal();
      onClearAutoOpen?.();
    }
  }, [autoOpenCreate]);

  const openNewGoal = () => {
    setEditing(null);
    setForm({ title: '', description: '', goalType: 'short_term', targetDate: '', progress: 0, isCompleted: false });
    setGoalModal(true);
  };

  const openEditGoal = (g: GoalItem) => {
    setEditing(g);
    setForm({
      title: g.title,
      description: g.description || '',
      goalType: g.goalType,
      targetDate: g.targetDate || '',
      progress: g.progress,
      isCompleted: g.isCompleted,
    });
    setGoalModal(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch(editing ? `/api/goals/${editing.id}` : '/api/goals', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error('Could not save goal.');
      setGoalModal(false);
      onNotify('success', editing ? 'Goal updated.' : 'Goal added.');
      loadData();
    } catch {
      onNotify('error', 'Unable to save goal.');
    }
  };

  const updateProgress = async (g: GoalItem, progress: number) => {
    try {
      await authFetch(`/api/goals/${g.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...g, progress, isCompleted: progress === 100 }),
      });
      loadData();
      if (progress === 100 && !g.isCompleted) {
        onNotify('success', `Goal completed and added to Achievements!`);
      }
    } catch {
      onNotify('error', 'Unable to update progress.');
    }
  };

  const handleSaveAchievement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await authFetch('/api/achievements', { method: 'POST', body: JSON.stringify(achForm) });
      setAchModal(false);
      setAchForm({ title: '', description: '', category: 'Personal Growth', achievedDate: todayISO() });
      onNotify('success', 'Achievement recorded.');
      loadData();
    } catch {
      onNotify('error', 'Unable to save achievement.');
    }
  };

  const handleDeleteGoal = async () => {
    if (!deleteGoal) return;
    try {
      await authFetch(`/api/goals/${deleteGoal.id}`, { method: 'DELETE' });
      setDeleteGoal(null);
      onNotify('success', 'Goal deleted.');
      loadData();
    } catch {
      onNotify('error', 'Unable to delete goal.');
    }
  };

  const visibleGoals = useMemo(() => {
    return goals.filter((g) => {
      if (tab === 'active' && g.isCompleted) return false;
      if (tab === 'completed' && !g.isCompleted) return false;
      if (typeFilter && g.goalType !== typeFilter) return false;
      return true;
    });
  }, [goals, tab, typeFilter]);

  const completedCount = goals.filter((g) => g.isCompleted).length;
  const avgProgress = goals.length > 0 ? Math.round(goals.reduce((s, g) => s + g.progress, 0) / goals.length) : 0;

  return (
    <div className="space-y-6 animate-enter">
      <PageHeader
        title="Goals & Achievements"
        subtitle="Track short-term wins, long-term ambitions, monthly challenges, and bucket-list dreams."
        action={
          <>
            <button type="button" onClick={() => setAchModal(true)} className="btn-secondary px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5" /> Log Achievement
            </button>
            <button type="button" onClick={openNewGoal} className="btn-primary px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Add Goal
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card p-5">
          <p className="text-xs text-[var(--ink-muted)]">Active Goals</p>
          <p className="font-mono text-2xl font-medium tabular-nums mt-1">{goals.length - completedCount}</p>
        </div>
        <div className="surface-card p-5">
          <p className="text-xs text-[var(--ink-muted)]">Completed</p>
          <p className="font-mono text-2xl font-medium tabular-nums text-[var(--accent-sage)] mt-1">{completedCount}</p>
        </div>
        <div className="surface-card p-5">
          <p className="text-xs text-[var(--ink-muted)]">Average Progress</p>
          <p className="font-mono text-2xl font-medium tabular-nums text-[var(--accent-lavender)] mt-1">{avgProgress}%</p>
        </div>
        <div className="surface-card p-5">
          <p className="text-xs text-[var(--ink-muted)]">Achievements</p>
          <p className="font-mono text-2xl font-medium tabular-nums text-[var(--accent-blush)] mt-1">{achievements.length}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)]">
          {[
            { id: 'active', label: 'Active' },
            { id: 'completed', label: 'Completed' },
            { id: 'achievements', label: 'Achievement History' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as 'active' | 'completed' | 'achievements')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                tab === t.id ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm' : 'text-[var(--ink-muted)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab !== 'achievements' && (
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="input-field px-3 py-2 text-xs"
          >
            <option value="">All goal types</option>
            {GOAL_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        )}
      </div>

      {loading ? (
        <SkeletonRows count={4} />
      ) : tab === 'achievements' ? (
        achievements.length === 0 ? (
          <EmptyState
            icon={<Trophy className="w-5 h-5" />}
            title="Celebrate your milestones"
            description="Complete a goal or log a proud moment manually to build your personal achievement timeline."
            actionLabel="Log First Achievement"
            onAction={() => setAchModal(true)}
          />
        ) : (
          <div className="surface-card divide-y divide-[var(--border-hairline)]">
            {achievements.map((a) => (
              <div key={a.id} className="p-5 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <Trophy className="w-4 h-4 text-[var(--accent-blush)] mt-1 shrink-0" />
                  <div>
                    <h3 className="font-medium text-sm text-[var(--ink-primary)]">{a.title}</h3>
                    <p className="text-xs text-[var(--ink-muted)] mt-0.5 capitalize">
                      {a.category.replace('_', ' ')} · {formatReadableDate(a.achievedDate)}
                    </p>
                    {a.description && <p className="text-xs text-[var(--ink-secondary)] mt-1">{a.description}</p>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await authFetch(`/api/achievements/${a.id}`, { method: 'DELETE' });
                    loadData();
                  }}
                  className="p-1.5 rounded hover:bg-[var(--bg-blush)] text-[var(--ink-muted)] hover:text-[#B4535E]"
                  aria-label="Delete achievement"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )
      ) : visibleGoals.length === 0 ? (
        <EmptyState
          icon={<Target className="w-5 h-5" />}
          title="No goals listed yet"
          description="Turn your plans into clear milestones with target dates and visual progress tracking."
          actionLabel="Create First Goal"
          onAction={openNewGoal}
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {visibleGoals.map((g) => (
            <article key={g.id} className="surface-card p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-[var(--ink-muted)] capitalize">
                    {g.goalType.replace('_', ' ')}
                    {g.targetDate ? ` · Target ${formatReadableDate(g.targetDate)}` : ''}
                  </p>
                  <h3 className={`font-display text-2xl font-semibold mt-0.5 ${g.isCompleted ? 'line-through opacity-70' : ''}`}>
                    {g.title}
                  </h3>
                  {g.description && <p className="text-sm text-[var(--ink-secondary)] mt-1">{g.description}</p>}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => updateProgress(g, g.isCompleted ? 0 : 100)}
                    className={`p-1.5 rounded-lg border ${
                      g.isCompleted
                        ? 'bg-[var(--accent-sage)] border-[var(--accent-sage)] text-white'
                        : 'border-[var(--border-hairline)] text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]'
                    }`}
                    aria-label="Toggle completed"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => openEditGoal(g)} className="p-1.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)]">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => setDeleteGoal(g)} className="p-1.5 rounded hover:bg-[var(--bg-blush)] text-[var(--ink-muted)] hover:text-[#B4535E]">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--ink-muted)]">Progress</span>
                  <span className="font-mono tabular-nums font-medium">{g.progress}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={g.progress}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setGoals((prev) => prev.map((x) => (x.id === g.id ? { ...x, progress: next } : x)));
                  }}
                  onMouseUp={(e) => updateProgress(g, Number((e.target as HTMLInputElement).value))}
                  onTouchEnd={(e) => updateProgress(g, Number((e.target as HTMLInputElement).value))}
                  className="w-full accent-[var(--accent-lavender)] cursor-pointer"
                />
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal open={goalModal} onClose={() => setGoalModal(false)} title={editing ? 'Edit Goal' : 'Add Goal'}>
        <form onSubmit={handleSaveGoal} className="space-y-4">
          <input
            type="text"
            required
            placeholder="Goal title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="input-field w-full px-3 py-2 text-sm"
          />
          <textarea
            rows={3}
            placeholder="Why does this goal matter?"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="input-field w-full px-3 py-2 text-sm"
          />
          <div className="grid sm:grid-cols-2 gap-3">
            <select
              value={form.goalType}
              onChange={(e) => setForm({ ...form, goalType: e.target.value as GoalItem['goalType'] })}
              className="input-field px-3 py-2 text-sm"
            >
              {GOAL_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={form.targetDate}
              onChange={(e) => setForm({ ...form, targetDate: e.target.value })}
              className="input-field px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-[var(--ink-secondary)]">Current Progress</span>
              <span className="font-mono tabular-nums">{form.progress}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={form.progress}
              onChange={(e) => setForm({ ...form, progress: Number(e.target.value) })}
              className="w-full accent-[var(--accent-lavender)]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setGoalModal(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
              Save Goal
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={achModal} onClose={() => setAchModal(false)} title="Log Achievement" size="sm">
        <form onSubmit={handleSaveAchievement} className="space-y-4">
          <input
            type="text"
            required
            placeholder="Achievement title"
            value={achForm.title}
            onChange={(e) => setAchForm({ ...achForm, title: e.target.value })}
            className="input-field w-full px-3 py-2 text-sm"
          />
          <textarea
            rows={2}
            placeholder="Details or reflection"
            value={achForm.description}
            onChange={(e) => setAchForm({ ...achForm, description: e.target.value })}
            className="input-field w-full px-3 py-2 text-sm"
          />
          <input
            type="date"
            value={achForm.achievedDate}
            onChange={(e) => setAchForm({ ...achForm, achievedDate: e.target.value })}
            className="input-field w-full px-3 py-2 text-sm tabular-nums"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAchModal(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
              Save
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteGoal)}
        title="Delete Goal"
        message={`Remove "${deleteGoal?.title}"?`}
        onConfirm={handleDeleteGoal}
        onCancel={() => setDeleteGoal(null)}
      />
    </div>
  );
}
