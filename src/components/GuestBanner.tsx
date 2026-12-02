import React from 'react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../types';

interface GuestBannerProps {
  navigate: (route: AppRoute) => void;
}

export function GuestBanner({ navigate }: GuestBannerProps) {
  const { user, loadingAuth } = useAuth();
  if (loadingAuth || user) return null;

  return (
    <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-zinc-900/70 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 text-sm">
      <p className="text-zinc-600 dark:text-zinc-400 min-w-0">
        Guest Mode active · All processing runs locally in your browser with no permanent history saved.
      </p>
      <button
        type="button"
        onClick={() => navigate('login')}
        className="text-left sm:text-right text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
      >
        Sign in to save history
      </button>
    </div>
  );
}
