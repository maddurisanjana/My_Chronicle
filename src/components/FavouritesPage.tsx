import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Heart,
  ExternalLink,
  Search,
  Pencil,
  Trash2,
  ImagePlus,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { FavouriteCategory, FavouriteItem } from '../types/index.ts';
import { compressImageFile, formatReadableDate, safeHref, todayISO } from '../lib/utils.ts';
import { ConfirmDialog, EmptyState, Modal, PageHeader, SkeletonRows } from './ui.tsx';

export function FavouritesPage({
  autoOpenCreate,
  onClearAutoOpen,
  onNotify,
}: {
  autoOpenCreate?: boolean;
  onClearAutoOpen?: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [items, setItems] = useState<FavouriteItem[]>([]);
  const [categories, setCategories] = useState<FavouriteCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [catFilter, setCatFilter] = useState('All');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [catModal, setCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [editing, setEditing] = useState<FavouriteItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FavouriteItem | null>(null);

  const [form, setForm] = useState({
    title: '',
    description: '',
    categoryName: 'Books',
    imageUrl: '',
    externalUrl: '',
    personalNotes: '',
    isFavourite: true,
    dateAdded: todayISO(),
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [iRes, cRes] = await Promise.all([authFetch('/api/favourites'), authFetch('/api/favourite-categories')]);
      const iJson = await iRes.json();
      const cJson = await cRes.json();
      setItems(iJson.favourites || []);
      setCategories(cJson.categories || []);
    } catch {
      onNotify('error', 'Unable to load favourites.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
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
      description: '',
      categoryName: catFilter !== 'All' ? catFilter : categories[0]?.name || 'Books',
      imageUrl: '',
      externalUrl: '',
      personalNotes: '',
      isFavourite: true,
      dateAdded: todayISO(),
    });
    setModalOpen(true);
  };

  const openEdit = (item: FavouriteItem) => {
    setEditing(item);
    setForm({
      title: item.title,
      description: item.description || '',
      categoryName: item.categoryName,
      imageUrl: item.imageUrl || '',
      externalUrl: item.externalUrl || '',
      personalNotes: item.personalNotes || '',
      isFavourite: item.isFavourite,
      dateAdded: item.dateAdded,
    });
    setModalOpen(true);
  };

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 960, 0.8);
      setForm((p) => ({ ...p, imageUrl: dataUrl }));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Invalid image file.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch(editing ? `/api/favourites/${editing.id}` : '/api/favourites', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error('Could not save favourite.');
      setModalOpen(false);
      onNotify('success', editing ? 'Favourite updated.' : 'Saved to My Favourites.');
      loadData();
    } catch {
      onNotify('error', 'Unable to save favourite.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await authFetch(`/api/favourites/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      onNotify('success', 'Removed from favourites.');
      loadData();
    } catch {
      onNotify('error', 'Unable to remove favourite.');
    }
  };

  const handleAddCat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await authFetch('/api/favourite-categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName.trim() }),
      });
      setNewCatName('');
      setCatModal(false);
      onNotify('success', 'Category added.');
      loadData();
    } catch {
      onNotify('error', 'Category may already exist.');
    }
  };

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (catFilter !== 'All' && item.categoryName !== catFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          (item.description || '').toLowerCase().includes(q) ||
          item.categoryName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, catFilter, search]);

  return (
    <div className="space-y-6 animate-enter">
      <PageHeader
        title="My Favourites"
        subtitle="Songs, movies, books, places, foods, people, websites, and cherished memories."
        action={
          <>
            <button type="button" onClick={() => setCatModal(true)} className="btn-secondary px-3 py-2 rounded-lg text-xs font-medium">
              + Category
            </button>
            <button type="button" onClick={openNew} className="btn-primary px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Add Favourite
            </button>
          </>
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto pb-1">
          {['All', ...categories.map((c) => c.name)].map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setCatFilter(name)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                catFilter === name
                  ? 'bg-[var(--bg-lavender)] text-[var(--accent-lavender)]'
                  : 'text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {name}
            </button>
          ))}
        </div>

        <div className="relative sm:w-60 shrink-0">
          <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search favourites..."
            className="input-field w-full pl-9 pr-3 py-2 text-xs"
          />
        </div>
      </div>

      {loading ? (
        <SkeletonRows count={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Heart className="w-5 h-5" />}
          title="Save the things you love"
          description="Keep a personal shelf of favourite songs, movies, books, cafés, places, websites, and memories."
          actionLabel="Add First Favourite"
          onAction={openNew}
        />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((item) => {
            const href = safeHref(item.externalUrl);
            return (
              <article key={item.id} className="surface-card overflow-hidden flex flex-col">
                {item.imageUrl ? (
                  <div className="aspect-[16/10] bg-[var(--bg-subtle)] overflow-hidden">
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="aspect-[16/6] bg-gradient-to-br from-[var(--bg-lavender)] to-[var(--bg-blush)] flex items-end p-4">
                    <span className="text-xs font-medium text-[var(--accent-lavender)]">{item.categoryName}</span>
                  </div>
                )}
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div className="text-xs text-[var(--ink-muted)]">
                      {item.categoryName} · {formatReadableDate(item.dateAdded)}
                    </div>
                    <h3 className="font-display text-2xl font-semibold mt-1 text-[var(--ink-primary)]">
                      {item.title}
                    </h3>
                    {item.description && (
                      <p className="text-sm text-[var(--ink-secondary)] mt-1.5 line-clamp-2">{item.description}</p>
                    )}
                    {item.personalNotes && (
                      <p className="text-xs italic text-[var(--ink-muted)] mt-2 line-clamp-2">
                        &ldquo;{item.personalNotes}&rdquo;
                      </p>
                    )}
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-[var(--border-hairline)]">
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-[var(--accent-lavender)] hover:underline inline-flex items-center gap-1"
                      >
                        Visit link <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <span className="text-xs text-[var(--ink-muted)]">
                        {item.isFavourite ? 'Saved favourite' : 'Archived'}
                      </span>
                    )}
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => openEdit(item)} className="p-1.5 rounded hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)]">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => setDeleteTarget(item)} className="p-1.5 rounded hover:bg-[var(--bg-blush)] text-[var(--ink-muted)] hover:text-[#B4535E]">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Favourite' : 'Add Favourite'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Title</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Category</label>
              <select
                value={form.categoryName}
                onChange={(e) => setForm({ ...form, categoryName: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="input-field w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Why I love it (personal note)</label>
            <textarea
              rows={2}
              value={form.personalNotes}
              onChange={(e) => setForm({ ...form, personalNotes: e.target.value })}
              className="input-field w-full px-3 py-2 text-sm"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">External link (optional)</label>
              <input
                type="url"
                placeholder="https://..."
                value={form.externalUrl}
                onChange={(e) => setForm({ ...form, externalUrl: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Date added</label>
              <input
                type="date"
                value={form.dateAdded}
                onChange={(e) => setForm({ ...form, dateAdded: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg btn-secondary text-xs font-medium cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5" /> Upload cover photo
              <input type="file" accept="image/*" onChange={handleImageFile} className="hidden" />
            </label>
            {form.imageUrl && (
              <img src={form.imageUrl} alt="Preview" className="h-28 rounded-lg object-cover border border-[var(--border-hairline)]" />
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
              Save Favourite
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={catModal} onClose={() => setCatModal(false)} title="Add Custom Category" size="sm">
        <form onSubmit={handleAddCat} className="space-y-4">
          <input
            type="text"
            required
            placeholder="e.g., Podcasts, Cafés, Perfumes"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            className="input-field w-full px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCatModal(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
              Add
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Favourite"
        message={`Remove "${deleteTarget?.title}" from My Favourites?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
