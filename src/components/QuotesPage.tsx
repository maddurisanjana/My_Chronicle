import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Quote,
  Star,
  Eye,
  EyeOff,
  Check,
  Search,
  Pencil,
  Trash2,
  BookMarked,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { QuoteItem } from '../types/index.ts';
import { ConfirmDialog, EmptyState, Modal, PageHeader, SkeletonRows } from './ui.tsx';

const QUOTE_CATEGORIES = ['Life Lesson', 'Motivation', 'Personal Thought', 'Book', 'Movie', 'Advice', 'Philosophy'];

export function QuotesPage({
  autoOpenCreate,
  onClearAutoOpen,
  onNotify,
}: {
  autoOpenCreate?: boolean;
  onClearAutoOpen?: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [quotes, setQuotes] = useState<QuoteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'all' | 'favourites' | 'memorize'>('all');
  const [catFilter, setCatFilter] = useState('');
  const [search, setSearch] = useState('');
  const [revealedIds, setRevealedIds] = useState<number[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<QuoteItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<QuoteItem | null>(null);

  const [form, setForm] = useState({
    text: '',
    author: '',
    source: '',
    explanation: '',
    category: 'Life Lesson',
    isFavourite: false,
    isImportant: false,
    isMemorizing: false,
    isLearned: false,
  });

  const loadQuotes = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/quotes');
      const data = await res.json();
      setQuotes(data.quotes || []);
    } catch {
      onNotify('error', 'Unable to load quotes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuotes();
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
      text: '',
      author: '',
      source: '',
      explanation: '',
      category: 'Life Lesson',
      isFavourite: false,
      isImportant: false,
      isMemorizing: false,
      isLearned: false,
    });
    setModalOpen(true);
  };

  const openEdit = (q: QuoteItem) => {
    setEditing(q);
    setForm({
      text: q.text,
      author: q.author || '',
      source: q.source || '',
      explanation: q.explanation || '',
      category: q.category,
      isFavourite: q.isFavourite,
      isImportant: q.isImportant,
      isMemorizing: q.isMemorizing,
      isLearned: q.isLearned,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch(editing ? `/api/quotes/${editing.id}` : '/api/quotes', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error('Could not save quote.');
      setModalOpen(false);
      onNotify('success', editing ? 'Quote updated.' : 'Quote saved.');
      loadQuotes();
    } catch {
      onNotify('error', 'Unable to save quote.');
    }
  };

  const updateFlag = async (q: QuoteItem, patch: Partial<QuoteItem>) => {
    try {
      await authFetch(`/api/quotes/${q.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...q, ...patch }),
      });
      loadQuotes();
    } catch {
      onNotify('error', 'Unable to update quote.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await authFetch(`/api/quotes/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      onNotify('success', 'Quote removed.');
      loadQuotes();
    } catch {
      onNotify('error', 'Unable to delete quote.');
    }
  };

  const toggleReveal = (id: number) => {
    setRevealedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const filtered = useMemo(() => {
    return quotes.filter((q) => {
      if (tab === 'favourites' && !q.isFavourite) return false;
      if (tab === 'memorize' && !q.isMemorizing) return false;
      if (catFilter && q.category !== catFilter) return false;
      if (search.trim()) {
        const s = search.toLowerCase();
        return (
          q.text.toLowerCase().includes(s) ||
          (q.author || '').toLowerCase().includes(s) ||
          q.category.toLowerCase().includes(s)
        );
      }
      return true;
    });
  }, [quotes, tab, catFilter, search]);

  const memorizingList = quotes.filter((q) => q.isMemorizing);
  const learnedCount = memorizingList.filter((q) => q.isLearned).length;
  const learnPct = memorizingList.length > 0 ? Math.round((learnedCount / memorizingList.length) * 100) : 0;

  return (
    <div className="space-y-6 animate-enter">
      <PageHeader
        title="Words to Remember"
        subtitle="Quotes, life lessons, advice, and thoughts worth carrying forward — with memorization practice."
        action={
          <button type="button" onClick={openNew} className="btn-primary px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> Add Quote
          </button>
        }
      />

      {/* Memorization progress banner */}
      {memorizingList.length > 0 && (
        <div className="surface-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[var(--bg-lavender)]/45">
          <div>
            <p className="text-xs font-medium text-[var(--accent-lavender)]">Memorization Progress</p>
            <p className="text-sm text-[var(--ink-primary)] mt-0.5 tabular-nums">
              {learnedCount} of {memorizingList.length} selected quotes learned ({learnPct}%)
            </p>
          </div>
          <div className="w-full sm:w-56 h-2 rounded-full bg-[var(--bg-surface)] overflow-hidden border border-[var(--border-hairline)]">
            <div className="h-full bg-[var(--accent-lavender)] transition-all" style={{ width: `${learnPct}%` }} />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)]">
            {[
              { id: 'all', label: 'All Quotes' },
              { id: 'favourites', label: 'Favourites' },
              { id: 'memorize', label: 'Memorize Mode' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as 'all' | 'favourites' | 'memorize')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                  tab === t.id ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm' : 'text-[var(--ink-muted)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="input-field px-3 py-2 text-xs"
          >
            <option value="">All categories</option>
            {QUOTE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="relative sm:w-64 w-full">
          <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search quotes or authors..."
            className="input-field w-full pl-9 pr-3 py-2 text-xs"
          />
        </div>
      </div>

      {loading ? (
        <SkeletonRows count={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Quote className="w-5 h-5" />}
          title={tab === 'memorize' ? 'No quotes selected to memorize' : 'Save words that move you'}
          description={
            tab === 'memorize'
              ? 'Mark any saved quote with "Memorize" to practice recalling it with hide & reveal.'
              : 'Collect personal reminders, movie lines, book passages, and timeless advice.'
          }
          actionLabel="Add First Quote"
          onAction={openNew}
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {filtered.map((q) => {
            const hiddenInPractice = tab === 'memorize' && !revealedIds.includes(q.id);
            return (
              <article key={q.id} className="surface-card p-6 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between text-xs text-[var(--ink-muted)] mb-3">
                    <span>
                      {q.category}
                      {q.isLearned ? ' · Learned' : q.isMemorizing ? ' · Practicing' : ''}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateFlag(q, { isFavourite: !q.isFavourite })}
                        className={`p-1 rounded ${q.isFavourite ? 'text-[var(--accent-blush)]' : 'text-[var(--ink-muted)]'}`}
                        aria-label="Toggle favourite"
                      >
                        <Star className={`w-3.5 h-3.5 ${q.isFavourite ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateFlag(q, { isMemorizing: !q.isMemorizing })}
                        className={`p-1 rounded ${q.isMemorizing ? 'text-[var(--accent-lavender)]' : 'text-[var(--ink-muted)]'}`}
                        aria-label="Toggle memorization list"
                        title="Add/remove from memorization mode"
                      >
                        <BookMarked className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {hiddenInPractice ? (
                    <div className="py-8 px-4 rounded-xl bg-[var(--bg-subtle)] text-center space-y-2">
                      <p className="text-xs text-[var(--ink-muted)]">
                        Recall the quote by <strong className="text-[var(--ink-primary)]">{q.author || 'Unknown'}</strong>
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          toggleReveal(q.id);
                          updateFlag(q, { reviewCount: q.reviewCount + 1 });
                        }}
                        className="btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5" /> Reveal quote
                      </button>
                    </div>
                  ) : (
                    <>
                      <p className="font-display text-2xl italic leading-snug text-[var(--ink-primary)]">
                        &ldquo;{q.text}&rdquo;
                      </p>
                      <p className="text-xs text-[var(--ink-muted)] mt-3">
                        — {q.author || 'Unknown'}
                        {q.source ? `, ${q.source}` : ''}
                      </p>
                      {q.explanation && (
                        <p className="text-xs text-[var(--ink-secondary)] mt-2.5 leading-relaxed">
                          {q.explanation}
                        </p>
                      )}
                    </>
                  )}
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[var(--border-hairline)] text-xs">
                  <div className="flex items-center gap-3">
                    {tab === 'memorize' && !hiddenInPractice && (
                      <button
                        type="button"
                        onClick={() => toggleReveal(q.id)}
                        className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] inline-flex items-center gap-1"
                      >
                        <EyeOff className="w-3.5 h-3.5" /> Hide
                      </button>
                    )}
                    {q.isMemorizing && (
                      <button
                        type="button"
                        onClick={() => updateFlag(q, { isLearned: !q.isLearned })}
                        className={`inline-flex items-center gap-1 font-medium ${
                          q.isLearned ? 'text-[var(--accent-sage)]' : 'text-[var(--accent-lavender)]'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        {q.isLearned ? 'Learned' : 'Mark learned'}
                      </button>
                    )}
                    <span className="text-[var(--ink-muted)] font-mono tabular-nums">
                      {q.reviewCount > 0 ? `Reviewed ${q.reviewCount}×` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => openEdit(q)} className="p-1.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)]">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => setDeleteTarget(q)} className="p-1.5 rounded hover:bg-[var(--bg-blush)] text-[var(--ink-muted)] hover:text-[#B4535E]">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Quote' : 'Save Quote'}>
        <form onSubmit={handleSave} className="space-y-4">
          <textarea
            required
            rows={4}
            placeholder="Write the quote or thought you want to remember..."
            value={form.text}
            onChange={(e) => setForm({ ...form, text: e.target.value })}
            className="input-field w-full p-3 text-sm"
          />
          <div className="grid sm:grid-cols-3 gap-3">
            <input
              type="text"
              placeholder="Author"
              value={form.author}
              onChange={(e) => setForm({ ...form, author: e.target.value })}
              className="input-field px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Book / Movie source"
              value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}
              className="input-field px-3 py-2 text-sm"
            />
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="input-field px-3 py-2 text-sm"
            >
              {QUOTE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={2}
            placeholder="What this means to me (optional)"
            value={form.explanation}
            onChange={(e) => setForm({ ...form, explanation: e.target.value })}
            className="input-field w-full p-3 text-sm"
          />
          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--ink-secondary)]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={form.isFavourite} onChange={(e) => setForm({ ...form, isFavourite: e.target.checked })} className="accent-[var(--accent-blush)]" />
              Favourite
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={form.isMemorizing} onChange={(e) => setForm({ ...form, isMemorizing: e.target.checked })} className="accent-[var(--accent-lavender)]" />
              Add to Memorize Mode
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
              Save Quote
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Quote"
        message="Remove this quote from your collection?"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
