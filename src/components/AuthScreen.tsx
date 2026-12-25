import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Moon, Sun, User, ArrowRight } from 'lucide-react';
import {
  registerWithEmail,
  resetPassword,
  signInWithEmail,
  signInWithGoogle,
} from '../lib/firebase.ts';
import { ASSETS } from '../lib/utils.ts';

type Mode = 'login' | 'register' | 'reset';

export function AuthScreen({
  theme,
  onToggleTheme,
}: {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}) {
  const [mode, setMode] = useState<Mode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const friendlyError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return 'Email/password sign-in is not yet enabled in your Firebase project. Please use "Continue with Google" below for instant access.';
    }
    if (code === 'auth/popup-closed-by-user') return 'Sign-in popup was closed. Please try again.';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Email or password did not match our records.';
    }
    if (code === 'auth/email-already-in-use') return 'An account with this email already exists.';
    if (code === 'auth/weak-password') return 'Please choose a stronger password (at least 6 characters).';
    if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
    return err instanceof Error ? err.message : 'Unable to sign in right now. Please try again.';
  };

  const handleGoogle = async () => {
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      await signInWithGoogle(remember);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email.trim(), password, remember);
      } else if (mode === 'register') {
        if (!fullName.trim()) {
          setError('Please enter your name.');
          setLoading(false);
          return;
        }
        await registerWithEmail(fullName.trim(), email.trim(), password, remember);
      } else {
        await resetPassword(email.trim());
        setMessage('Password reset instructions have been sent to your email.');
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] grid lg:grid-cols-12">
      {/* Left editorial panel */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 overflow-hidden bg-[#262120]">
        <img
          src={ASSETS.loginSanctuary}
          alt="A sunlit personal desk with a linen-bound diary, teacup, and dried lavender"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#1E191B]/85 via-[#1E191B]/25 to-[#1E191B]/10" />
        <div className="relative z-10 flex flex-col justify-between p-12 xl:p-16 text-[#F8F4F0] w-full">
          <div className="font-display text-2xl font-semibold tracking-tight">
            My Chronicle
          </div>
          <div className="max-w-lg">
            <p className="text-xs tracking-wide text-[#E4D9D5] mb-3">
              Private Personal Sanctuary
            </p>
            <h1 className="font-display text-5xl xl:text-6xl font-medium leading-[1.06] editorial-headline">
              My Life. My Memories. My Plans. My World.
            </h1>
            <p className="mt-5 text-sm leading-relaxed text-[#E9DFDB]/90 max-w-md">
              A quiet, private space to track your hours and spending, keep meaningful dates, preserve photographs, write honestly, and watch your goals unfold.
            </p>
          </div>
        </div>
      </div>

      {/* Right form panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="flex items-center justify-between">
          <span className="font-display text-2xl font-semibold lg:invisible">
            My Chronicle
          </span>
          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2.5 rounded-lg btn-secondary text-[var(--ink-secondary)]"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="w-full max-w-md mx-auto py-8 animate-enter">
          <h2 className="font-display text-4xl font-semibold text-[var(--ink-primary)] editorial-headline">
            {mode === 'login'
              ? 'Welcome back'
              : mode === 'register'
              ? 'Create your space'
              : 'Reset password'}
          </h2>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            {mode === 'login'
              ? 'Sign in to access your private records, memories, and plans.'
              : mode === 'register'
              ? 'Start keeping everything about your life in one calm, private place.'
              : 'Enter your email address and we will send you a reset link.'}
          </p>

          {/* Primary Google Sign-In button */}
          <button
            type="button"
            onClick={handleGoogle}
            disabled={loading}
            className="mt-7 w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl btn-secondary text-sm font-medium disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-[var(--border-hairline)]" />
            <span className="text-xs text-[var(--ink-muted)]">or with email</span>
            <div className="h-px flex-1 bg-[var(--border-hairline)]" />
          </div>

          {error && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-[#FDF2F3] dark:bg-[#2F1D21] border border-[#EBC6CC] dark:border-[#63363F] text-xs text-[#8D3441] dark:text-[#F0BAC2] leading-relaxed">
              {error}
            </div>
          )}

          {message && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-[#F0F6F3] dark:bg-[#1C2A24] border border-[#C3DBCE] dark:border-[#395B4A] text-xs text-[#2F5B47] dark:text-[#A9D1BE] leading-relaxed">
              {message}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  Full name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Sanjana"
                    className="input-field w-full pl-10 pr-4 py-2.5 text-sm"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="input-field w-full pl-10 pr-4 py-2.5 text-sm"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <label className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="input-field w-full pl-10 pr-10 py-2.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'login' && (
              <div className="flex items-center justify-between text-xs pt-1">
                <label className="flex items-center gap-2 text-[var(--ink-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="rounded border-[var(--border-hairline)] accent-[var(--accent-lavender)]"
                  />
                  Remember this session
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setError(null);
                    setMessage(null);
                  }}
                  className="text-[var(--accent-lavender)] hover:underline font-medium"
                >
                  Forgot password?
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-medium mt-2 disabled:opacity-60"
            >
              <span>
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign in'
                  : mode === 'register'
                  ? 'Create account'
                  : 'Send reset link'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-6 text-center text-xs text-[var(--ink-muted)]">
            {mode === 'login' ? (
              <>
                New here?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                    setMessage(null);
                  }}
                  className="text-[var(--accent-lavender)] font-medium hover:underline"
                >
                  Create your personal account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setMessage(null);
                  }}
                  className="text-[var(--accent-lavender)] font-medium hover:underline"
                >
                  Sign in instead
                </button>
              </>
            )}
          </div>
        </div>

        <p className="text-xs text-[var(--ink-muted)] text-center">
          Strictly private · Only you can access your records
        </p>
      </div>
    </div>
  );
}
