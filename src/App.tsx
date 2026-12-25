import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, authFetch, logOut } from './lib/firebase.ts';
import type { NavSection, Profile, UserSettings } from './types/index.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { AppShell } from './components/AppShell.tsx';
import { GlobalSearchModal } from './components/GlobalSearchModal.tsx';
import { ToastBanner } from './components/ui.tsx';
import { DashboardPage } from './components/DashboardPage.tsx';
import { TimeTrackerPage } from './components/TimeTrackerPage.tsx';
import { ExpensesPage } from './components/ExpensesPage.tsx';
import { CalendarPage } from './components/CalendarPage.tsx';
import { DiaryPage } from './components/DiaryPage.tsx';
import { FavouritesPage } from './components/FavouritesPage.tsx';
import { GalleryPage } from './components/GalleryPage.tsx';
import { QuotesPage } from './components/QuotesPage.tsx';
import { GoalsPage } from './components/GoalsPage.tsx';
import { ProfilePage } from './components/ProfilePage.tsx';
import { NotificationsPage } from './components/NotificationsPage.tsx';
import { SettingsPage } from './components/SettingsPage.tsx';

const DEFAULT_SETTINGS: UserSettings = {
  theme: 'light',
  currency: 'INR',
  monthlyBudget: 25000,
  dashboardWidgets: {
    schedule: true,
    events: true,
    expenses: true,
    activity: true,
    notesDiary: true,
    quote: true,
    gallery: true,
    goals: true,
    reminders: true,
  },
  notificationPrefs: {
    browserEnabled: false,
    eventAlerts: true,
    budgetAlerts: true,
    goalAlerts: true,
    defaultReminderMinutes: 30,
  },
  hasDiaryLock: false,
};

export default function App() {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [active, setActive] = useState<NavSection>('dashboard');
  const [autoOpenCreate, setAutoOpenCreate] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  // Register Service Worker for notifications
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  // Apply light/dark class on <html>
  useEffect(() => {
    const isDark = settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
  }, [settings.theme]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await authFetch('/api/bootstrap');
      if (!res.ok) return;
      const data = await res.json();
      if (data.profile) setProfile(data.profile);
      if (data.settings) setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
      setUnreadCount(data.unreadCount || 0);
    } catch {
      notify('error', 'Unable to connect to your personal database.');
    }
  }, [notify]);

  useEffect(() => {
    if (fbUser) {
      loadBootstrap();
    } else {
      setProfile(null);
      setUnreadCount(0);
    }
  }, [fbUser, loadBootstrap]);

  const handleUpdateSettings = async (partial: Partial<UserSettings>) => {
    const next = { ...settings, ...partial };
    setSettings(next);
    if (!fbUser) return;
    try {
      const res = await authFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(partial),
      });
      const data = await res.json();
      if (res.ok && data.settings) {
        setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
      }
    } catch {
      notify('error', 'Could not save settings.');
    }
  };

  const handleToggleTheme = () => {
    handleUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
  };

  const handleNavigate = (section: NavSection, openCreate = false) => {
    setActive(section);
    setAutoOpenCreate(openCreate);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    await logOut();
    setActive('dashboard');
  };

  // Keyboard shortcut Cmd/Ctrl+K for global search
  useEffect(() => {
    if (!fbUser) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fbUser]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex flex-col items-center justify-center">
        <div className="font-display text-3xl font-semibold text-[var(--ink-primary)]">
          My Chronicle
        </div>
        <p className="text-xs text-[var(--ink-muted)] mt-2">Opening your private space...</p>
      </div>
    );
  }

  if (!fbUser) {
    return (
      <>
        <AuthScreen theme={settings.theme} onToggleTheme={handleToggleTheme} />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  return (
    <>
      <AppShell
        active={active}
        onNavigate={(s) => handleNavigate(s, false)}
        profile={profile}
        unreadCount={unreadCount}
        theme={settings.theme}
        onToggleTheme={handleToggleTheme}
        onOpenSearch={() => setSearchOpen(true)}
        onLogout={handleLogout}
      >
        {active === 'dashboard' && (
          <DashboardPage
            profile={profile}
            settings={settings}
            onNavigate={handleNavigate}
            onUpdateSettings={handleUpdateSettings}
            onNotify={notify}
          />
        )}
        {active === 'time' && (
          <TimeTrackerPage
            autoOpenCreate={autoOpenCreate}
            onClearAutoOpen={() => setAutoOpenCreate(false)}
            onNotify={notify}
          />
        )}
        {active === 'expenses' && (
          <ExpensesPage
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            autoOpenCreate={autoOpenCreate}
            onClearAutoOpen={() => setAutoOpenCreate(false)}
            onNotify={notify}
          />
        )}
        {active === 'calendar' && (
          <CalendarPage
            autoOpenCreate={autoOpenCreate}
            onClearAutoOpen={() => setAutoOpenCreate(false)}
            onNotify={notify}
          />
        )}
        {active === 'diary' && (
          <DiaryPage
            settings={settings}
            onSettingsChanged={loadBootstrap}
            autoOpenCreate={autoOpenCreate}
            onClearAutoOpen={() => setAutoOpenCreate(false)}
            onNotify={notify}
          />
        )}
        {active === 'favourites' && (
          <FavouritesPage
            autoOpenCreate={autoOpenCreate}
            onClearAutoOpen={() => setAutoOpenCreate(false)}
            onNotify={notify}
          />
        )}
        {active === 'gallery' && (
          <GalleryPage
            autoOpenCreate={autoOpenCreate}
            onClearAutoOpen={() => setAutoOpenCreate(false)}
            onNotify={notify}
          />
        )}
        {active === 'quotes' && (
          <QuotesPage
            autoOpenCreate={autoOpenCreate}
            onClearAutoOpen={() => setAutoOpenCreate(false)}
            onNotify={notify}
          />
        )}
        {active === 'goals' && (
          <GoalsPage
            autoOpenCreate={autoOpenCreate}
            onClearAutoOpen={() => setAutoOpenCreate(false)}
            onNotify={notify}
          />
        )}
        {active === 'profile' && (
          <ProfilePage profile={profile} onProfileUpdated={setProfile} onNotify={notify} />
        )}
        {active === 'notifications' && (
          <NotificationsPage onCountChanged={loadBootstrap} onNotify={notify} />
        )}
        {active === 'settings' && (
          <SettingsPage settings={settings} onUpdateSettings={handleUpdateSettings} onNotify={notify} />
        )}
      </AppShell>

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={(s) => handleNavigate(s, false)}
      />
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
