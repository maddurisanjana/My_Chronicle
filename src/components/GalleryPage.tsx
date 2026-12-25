import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Images,
  Heart,
  ChevronLeft,
  ChevronRight,
  X,
  Trash2,
  Pencil,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { GalleryImage, PhotoAlbum } from '../types/index.ts';
import { compressImageFile, formatReadableDate, todayISO } from '../lib/utils.ts';
import { ConfirmDialog, EmptyState, Modal, PageHeader, ProtectedImage, SkeletonRows } from './ui.tsx';

export function GalleryPage({
  autoOpenCreate,
  onClearAutoOpen,
  onNotify,
}: {
  autoOpenCreate?: boolean;
  onClearAutoOpen?: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [albums, setAlbums] = useState<PhotoAlbum[]>([]);
  const [images, setImages] = useState<GalleryImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedAlbum, setSelectedAlbum] = useState<number | 'all' | 'fav'>('all');

  const [uploadModal, setUploadModal] = useState(false);
  const [albumModal, setAlbumModal] = useState(false);
  const [editPhoto, setEditPhoto] = useState<GalleryImage | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GalleryImage | null>(null);

  const [newAlbum, setNewAlbum] = useState({ name: '', description: '' });
  const [uploadForm, setUploadForm] = useState({
    title: '',
    caption: '',
    albumId: '' as string,
    takenDate: todayISO(),
    isFavourite: false,
    dataUrl: '',
  });
  const [uploading, setUploading] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [aRes, iRes] = await Promise.all([authFetch('/api/albums'), authFetch('/api/gallery')]);
      const aJson = await aRes.json();
      const iJson = await iRes.json();
      setAlbums(aJson.albums || []);
      setImages(iJson.images || []);
    } catch {
      onNotify('error', 'Unable to load photo gallery.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (autoOpenCreate) {
      setUploadModal(true);
      onClearAutoOpen?.();
    }
  }, [autoOpenCreate]);

  const filtered = useMemo(() => {
    if (selectedAlbum === 'all') return images;
    if (selectedAlbum === 'fav') return images.filter((i) => i.isFavourite);
    return images.filter((i) => i.albumId === selectedAlbum);
  }, [images, selectedAlbum]);

  useEffect(() => {
    if (viewerIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setViewerIndex(null);
      if (e.key === 'ArrowRight') setViewerIndex((i) => (i === null ? null : (i + 1) % filtered.length));
      if (e.key === 'ArrowLeft') setViewerIndex((i) => (i === null ? null : (i - 1 + filtered.length) % filtered.length));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [viewerIndex, filtered.length]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 1440, 0.84);
      setUploadForm((p) => ({
        ...p,
        dataUrl,
        title: p.title || file.name.replace(/\.[^.]+$/, ''),
      }));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Invalid photo file.');
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadForm.dataUrl) {
      onNotify('error', 'Please choose a photo to upload.');
      return;
    }
    setUploading(true);
    try {
      const res = await authFetch('/api/gallery', {
        method: 'POST',
        body: JSON.stringify({
          title: uploadForm.title,
          caption: uploadForm.caption,
          albumId: uploadForm.albumId ? Number(uploadForm.albumId) : null,
          takenDate: uploadForm.takenDate,
          isFavourite: uploadForm.isFavourite,
          dataUrl: uploadForm.dataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      setUploadModal(false);
      setUploadForm({ title: '', caption: '', albumId: '', takenDate: todayISO(), isFavourite: false, dataUrl: '' });
      onNotify('success', 'Photo saved securely to your gallery.');
      loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not upload photo.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAlbum.name.trim()) return;
    try {
      const res = await authFetch('/api/albums', { method: 'POST', body: JSON.stringify(newAlbum) });
      if (!res.ok) throw new Error('Album already exists.');
      setNewAlbum({ name: '', description: '' });
      setAlbumModal(false);
      onNotify('success', 'Album created.');
      loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not create album.');
    }
  };

  const toggleFav = async (img: GalleryImage) => {
    try {
      await authFetch(`/api/gallery/${img.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...img, isFavourite: !img.isFavourite }),
      });
      loadData();
    } catch {
      onNotify('error', 'Could not update favourite status.');
    }
  };

  const handleUpdateCaption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPhoto) return;
    try {
      await authFetch(`/api/gallery/${editPhoto.id}`, {
        method: 'PUT',
        body: JSON.stringify(editPhoto),
      });
      setEditPhoto(null);
      onNotify('success', 'Photo details updated.');
      loadData();
    } catch {
      onNotify('error', 'Unable to update photo.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await authFetch(`/api/gallery/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      setViewerIndex(null);
      onNotify('success', 'Photo deleted.');
      loadData();
    } catch {
      onNotify('error', 'Unable to delete photo.');
    }
  };

  const activePhoto = viewerIndex !== null ? filtered[viewerIndex] : null;

  return (
    <div className="space-y-6 animate-enter">
      <PageHeader
        title="Personal Photo Gallery"
        subtitle="Privately stored photographs organized into albums and cherished memories."
        action={
          <>
            <button type="button" onClick={() => setAlbumModal(true)} className="btn-secondary px-3 py-2 rounded-lg text-xs font-medium">
              + Album
            </button>
            <button
              type="button"
              onClick={() => setUploadModal(true)}
              className="btn-primary px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Upload Photo
            </button>
          </>
        }
      />

      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedAlbum('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
            selectedAlbum === 'all' ? 'bg-[var(--bg-lavender)] text-[var(--accent-lavender)]' : 'text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          All Photos ({images.length})
        </button>
        <button
          type="button"
          onClick={() => setSelectedAlbum('fav')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
            selectedAlbum === 'fav' ? 'bg-[var(--bg-blush)] text-[var(--accent-blush)]' : 'text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          Favourites
        </button>
        {albums.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => setSelectedAlbum(a.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
              selectedAlbum === a.id ? 'bg-[var(--bg-lavender)] text-[var(--accent-lavender)]' : 'text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {a.name}
          </button>
        ))}
      </div>

      {loading ? (
        <SkeletonRows count={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Images className="w-5 h-5" />}
          title="No photos in this album yet"
          description="Upload private memories directly to your secured personal gallery. Only your signed-in account can view them."
          actionLabel="Upload First Photo"
          onAction={() => setUploadModal(true)}
        />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {filtered.map((img, idx) => (
            <figure key={img.id} className="surface-card overflow-hidden group flex flex-col">
              <button
                type="button"
                onClick={() => setViewerIndex(idx)}
                className="relative aspect-[4/3] overflow-hidden bg-[var(--bg-subtle)] w-full"
              >
                <ProtectedImage
                  imageId={img.externalUrl ? undefined : img.id}
                  externalUrl={img.externalUrl}
                  alt={img.title}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              </button>
              <figcaption className="p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--ink-primary)] truncate">{img.title}</p>
                  <p className="text-[11px] text-[var(--ink-muted)] font-mono tabular-nums">{formatReadableDate(img.takenDate)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleFav(img)}
                  className={`p-1.5 rounded-lg shrink-0 ${img.isFavourite ? 'text-[var(--accent-blush)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'}`}
                  aria-label="Toggle favourite"
                >
                  <Heart className={`w-3.5 h-3.5 ${img.isFavourite ? 'fill-current' : ''}`} />
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      {/* Fullscreen Viewer */}
      {activePhoto && viewerIndex !== null && (
        <div className="fixed inset-0 z-50 bg-black/92 flex flex-col justify-between p-4 sm:p-6">
          <div className="flex items-center justify-between text-white">
            <div className="min-w-0">
              <h3 className="font-display text-2xl font-semibold truncate">{activePhoto.title}</h3>
              <p className="text-xs text-white/70">
                {formatReadableDate(activePhoto.takenDate)}
                {activePhoto.caption ? ` · ${activePhoto.caption}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEditPhoto(activePhoto)}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20"
                aria-label="Edit caption"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(activePhoto)}
                className="p-2 rounded-lg bg-white/10 hover:bg-[#B4535E]"
                aria-label="Delete photo"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewerIndex(null)}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20"
                aria-label="Close viewer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center relative my-4 min-h-0">
            {filtered.length > 1 && (
              <button
                type="button"
                onClick={() => setViewerIndex((viewerIndex - 1 + filtered.length) % filtered.length)}
                className="absolute left-0 sm:left-4 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white"
                aria-label="Previous photo"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <div className="max-h-full max-w-4xl flex items-center justify-center overflow-hidden rounded-xl">
              <ProtectedImage
                imageId={activePhoto.externalUrl ? undefined : activePhoto.id}
                externalUrl={activePhoto.externalUrl}
                alt={activePhoto.title}
                className="max-h-[75vh] w-auto object-contain rounded-xl"
              />
            </div>
            {filtered.length > 1 && (
              <button
                type="button"
                onClick={() => setViewerIndex((viewerIndex + 1) % filtered.length)}
                className="absolute right-0 sm:right-4 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white"
                aria-label="Next photo"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="text-center text-xs text-white/60 font-mono tabular-nums">
            {viewerIndex + 1} / {filtered.length}
          </div>
        </div>
      )}

      {/* Upload Modal */}
      <Modal open={uploadModal} onClose={() => setUploadModal(false)} title="Upload Photo">
        <form onSubmit={handleUpload} className="space-y-4">
          <label className="flex flex-col items-center justify-center border border-dashed border-[var(--border-hairline)] rounded-xl p-6 cursor-pointer hover:bg-[var(--bg-subtle)]/50 transition-colors">
            {uploadForm.dataUrl ? (
              <img src={uploadForm.dataUrl} alt="Selected preview" className="max-h-48 rounded-lg object-contain" />
            ) : (
              <>
                <Upload className="w-6 h-6 text-[var(--accent-lavender)] mb-2" />
                <span className="text-sm font-medium">Choose a photo</span>
                <span className="text-xs text-[var(--ink-muted)] mt-1">JPEG, PNG, WebP, or GIF</span>
              </>
            )}
            <input type="file" accept="image/*" onChange={handleFilePick} className="hidden" />
          </label>

          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder="Title"
              value={uploadForm.title}
              onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })}
              className="input-field px-3 py-2 text-sm"
            />
            <select
              value={uploadForm.albumId}
              onChange={(e) => setUploadForm({ ...uploadForm, albumId: e.target.value })}
              className="input-field px-3 py-2 text-sm"
            >
              <option value="">No album</option>
              {albums.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <input
            type="text"
            placeholder="Caption or memory note"
            value={uploadForm.caption}
            onChange={(e) => setUploadForm({ ...uploadForm, caption: e.target.value })}
            className="input-field w-full px-3 py-2 text-sm"
          />

          <div className="flex items-center justify-between">
            <input
              type="date"
              value={uploadForm.takenDate}
              onChange={(e) => setUploadForm({ ...uploadForm, takenDate: e.target.value })}
              className="input-field px-3 py-2 text-xs tabular-nums"
            />
            <label className="flex items-center gap-1.5 text-xs text-[var(--ink-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={uploadForm.isFavourite}
                onChange={(e) => setUploadForm({ ...uploadForm, isFavourite: e.target.checked })}
                className="accent-[var(--accent-blush)]"
              />
              Mark favourite
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUploadModal(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm">
              Cancel
            </button>
            <button type="submit" disabled={uploading} className="btn-primary px-5 py-2 rounded-lg text-sm font-medium disabled:opacity-60">
              {uploading ? 'Uploading...' : 'Save Photo'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit caption modal */}
      <Modal open={Boolean(editPhoto)} onClose={() => setEditPhoto(null)} title="Edit Photo Details" size="sm">
        {editPhoto && (
          <form onSubmit={handleUpdateCaption} className="space-y-4">
            <input
              type="text"
              required
              value={editPhoto.title}
              onChange={(e) => setEditPhoto({ ...editPhoto, title: e.target.value })}
              className="input-field w-full px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Caption"
              value={editPhoto.caption || ''}
              onChange={(e) => setEditPhoto({ ...editPhoto, caption: e.target.value })}
              className="input-field w-full px-3 py-2 text-sm"
            />
            <select
              value={editPhoto.albumId ?? ''}
              onChange={(e) => setEditPhoto({ ...editPhoto, albumId: e.target.value ? Number(e.target.value) : null })}
              className="input-field w-full px-3 py-2 text-sm"
            >
              <option value="">No album</option>
              {albums.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditPhoto(null)} className="btn-secondary px-4 py-2 rounded-lg text-sm">
                Cancel
              </button>
              <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
                Save
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={albumModal} onClose={() => setAlbumModal(false)} title="Create Album" size="sm">
        <form onSubmit={handleCreateAlbum} className="space-y-4">
          <input
            type="text"
            required
            placeholder="Album name"
            value={newAlbum.name}
            onChange={(e) => setNewAlbum({ ...newAlbum, name: e.target.value })}
            className="input-field w-full px-3 py-2 text-sm"
          />
          <textarea
            rows={2}
            placeholder="Description (optional)"
            value={newAlbum.description}
            onChange={(e) => setNewAlbum({ ...newAlbum, description: e.target.value })}
            className="input-field w-full px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAlbumModal(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
              Create Album
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Photo"
        message={`Permanently delete "${deleteTarget?.title}"?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
