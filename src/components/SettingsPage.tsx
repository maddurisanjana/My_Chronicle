import React, { useState } from 'react';
import { Download, Moon, Sun, ShieldCheck, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { CurrencyCode, UserSettings } from '../types/index.ts';
import { downloadFile, todayISO } from '../lib/utils.ts';
import { ConfirmDialog, PageHeader } from './ui.tsx';

export function SettingsPage({
  settings,
  onUpdateSettings,
  onNotify,
}: {
  settings: UserSettings;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}) {
  const [exporting, setExporting] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await authFetch('/api/export');
      const data = await res.json();
      downloadFile(JSON.stringify(data, null, 2), `my-chronicle-backup-${todayISO()}.json`, 'application/json');
      onNotify('success', 'Full personal backup downloaded.');
    } catch {
      onNotify('error', 'Unable to export backup.');
    } finally {
      setExporting(false);
    }
  };

  const handleClearAll = async () => {
    try {
      await authFetch('/api/account/data', { method: 'DELETE' });
      setClearConfirm(false);
      onNotify('success', 'All personal records have been deleted.');
    } catch {
      onNotify('error', 'Unable to delete account data.');
    }
  };

  return (
    <div className="space-y-6 animate-enter max-w-3xl">
      <PageHeader
        title="Settings & Privacy"
        subtitle="Manage appearance, currency, reminder preferences, backups, and your private data."
      />

      {/* Appearance & Currency */}
      <section className="surface-card p-6 space-y-5">
        <h3 className="font-display text-2xl font-semibold">Preferences</h3>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium">Theme</p>
            <p className="text-xs text-[var(--ink-muted)]">Switch between warm light and soft dark mode.</p>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-[var(--bg-subtle)]">
            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'light' })}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                settings.theme === 'light' ? 'bg-[var(--bg-surface)] shadow-sm' : 'text-[var(--ink-muted)]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" /> Light
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'dark' })}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                settings.theme === 'dark' ? 'bg-[var(--bg-surface)] shadow-sm' : 'text-[var(--ink-muted)]'
              }`}
            >
              <Moon className="w-3.5 h-3.5" /> Dark
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-4 border-t border-[var(--border-hairline)]">
          <div>
            <p className="text-sm font-medium">Default Currency</p>
            <p className="text-xs text-[var(--ink-muted)]">Used across Expense Tracker and budget summaries.</p>
          </div>
          <select
            value={settings.currency}
            onChange={(e) => onUpdateSettings({ currency: e.target.value as CurrencyCode })}
            className="input-field px-3 py-2 text-sm"
          >
            <option value="INR">Indian Rupee (₹ INR)</option>
            <option value="USD">US Dollar ($ USD)</option>
            <option value="EUR">Euro (€ EUR)</option>
            <option value="GBP">British Pound (£ GBP)</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-4 pt-4 border-t border-[var(--border-hairline)]">
          <div>
            <p className="text-sm font-medium">Monthly Budget</p>
            <p className="text-xs text-[var(--ink-muted)]">Triggers warnings at 80% and 100% spending.</p>
          </div>
          <input
            type="number"
            min="0"
            value={settings.monthlyBudget}
            onChange={(e) => onUpdateSettings({ monthlyBudget: Number(e.target.value) || 0 })}
            className="input-field w-36 px-3 py-2 text-sm font-mono tabular-nums text-right"
          />
        </div>
      </section>

      {/* Notifications */}
      <section className="surface-card p-6 space-y-4">
        <h3 className="font-display text-2xl font-semibold">Notification Preferences</h3>
        {[
          { key: 'eventAlerts', label: 'Event reminders' },
          { key: 'budgetAlerts', label: 'Budget threshold alerts' },
          { key: 'goalAlerts', label: 'Goal deadline alerts' },
        ].map((item) => (
          <label key={item.key} className="flex items-center justify-between text-sm cursor-pointer">
            <span>{item.label}</span>
            <input
              type="checkbox"
              checked={Boolean(settings.notificationPrefs[item.key as keyof typeof settings.notificationPrefs])}
              onChange={(e) =>
                onUpdateSettings({
                  notificationPrefs: {
                    ...settings.notificationPrefs,
                    [item.key]: e.target.checked,
                  },
                })
              }
              className="w-4 h-4 accent-[var(--accent-lavender)]"
            />
          </label>
        ))}
        <p className="text-xs text-[var(--ink-muted)] pt-3 border-t border-[var(--border-hairline)] leading-relaxed">
          A Service Worker is installed for in-browser and background reminder delivery. To receive OS-level push alerts even when all browser tabs are closed, configure <code>VAPID_PUBLIC_KEY</code> and <code>VAPID_PRIVATE_KEY</code> in your server environment.
        </p>
      </section>

      {/* Privacy & Backup */}
      <section className="surface-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[var(--accent-sage)]" />
          <h3 className="font-display text-2xl font-semibold">Backup &amp; Privacy</h3>
        </div>
        <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
          Every record, diary entry, transaction, and photo is stored privately under your authenticated account. Download a full JSON backup anytime.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="btn-secondary px-4 py-2.5 rounded-lg text-sm font-medium flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Preparing backup...' : 'Download Full Backup (JSON)'}
          </button>
          <button
            type="button"
            onClick={() => setClearConfirm(true)}
            className="px-4 py-2.5 rounded-lg text-sm font-medium text-[#9D434E] border border-[#EBC6CC] dark:border-[#63363F] hover:bg-[var(--bg-blush)] flex items-center gap-2 transition-colors"
          >
            <Trash2 className="w-4 h-4" /> Clear All Personal Data
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={clearConfirm}
        title="Delete All Personal Data?"
        message="This permanently removes your activities, expenses, calendar events, diary entries, notes, favourites, gallery photos, quotes, and goals. Consider downloading a backup first."
        confirmLabel="Yes, Delete Everything"
        onConfirm={handleClearAll}
        onCancel={() => setClearConfirm(false)}
      />
    </div>
  );
}
