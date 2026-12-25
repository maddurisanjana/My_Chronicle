import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  BookOpen,
  Lock,
  Unlock,
  Star,
  Search,
  Pencil,
  Trash2,
  ImagePlus,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { DiaryEntry, UserSettings } from '../types/index.ts';
import { compressImageFile, formatReadableDate, todayISO } from '../lib/utils.ts';
import { ConfirmDialog, EmptyState, Modal, PageHeader, SkeletonRows } from './ui.tsx';

const MOODS = ['Peaceful', 'Grateful', 'Happy', 'Reflective', 'Motivated', 'Tired', 'Emotional'];
const DIARY_CATEGORIES = ['Reflection', 'Memory', 'Daily Log', 'Gratitude', 'Milestone', 'Dream'];

export function DiaryPage({
  settings,
  onSettingsChanged,
  autoOpenCreate,
  onClearAutoOpen,
  onNotify,
}: {
  settings: UserSettings;
  onSettingsChanged: () => void;
  autoOpenCreate?: boolean;
  onClearAutoOpen?: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [vaultToken, setVaultToken] = useState<string | null>(null);
  const [vaultUnlocked, setVaultUnlocked] = useState(false);

  const [view, setView] = useState<'journal' | 'calendar'>('journal');
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<DiaryEntry | null>(null);
  const [reading, setReading] = useState<DiaryEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DiaryEntry | null>(null);
  const [unlockModal, setUnlockModal] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [lockSetupModal, setLockSetupModal] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');

  const [form, setForm] = useState({
    title: '',
    content: '',
    entryDate: todayISO(),
    category: 'Reflection',
    mood: 'Peaceful',
    tagsText: '',
    images: [] as string[],
    isImportant: false,
    isLocked: false,
  });

  const loadEntries = async (token = vaultToken) => {
    setLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (token) headers['X-Diary-Unlock'] = token;
      const res = await authFetch('/api/diary', { headers });
      const data = await res.json();
      setEntries(data.entries || []);
      setVaultUnlocked(Boolean(data.vaultUnlocked));
    } catch {
      onNotify('error', 'Unable to load diary entries.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEntries();
  }, []);

  useEffect(() => {
    if (autoOpenCreate) {
      openNew();
      onClearAutoOpen?.();
    }
  }, [autoOpenCreate]);

  const openNew = () => {
    setEditing(null);
    setForm({
      title: '',
      content: '',
      entryDate: dateFilter || todayISO(),
      category: 'Reflection',
      mood: 'Peaceful',
      tagsText: '',
      images: [],
      isImportant: false,
      isLocked: false,
    });
    setEditorOpen(true);
  };

  const openEdit = (entry: DiaryEntry) => {
    if (entry.isLocked && !vaultUnlocked) {
      setUnlockModal(true);
      return;
    }
    setEditing(entry);
    setForm({
      title: entry.title,
      content: entry.content,
      entryDate: entry.entryDate,
      category: entry.category,
      mood: entry.mood || 'Peaceful',
      tagsText: (entry.tags || []).join(', '),
      images: entry.images || [],
      isImportant: entry.isImportant,
      isLocked: entry.isLocked,
    });
    setEditorOpen(true);
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    try {
      const compressed = await Promise.all(files.slice(0, 4).map((f) => compressImageFile(f, 1024, 0.78)));
      setForm((prev) => ({ ...prev, images: [...prev.images, ...compressed].slice(0, 6) }));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not attach image.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.isLocked && !settings.hasDiaryLock) {
      onNotify('error', 'Set a Diary Vault Passcode first before locking an entry.');
      setLockSetupModal(true);
      return;
    }
    try {
      const payload = {
        title: form.title,
        content: form.content,
        entryDate: form.entryDate,
        category: form.category,
        mood: form.mood,
        tags: form.tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        images: form.images,
        isImportant: form.isImportant,
        isLocked: form.isLocked,
      };
      const headers: Record<string, string> = {};
      if (vaultToken) headers['X-Diary-Unlock'] = vaultToken;
      const res = await authFetch(editing ? `/api/diary/${editing.id}` : '/api/diary', {
        method: editing ? 'PUT' : 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save entry.');
      setEditorOpen(false);
      onNotify('success', editing ? 'Diary entry updated.' : 'Diary entry saved.');
      loadEntries();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save entry.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await authFetch(`/api/diary/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      if (reading?.id === deleteTarget.id) setReading(null);
      onNotify('success', 'Diary entry deleted.');
      loadEntries();
    } catch {
      onNotify('error', 'Unable to delete entry.');
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/diary-lock/verify', {
        method: 'POST',
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Incorrect passcode.');
      setVaultToken(data.vaultToken);
      setVaultUnlocked(true);
      setPasscodeInput('');
      setUnlockModal(false);
      onNotify('success', 'Private entries unlocked for this session.');
      loadEntries(data.vaultToken);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to unlock.');
    }
  };

  const handleSavePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/diary-lock/set', {
        method: 'POST',
        body: JSON.stringify({ currentPasscode: currentPin || undefined, newPasscode: newPin }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update passcode.');
      setVaultToken(data.vaultToken || null);
      setVaultUnlocked(Boolean(data.vaultToken));
      setCurrentPin('');
      setNewPin('');
      setLockSetupModal(false);
      onSettingsChanged();
      onNotify('success', data.hasDiaryLock ? 'Diary vault passcode saved.' : 'Diary lock removed.');
      loadEntries(data.vaultToken || null);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update passcode.');
    }
  };

  const filtered = useMemo(() => {
    return entries.filter((entry) => {
      if (dateFilter && entry.entryDate !== dateFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          entry.title.toLowerCase().includes(q) ||
          entry.category.toLowerCase().includes(q) ||
          (!entry.redacted && entry.content.toLowerCase().includes(q)) ||
          (entry.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [entries, dateFilter, search]);

  const entryDates = useMemo(() => [...new Set(entries.map((e) => e.entryDate))].sort().reverse(), [entries]);

  return (
    <div className="space-y-6 animate-enter">
      <PageHeader
        title="Personal Diary & Journal"
        subtitle="A calm, private space for daily reflections, memories, and locked thoughts."
        action={
          <>
            {settings.hasDiaryLock && !vaultUnlocked ? (
              <button
                type="button"
                onClick={() => setUnlockModal(true)}
                className="btn-secondary px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <Unlock className="w-3.5 h-3.5" /> Unlock Vault
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setLockSetupModal(true)}
                className="btn-secondary px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" /> {settings.hasDiaryLock ? 'Vault Passcode' : 'Set Entry Lock'}
              </button>
            )}
            <button
              type="button"
              onClick={openNew}
              className="btn-primary px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Write Entry
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)]">
          <button
            type="button"
            onClick={() => setView('journal')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
              view === 'journal' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm' : 'text-[var(--ink-muted)]'
            }`}
          >
            Chronological
          </button>
          <button
            type="button"
            onClick={() => setView('calendar')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
              view === 'calendar' ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm' : 'text-[var(--ink-muted)]'
            }`}
          >
            By Date
          </button>
        </div>

        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="input-field px-3 py-2 text-sm tabular-nums"
        />
        {dateFilter && (
          <button type="button" onClick={() => setDateFilter('')} className="text-xs text-[var(--accent-lavender)] hover:underline">
            Clear date
          </button>
        )}

        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search titles, tags, or entries..."
            className="input-field w-full pl-9 pr-3 py-2 text-sm"
          />
        </div>
      </div>

      {loading ? (
        <SkeletonRows count={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="w-5 h-5" />}
          title="Your diary awaits"
          description="Write freely about your day, attach photographs, mark special memories, or lock private entries behind a passcode."
          actionLabel="Write First Entry"
          onAction={openNew}
        />
      ) : view === 'calendar' ? (
        <div className="grid md:grid-cols-12 gap-6 items-start">
          <div className="md:col-span-4 surface-card p-4 space-y-1">
            <p className="px-2 pb-2 text-xs font-medium text-[var(--ink-muted)]">Entry Dates</p>
            {entryDates.map((d) => {
              const count = entries.filter((e) => e.entryDate === d).length;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDateFilter(d)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm ${
                    dateFilter === d ? 'bg-[var(--bg-lavender)] text-[var(--accent-lavender)] font-medium' : 'hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span className="font-mono tabular-nums text-xs">{formatReadableDate(d)}</span>
                  <span className="text-xs text-[var(--ink-muted)]">{count}</span>
                </button>
              );
            })}
          </div>
          <div className="md:col-span-8 space-y-4">
            {filtered.map((entry) => (
              <DiaryCard
                key={entry.id}
                entry={entry}
                onRead={() => (entry.redacted ? setUnlockModal(true) : setReading(entry))}
                onEdit={() => openEdit(entry)}
                onDelete={() => setDeleteTarget(entry)}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((entry) => (
            <DiaryCard
              key={entry.id}
              entry={entry}
              onRead={() => (entry.redacted ? setUnlockModal(true) : setReading(entry))}
              onEdit={() => openEdit(entry)}
              onDelete={() => setDeleteTarget(entry)}
            />
          ))}
        </div>
      )}

      {/* Distraction-free Editor Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Edit Diary Entry' : 'New Diary Entry'}
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <input
            type="text"
            required
            placeholder="Give this memory a title..."
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full bg-transparent font-display text-3xl font-semibold text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/60 border-b border-[var(--border-hairline)] pb-2 focus:outline-none focus:border-[var(--accent-lavender)]"
          />

          <div className="grid sm:grid-cols-4 gap-3">
            <input
              type="date"
              required
              value={form.entryDate}
              onChange={(e) => setForm({ ...form, entryDate: e.target.value })}
              className="input-field px-3 py-2 text-xs tabular-nums"
            />
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="input-field px-3 py-2 text-xs"
            >
              {DIARY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={form.mood}
              onChange={(e) => setForm({ ...form, mood: e.target.value })}
              className="input-field px-3 py-2 text-xs"
            >
              {MOODS.map((m) => (
                <option key={m} value={m}>
                  Mood: {m}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Tags (comma separated)"
              value={form.tagsText}
              onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
              className="input-field px-3 py-2 text-xs"
            />
          </div>

          <textarea
            required
            rows={10}
            value={form.content}
            onChange={(e) => setForm({ ...form, content: e.target.value })}
            placeholder="Dear diary, write honestly without rushing..."
            className="input-field w-full p-4 text-[15px] leading-relaxed resize-y"
          />

          {/* Attached photos */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg btn-secondary text-xs font-medium cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" /> Attach photos
                <input type="file" accept="image/*" multiple onChange={handleImagePick} className="hidden" />
              </label>
              <div className="flex items-center gap-4 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer text-[var(--ink-secondary)]">
                  <input
                    type="checkbox"
                    checked={form.isImportant}
                    onChange={(e) => setForm({ ...form, isImportant: e.target.checked })}
                    className="accent-[var(--accent-blush)]"
                  />
                  Important
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer text-[var(--ink-secondary)]">
                  <input
                    type="checkbox"
                    checked={form.isLocked}
                    onChange={(e) => setForm({ ...form, isLocked: e.target.checked })}
                    className="accent-[var(--accent-lavender)]"
                  />
                  Lock entry
                </label>
              </div>
            </div>

            {form.images.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-2">
                {form.images.map((img, i) => (
                  <div key={i} className="relative aspect-square rounded-lg overflow-hidden border border-[var(--border-hairline)]">
                    <img src={img} alt={`Attachment ${i + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, images: p.images.filter((_, idx) => idx !== i) }))}
                      className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditorOpen(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm font-medium">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-6 py-2 rounded-lg text-sm font-medium">
              {editing ? 'Update Entry' : 'Save Entry'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reading modal */}
      <Modal
        open={Boolean(reading)}
        onClose={() => setReading(null)}
        title={reading?.title || ''}
        subtitle={
          reading
            ? `${formatReadableDate(reading.entryDate)} · ${reading.category}${reading.mood ? ` · ${reading.mood}` : ''}`
            : ''
        }
        size="lg"
      >
        {reading && (
          <div className="space-y-5">
            <p className="text-[15px] leading-[1.8] text-[var(--ink-primary)] whitespace-pre-wrap">
              {reading.content}
            </p>
            {reading.images?.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {reading.images.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt={`Memory ${i + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full rounded-xl border border-[var(--border-hairline)] object-cover max-h-72"
                  />
                ))}
              </div>
            )}
            {reading.tags?.length > 0 && (
              <p className="text-xs text-[var(--ink-muted)] pt-3 border-t border-[var(--border-hairline)]">
                Tags: {reading.tags.join(' · ')}
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* Unlock Vault Modal */}
      <Modal open={unlockModal} onClose={() => setUnlockModal(false)} title="Unlock Private Entries" size="sm">
        <form onSubmit={handleUnlock} className="space-y-4">
          <p className="text-xs text-[var(--ink-muted)]">
            Enter your Diary Vault passcode to reveal locked entries for this session.
          </p>
          <input
            type="password"
            required
            autoFocus
            value={passcodeInput}
            onChange={(e) => setPasscodeInput(e.target.value)}
            placeholder="Enter passcode"
            className="input-field w-full px-3 py-2.5 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setUnlockModal(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
              Unlock
            </button>
          </div>
        </form>
      </Modal>

      {/* Set Passcode Modal */}
      <Modal open={lockSetupModal} onClose={() => setLockSetupModal(false)} title="Diary Vault Passcode" size="sm">
        <form onSubmit={handleSavePasscode} className="space-y-4">
          <p className="text-xs text-[var(--ink-muted)]">
            Protect sensitive entries with a server-hashed passcode. Leave the new passcode blank to remove the lock.
          </p>
          {settings.hasDiaryLock && (
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Current passcode</label>
              <input
                type="password"
                required
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
                className="input-field w-full px-3 py-2 text-sm"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">New passcode (min 4 characters)</label>
            <input
              type="password"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="Leave empty to remove lock"
              className="input-field w-full px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setLockSetupModal(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
              Save Passcode
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Diary Entry"
        message={`Permanently delete "${deleteTarget?.title}"?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function DiaryCard({
  entry,
  onRead,
  onEdit,
  onDelete,
}: {
  entry: DiaryEntry;
  onRead: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <article className="surface-card p-6 hover:bg-[var(--bg-subtle)]/30 transition-colors">
      <div className="flex items-start justify-between gap-4">
        <button type="button" onClick={onRead} className="text-left min-w-0 flex-1">
          <div className="text-xs text-[var(--ink-muted)] flex items-center gap-2">
            <span className="font-mono tabular-nums">{formatReadableDate(entry.entryDate)}</span>
            <span aria-hidden="true">·</span>
            <span>{entry.category}</span>
            {entry.mood && (
              <>
                <span aria-hidden="true">·</span>
                <span>{entry.mood}</span>
              </>
            )}
            {entry.isImportant && <Star className="w-3.5 h-3.5 text-[var(--accent-blush)] fill-current" />}
            {entry.isLocked && <Lock className="w-3.5 h-3.5 text-[var(--accent-lavender)]" />}
          </div>
          <h3 className="font-display text-2xl font-semibold text-[var(--ink-primary)] mt-1">
            {entry.title}
          </h3>
          <p className="text-sm text-[var(--ink-secondary)] mt-2 line-clamp-2 leading-relaxed">
            {entry.redacted ? 'This private entry is locked. Unlock your diary vault to read it.' : entry.content}
          </p>
        </button>
        <div className="flex items-center gap-1 shrink-0">
          <button type="button" onClick={onEdit} className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]">
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={onDelete} className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[#B4535E] hover:bg-[var(--bg-blush)]">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}
