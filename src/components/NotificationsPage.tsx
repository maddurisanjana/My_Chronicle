import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, Plus, Trash2, Check } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { NotificationItem } from '../types/index.ts';
import { formatReadableDate, triggerBrowserNotification } from '../lib/utils.ts';
import { EmptyState, Modal, PageHeader, SkeletonRows } from './ui.tsx';

export function NotificationsPage({
  onCountChanged,
  onNotify,
}: {
  onCountChanged: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ title: '', message: '' });

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/notifications');
      const data = await res.json();
      setItems(data.notifications || []);
      onCountChanged();
    } catch {
      onNotify('error', 'Unable to load reminders.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  const markRead = async (id: number) => {
    await authFetch(`/api/notifications/${id}/read`, { method: 'PUT' });
    loadNotifications();
  };

  const markAllRead = async () => {
    await authFetch('/api/notifications/read-all', { method: 'PUT' });
    onNotify('success', 'All reminders marked as read.');
    loadNotifications();
  };

  const removeItem = async (id: number) => {
    await authFetch(`/api/notifications/${id}`, { method: 'DELETE' });
    loadNotifications();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/notifications', {
        method: 'POST',
        body: JSON.stringify({ ...form, type: 'custom' }),
      });
      if (!res.ok) throw new Error('Failed');
      triggerBrowserNotification(form.title, form.message, `custom-${Date.now()}`);
      setForm({ title: '', message: '' });
      setModalOpen(false);
      onNotify('success', 'Custom reminder created.');
      loadNotifications();
    } catch {
      onNotify('error', 'Unable to create reminder.');
    }
  };

  const enableBrowserAlerts = async () => {
    if (!('Notification' in window)) {
      onNotify('error', 'Browser notifications are not supported on this device.');
      return;
    }
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      await triggerBrowserNotification('My Chronicle', 'Reminders are now enabled on this browser.');
      onNotify('success', 'Browser notifications enabled.');
    } else {
      onNotify('error', 'Notification permission was denied in your browser settings.');
    }
  };

  const visible = filter === 'unread' ? items.filter((n) => !n.isRead) : items;

  return (
    <div className="space-y-6 animate-enter max-w-4xl">
      <PageHeader
        title="Reminders & Notifications"
        subtitle="Upcoming events, budget alerts, goal deadlines, and custom personal reminders."
        action={
          <>
            <button type="button" onClick={enableBrowserAlerts} className="btn-secondary px-3 py-2 rounded-lg text-xs font-medium">
              Enable Browser Alerts
            </button>
            <button type="button" onClick={markAllRead} className="btn-secondary px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5">
              <CheckCheck className="w-3.5 h-3.5" /> Mark all read
            </button>
            <button type="button" onClick={() => setModalOpen(true)} className="btn-primary px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Custom Reminder
            </button>
          </>
        }
      />

      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)]">
        {(['all', 'unread'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg capitalize ${
              filter === f ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-sm' : 'text-[var(--ink-muted)]'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {loading ? (
        <SkeletonRows count={4} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<Bell className="w-5 h-5" />}
          title="All caught up"
          description="Upcoming event reminders, budget threshold warnings, and goal deadlines appear here automatically without duplicates."
          actionLabel="Create Custom Reminder"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="surface-card divide-y divide-[var(--border-hairline)]">
          {visible.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex items-start justify-between gap-4 ${n.isRead ? 'opacity-65' : ''}`}
            >
              <div className="min-w-0">
                <p className="text-xs text-[var(--accent-lavender)] capitalize">
                  {n.type} · {formatReadableDate(n.createdAt)}
                  {!n.isRead ? ' · Unread' : ''}
                </p>
                <h3 className="text-sm font-semibold text-[var(--ink-primary)] mt-0.5">{n.title}</h3>
                <p className="text-xs text-[var(--ink-secondary)] mt-1">{n.message}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="p-2 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--accent-lavender)]"
                    aria-label="Mark as read"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeItem(n.id)}
                  className="p-2 rounded-lg hover:bg-[var(--bg-blush)] text-[var(--ink-muted)] hover:text-[#B4535E]"
                  aria-label="Delete reminder"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Custom Reminder" size="sm">
        <form onSubmit={handleCreate} className="space-y-4">
          <input
            type="text"
            required
            placeholder="Reminder title"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="input-field w-full px-3 py-2 text-sm"
          />
          <textarea
            required
            rows={3}
            placeholder="Reminder message"
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            className="input-field w-full p-3 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary px-4 py-2 rounded-lg text-sm">
              Cancel
            </button>
            <button type="submit" className="btn-primary px-5 py-2 rounded-lg text-sm font-medium">
              Save Reminder
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
