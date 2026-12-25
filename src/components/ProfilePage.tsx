import React, { useEffect, useState } from 'react';
import { Camera, Plus, Trash2, Save } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { Profile } from '../types/index.ts';
import { ASSETS, compressImageFile } from '../lib/utils.ts';
import { PageHeader } from './ui.tsx';

export function ProfilePage({
  profile,
  onProfileUpdated,
  onNotify,
}: {
  profile: Profile | null;
  onProfileUpdated: (p: Profile) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [form, setForm] = useState({
    fullName: profile?.fullName || 'Sanjana',
    avatarUrl: profile?.avatarUrl || ASSETS.avatarSanjana,
    dateOfBirth: profile?.dateOfBirth || '',
    bio: profile?.bio || '',
    hobbies: profile?.hobbies || '',
    favouriteThings: profile?.favouriteThings || '',
    preferences: profile?.preferences || '',
    ambitions: profile?.ambitions || '',
    futurePlans: profile?.futurePlans || '',
    importantDates: profile?.importantDates || [],
    milestones: profile?.milestones || [],
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setForm({
      fullName: profile.fullName || 'Sanjana',
      avatarUrl: profile.avatarUrl || ASSETS.avatarSanjana,
      dateOfBirth: profile.dateOfBirth || '',
      bio: profile.bio || '',
      hobbies: profile.hobbies || '',
      favouriteThings: profile.favouriteThings || '',
      preferences: profile.preferences || '',
      ambitions: profile.ambitions || '',
      futurePlans: profile.futurePlans || '',
      importantDates: profile.importantDates || [],
      milestones: profile.milestones || [],
    });
  }, [profile]);

  const handleAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 512, 0.85);
      setForm((p) => ({ ...p, avatarUrl: dataUrl }));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Invalid photo.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/profile', { method: 'PUT', body: JSON.stringify(form) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update profile.');
      onProfileUpdated(data.profile);
      onNotify('success', 'Your profile has been updated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-enter max-w-4xl">
      <PageHeader
        title="About Me"
        subtitle="Your private personal profile, story, preferences, ambitions, and life milestones."
      />

      <form onSubmit={handleSave} className="space-y-6">
        {/* Identity Card */}
        <section className="surface-card p-6 flex flex-col sm:flex-row sm:items-center gap-6">
          <div className="relative w-24 h-24 rounded-full overflow-hidden border border-[var(--border-hairline)] shrink-0">
            <img
              src={form.avatarUrl || ASSETS.avatarSanjana}
              alt={form.fullName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <label
              className="absolute inset-0 bg-black/35 opacity-0 hover:opacity-100 flex items-center justify-center text-white cursor-pointer transition-opacity"
              aria-label="Change profile picture"
            >
              <Camera className="w-5 h-5" />
              <input type="file" accept="image/*" onChange={handleAvatar} className="hidden" />
            </label>
          </div>
          <div className="grid sm:grid-cols-2 gap-4 flex-1">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Full Name</label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Date of Birth</label>
              <input
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                className="input-field w-full px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
        </section>

        {/* Bio & Preferences */}
        <section className="surface-card p-6 space-y-4">
          <h3 className="font-display text-2xl font-semibold">Story &amp; Preferences</h3>
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Personal Introduction</label>
            <textarea
              rows={3}
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              placeholder="Write a few lines about who you are right now..."
              className="input-field w-full p-3 text-sm"
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Hobbies &amp; Interests</label>
              <textarea
                rows={2}
                value={form.hobbies}
                onChange={(e) => setForm({ ...form, hobbies: e.target.value })}
                className="input-field w-full p-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Favourite Things</label>
              <textarea
                rows={2}
                value={form.favouriteThings}
                onChange={(e) => setForm({ ...form, favouriteThings: e.target.value })}
                className="input-field w-full p-3 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Personal Preferences</label>
            <textarea
              rows={2}
              value={form.preferences}
              onChange={(e) => setForm({ ...form, preferences: e.target.value })}
              className="input-field w-full p-3 text-sm"
            />
          </div>
        </section>

        {/* Ambitions */}
        <section className="surface-card p-6 space-y-4">
          <h3 className="font-display text-2xl font-semibold">Ambitions &amp; Future Plans</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Personal Ambitions</label>
              <textarea
                rows={3}
                value={form.ambitions}
                onChange={(e) => setForm({ ...form, ambitions: e.target.value })}
                className="input-field w-full p-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1">Future Plans</label>
              <textarea
                rows={3}
                value={form.futurePlans}
                onChange={(e) => setForm({ ...form, futurePlans: e.target.value })}
                className="input-field w-full p-3 text-sm"
              />
            </div>
          </div>
        </section>

        {/* Important Dates */}
        <section className="surface-card p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-2xl font-semibold">Important Dates</h3>
            <button
              type="button"
              onClick={() =>
                setForm((p) => ({
                  ...p,
                  importantDates: [...p.importantDates, { id: String(Date.now()), label: '', date: '' }],
                }))
              }
              className="btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Date
            </button>
          </div>
          {form.importantDates.map((row, idx) => (
            <div key={row.id} className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Label (e.g., Sister's Birthday)"
                value={row.label}
                onChange={(e) => {
                  const next = [...form.importantDates];
                  next[idx] = { ...row, label: e.target.value };
                  setForm({ ...form, importantDates: next });
                }}
                className="input-field flex-1 px-3 py-2 text-sm"
              />
              <input
                type="date"
                value={row.date}
                onChange={(e) => {
                  const next = [...form.importantDates];
                  next[idx] = { ...row, date: e.target.value };
                  setForm({ ...form, importantDates: next });
                }}
                className="input-field px-3 py-2 text-sm tabular-nums"
              />
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({ ...p, importantDates: p.importantDates.filter((d) => d.id !== row.id) }))
                }
                className="p-2 text-[var(--ink-muted)] hover:text-[#B4535E]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </section>

        {/* Personal Milestones */}
        <section className="surface-card p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-2xl font-semibold">Personal Milestones</h3>
            <button
              type="button"
              onClick={() =>
                setForm((p) => ({
                  ...p,
                  milestones: [...p.milestones, { id: String(Date.now()), title: '', date: '', note: '' }],
                }))
              }
              className="btn-secondary px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Milestone
            </button>
          </div>
          {form.milestones.map((m, idx) => (
            <div key={m.id} className="grid sm:grid-cols-12 gap-2 items-center">
              <input
                type="text"
                placeholder="Milestone"
                value={m.title}
                onChange={(e) => {
                  const next = [...form.milestones];
                  next[idx] = { ...m, title: e.target.value };
                  setForm({ ...form, milestones: next });
                }}
                className="input-field sm:col-span-4 px-3 py-2 text-sm"
              />
              <input
                type="date"
                value={m.date}
                onChange={(e) => {
                  const next = [...form.milestones];
                  next[idx] = { ...m, date: e.target.value };
                  setForm({ ...form, milestones: next });
                }}
                className="input-field sm:col-span-3 px-3 py-2 text-sm tabular-nums"
              />
              <input
                type="text"
                placeholder="Short note"
                value={m.note}
                onChange={(e) => {
                  const next = [...form.milestones];
                  next[idx] = { ...m, note: e.target.value };
                  setForm({ ...form, milestones: next });
                }}
                className="input-field sm:col-span-4 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({ ...p, milestones: p.milestones.filter((x) => x.id !== m.id) }))
                }
                className="p-2 text-[var(--ink-muted)] hover:text-[#B4535E] sm:col-span-1 justify-self-end"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="btn-primary px-6 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
    </div>
  );
}
