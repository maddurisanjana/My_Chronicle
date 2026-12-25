import React, { useState } from 'react';
import {
  LayoutDashboard,
  Clock,
  Wallet,
  CalendarDays,
  Heart,
  BookOpen,
  Images,
  Quote,
  Target,
  User,
  Bell,
  Settings,
  Search,
  Moon,
  Sun,
  Menu,
  X,
  LogOut,
} from 'lucide-react';
import type { NavSection, Profile } from '../types/index.ts';
import { ASSETS } from '../lib/utils.ts';

interface NavGroup {
  label: string;
  items: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Daily Life',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'time', label: 'Time Tracker', icon: Clock },
      { id: 'expenses', label: 'Expenses', icon: Wallet },
      { id: 'calendar', label: 'Calendar', icon: CalendarDays },
    ],
  },
  {
    label: 'Memories & Mind',
    items: [
      { id: 'diary', label: 'Diary & Journal', icon: BookOpen },
      { id: 'favourites', label: 'My Favourites', icon: Heart },
      { id: 'gallery', label: 'Photo Gallery', icon: Images },
      { id: 'quotes', label: 'Words to Remember', icon: Quote },
    ],
  },
  {
    label: 'Growth & Account',
    items: [
      { id: 'goals', label: 'Goals & Achievements', icon: Target },
      { id: 'notifications', label: 'Reminders', icon: Bell },
      { id: 'profile', label: 'About Me', icon: User },
      { id: 'settings', label: 'Settings & Privacy', icon: Settings },
    ],
  },
];

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: 'Home',
  time: 'Time Tracker',
  expenses: 'Expenses',
  calendar: 'Calendar',
  favourites: 'My Favourites',
  diary: 'Diary & Journal',
  gallery: 'Photo Gallery',
  quotes: 'Words to Remember',
  goals: 'Goals & Achievements',
  profile: 'About Me',
  notifications: 'Reminders',
  settings: 'Settings & Privacy',
};

export function AppShell({
  active,
  onNavigate,
  profile,
  unreadCount,
  theme,
  onToggleTheme,
  onOpenSearch,
  onLogout,
  children,
}: {
  active: NavSection;
  onNavigate: (section: NavSection) => void;
  profile: Profile | null;
  unreadCount: number;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onLogout: () => void;
  children: React.ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleSelect = (section: NavSection) => {
    onNavigate(section);
    setDrawerOpen(false);
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[var(--bg-surface)] border-r border-[var(--border-hairline)]">
      <div className="px-6 pt-6 pb-5 flex items-center justify-between">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="text-left focus:outline-none"
        >
          <div className="font-display text-2xl font-semibold tracking-tight text-[var(--ink-primary)] whitespace-nowrap">
            My Chronicle
          </div>
          <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 whitespace-nowrap">
            My Life · My World
          </div>
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)]"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 pb-4 overflow-y-auto space-y-5" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="px-3 mb-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-[var(--bg-lavender)] text-[var(--accent-lavender)] font-medium'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadCount > 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-[var(--accent-blush)] font-medium">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-[var(--border-hairline)]">
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[var(--ink-muted)] hover:text-[#9D434E] hover:bg-[var(--bg-blush)] transition-colors whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {SidebarContent}
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/40 backdrop-blur-[2px] flex"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="w-72 max-w-[82vw] h-full animate-enter">{SidebarContent}</div>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-8 bg-[var(--bg-canvas)]/92 backdrop-blur-md border-b border-[var(--border-hairline)] flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-[var(--ink-muted)] whitespace-nowrap shrink-0 truncate">
              <span className="hidden sm:inline">My Chronicle</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="text-[var(--ink-primary)] font-medium">
                {SECTION_TITLES[active]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenSearch}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg btn-secondary text-xs text-[var(--ink-muted)] whitespace-nowrap shrink-0"
              aria-label="Search everything"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="relative p-2 rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] transition-colors"
              aria-label="Reminders and notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent-blush)] text-white text-[10px] font-mono tabular-nums flex items-center justify-center leading-none">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] transition-colors"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="w-8 h-8 rounded-full overflow-hidden border border-[var(--border-hairline)] shrink-0"
              aria-label="Open profile"
            >
              <img
                src={profile?.avatarUrl || ASSETS.avatarSanjana}
                alt={profile?.fullName || 'Profile'}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = ASSETS.avatarSanjana;
                }}
                className="w-full h-full object-cover"
              />
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
