import React, { useState } from 'react';
import {
  ArrowRight,
  Clock,
  FileDown,
  FilePenLine,
  ImageDown,
  LayoutDashboard,
  Loader2,
  LogOut,
  SlidersHorizontal,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../types';

interface HomePageProps {
  navigate: (route: AppRoute) => void;
}

const TOOLS: Array<{
  route: AppRoute;
  name: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    route: 'photo-compressor',
    name: 'Photo Compressor',
    hint: 'JPG · PNG · WebP · AVIF',
    icon: ImageDown,
  },
  {
    route: 'photo-editor',
    name: 'Photo Editor',
    hint: 'Crop · Filters · Overlays',
    icon: SlidersHorizontal,
  },
  {
    route: 'pdf-compressor',
    name: 'PDF Compressor',
    hint: 'Lossless · Custom DPI',
    icon: FileDown,
  },
  {
    route: 'pdf-editor',
    name: 'PDF Editor',
    hint: 'Sign · Merge · Split',
    icon: FilePenLine,
  },
];

export function HomePage({ navigate }: HomePageProps) {
  const { user, profile, loadingAuth, signInWithGoogle, logout, authError, clearAuthError } =
    useAuth();
  const [signingIn, setSigningIn] = useState(false);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    await signInWithGoogle();
    setSigningIn(false);
  };

  const displayName = profile?.displayName || user?.displayName || 'Account';
  const email = profile?.email || user?.email || '';
  const avatarUrl = profile?.photoURL || user?.photoURL || '';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-14 space-y-8 sm:space-y-10">
      {/* Compact Header & Google Account / Login Section */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-6 sm:pb-8 border-b border-zinc-200 dark:border-zinc-800">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-display text-[clamp(1.625rem,3.5vw,2.25rem)] font-bold tracking-tight text-zinc-900 dark:text-zinc-50 leading-tight text-balance">
            Photo & PDF Tools
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Select a tool to start · Runs locally in your browser
          </p>
        </div>

        <div className="shrink-0 w-full lg:w-auto min-w-0">
          {loadingAuth ? (
            <div className="h-14 w-full lg:w-64 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 animate-pulse" />
          ) : user ? (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 shrink-0"
                  />
                ) : (
                  <span className="w-10 h-10 rounded-full bg-blue-600 text-white text-sm font-semibold flex items-center justify-center shrink-0">
                    {displayName.charAt(0).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {displayName}
                  </p>
                  {email && (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[200px] sm:max-w-[240px]">
                      {email}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:pl-2 sm:border-l sm:border-zinc-200 dark:sm:border-zinc-800">
                <button
                  type="button"
                  onClick={() => navigate('dashboard')}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  <span>Dashboard</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('history')}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>History</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('profile')}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <UserIcon className="w-3.5 h-3.5" />
                  <span>Profile</span>
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  aria-label="Sign out"
                  title="Sign out"
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="sm:hidden">Sign Out</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Guest Mode
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Sign in to save history
                </p>
              </div>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="h-10 px-4 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-900 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                    />
                  </svg>
                )}
                <span>{signingIn ? 'Signing in...' : 'Google Login'}</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {authError && (
        <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
          <span>{authError}</span>
          <button
            type="button"
            onClick={clearAuthError}
            className="underline font-medium shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tools Grid */}
      <section aria-label="Available Tools" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {TOOLS.map((tool) => {
          const Icon = tool.icon;
          return (
            <button
              key={tool.route}
              type="button"
              onClick={() => navigate(tool.route)}
              className="min-w-0 text-left rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 sm:p-6 hover:border-blue-600 dark:hover:border-blue-500 transition-colors flex flex-col justify-between gap-6 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-blue-600 dark:text-blue-400 group-hover:bg-blue-600 group-hover:text-white group-hover:border-blue-600 dark:group-hover:bg-blue-500 dark:group-hover:border-blue-500 transition-colors">
                  <Icon className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                    {tool.name}
                  </h2>
                  <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                    {tool.hint}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-zinc-100 dark:border-zinc-800 text-xs font-semibold text-blue-600 dark:text-blue-400">
                <span>Open Tool</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </div>
            </button>
          );
        })}
      </section>
    </div>
  );
}
