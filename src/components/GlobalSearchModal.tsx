import React, { useEffect, useState } from 'react';
import { Search, ArrowRight, X } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { NavSection, SearchResult } from '../types/index.ts';
import { formatReadableDate } from '../lib/utils.ts';

const FILTERS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'diary', label: 'Diary' },
  { id: 'favourites', label: 'Favourites' },
  { id: 'quotes', label: 'Quotes' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'calendar', label: 'Events' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'goals', label: 'Goals' },
];

export function GlobalSearchModal({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: NavSection) => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await authFetch(
          `/api/search?q=${encodeURIComponent(query.trim())}&type=${encodeURIComponent(filter)}`
        );
        const data = await res.json();
        setResults(data.results || []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query, filter, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[8vh] p-4 bg-black/45 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl surface-card shadow-2xl overflow-hidden animate-enter">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-[var(--border-hairline)]">
          <Search className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes, diary, favourites, quotes, events, expenses, goals..."
            className="w-full bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 px-4 py-2.5 border-b border-[var(--border-hairline)] overflow-x-auto">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                filter === f.id
                  ? 'bg-[var(--bg-lavender)] text-[var(--accent-lavender)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-3">
          {!query.trim() ? (
            <p className="py-10 text-center text-sm text-[var(--ink-muted)]">
              Type a keyword to search across your entire personal space.
            </p>
          ) : loading ? (
            <p className="py-10 text-center text-sm text-[var(--ink-muted)]">Searching...</p>
          ) : results.length === 0 ? (
            <p className="py-10 text-center text-sm text-[var(--ink-muted)]">
              No matching records found for &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {results.map((r) => (
                <button
                  key={`${r.section}-${r.id}`}
                  type="button"
                  onClick={() => {
                    onNavigate(r.section);
                    onClose();
                  }}
                  className="w-full text-left px-3 py-3 rounded-lg hover:bg-[var(--bg-subtle)] flex items-center justify-between gap-4 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[var(--ink-primary)] truncate">
                      {r.title}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--ink-muted)] truncate">
                      <span className="capitalize text-[var(--accent-lavender)]">{r.section}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{formatReadableDate(r.date)}</span>
                      {r.snippet && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{r.snippet}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
