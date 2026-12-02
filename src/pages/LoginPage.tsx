import React, { useState } from 'react';
import { ArrowRight, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../types';

export function LoginPage({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { user, signInWithGoogle, authError, clearAuthError } = useAuth();
  const [signingIn, setSigningIn] = useState(false);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    const ok = await signInWithGoogle();
    setSigningIn(false);
    if (ok) {
      navigate('dashboard');
    }
  };

  if (user) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-7 text-center space-y-5">
          <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            You are signed in
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Signed in as {user.email}. Your processing history and retention preferences are active.
          </p>
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="w-full h-11 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
          >
            Go to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-14 sm:py-20">
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-7 sm:p-8 space-y-6">
        <div className="space-y-2 text-center">
          <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-50">
            Sign in to FolioPress
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Save your processing totals, searchable history, and profile preferences across sessions.
          </p>
        </div>

        {authError && (
          <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300 flex items-start justify-between gap-2">
            <span>{authError}</span>
            <button type="button" onClick={clearAuthError} className="underline shrink-0">
              Close
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={signingIn}
          className="w-full h-11 px-4 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 text-white dark:text-zinc-900 text-sm font-semibold inline-flex items-center justify-center gap-3 disabled:opacity-50 transition-colors"
        >
          {signingIn ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
              />
            </svg>
          )}
          <span>{signingIn ? 'Connecting with Google...' : 'Continue with Google'}</span>
        </button>

        <div className="relative flex items-center justify-center">
          <div className="border-t border-zinc-200 dark:border-zinc-800 w-full" />
          <span className="px-3 text-xs text-zinc-400 bg-white dark:bg-zinc-900">or</span>
          <div className="border-t border-zinc-200 dark:border-zinc-800 w-full" />
        </div>

        <button
          type="button"
          onClick={() => navigate('photo-compressor')}
          className="w-full h-11 px-4 rounded-lg border border-zinc-300 dark:border-zinc-700 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center justify-center gap-2 transition-colors"
        >
          <span>Continue in Guest Mode</span>
          <ArrowRight className="w-4 h-4" />
        </button>

        <div className="pt-2 flex items-start gap-2.5 text-xs text-zinc-500 dark:text-zinc-400">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <p>
            Files you compress or edit always remain in local browser memory and are never uploaded to our servers.
          </p>
        </div>
      </div>
    </div>
  );
}
