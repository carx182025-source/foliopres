import React, { useState } from 'react';
import { Check, Loader2, LogOut, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { AppRoute } from '../types';

const RETENTION_OPTIONS = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 365, label: '1 year' },
  { days: 0, label: 'Keep forever' },
];

export function SettingsPage({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { user, profile, saveRetention, clearHistory, logout, deleteAccount } = useAuth();
  const { theme, setTheme } = useTheme();
  const [savingRetention, setSavingRetention] = useState(false);
  const [retentionSaved, setRetentionSaved] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearedCount, setClearedCount] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-5">
        <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-50">
          Account Settings
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Sign in with Google to configure history retention, clear stored records, or manage your account.
        </p>
        <button
          type="button"
          onClick={() => navigate('login')}
          className="h-10 px-5 rounded-lg bg-blue-600 text-white text-sm font-semibold"
        >
          Sign In with Google
        </button>
      </div>
    );
  }

  const handleRetentionChange = async (days: number) => {
    setSavingRetention(true);
    setRetentionSaved(false);
    setError(null);
    try {
      await saveRetention(days);
      setRetentionSaved(true);
      setTimeout(() => setRetentionSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update retention policy');
    } finally {
      setSavingRetention(false);
    }
  };

  const handleClearHistory = async () => {
    setClearing(true);
    setError(null);
    try {
      const count = await clearHistory();
      setClearedCount(count);
      setConfirmClear(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear history');
    } finally {
      setClearing(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    setError(null);
    try {
      await deleteAccount();
      navigate('home');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not delete account. Please sign in again and retry.'
      );
      setDeletingAccount(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Account Settings
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Manage appearance, history retention policy, and account lifecycle for {profile?.email || user.email}.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Appearance */}
      <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Appearance</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Choose Light or Dark workspace theme.
          </p>
        </div>
        <div className="flex sm:inline-flex w-full sm:w-auto p-1 rounded-lg bg-zinc-100 dark:bg-zinc-800">
          {(['light', 'dark'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setTheme(mode)}
              className={`flex-1 sm:flex-initial min-h-[38px] px-4 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                theme === mode
                  ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {mode} Mode
            </button>
          ))}
        </div>
      </section>

      {/* Retention Policy */}
      <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              History Retention Policy
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Records older than your chosen window are automatically purged.
            </p>
          </div>
          {savingRetention && <Loader2 className="w-4 h-4 animate-spin text-blue-600" />}
          {retentionSaved && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />
              <span>Saved</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {RETENTION_OPTIONS.map((opt) => {
            const active = (profile?.retentionDays ?? 30) === opt.days;
            return (
              <button
                key={opt.days}
                type="button"
                onClick={() => void handleRetentionChange(opt.days)}
                className={`py-2.5 px-3 rounded-lg border text-xs font-medium transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                    : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Clear History & Session */}
      <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 divide-y divide-zinc-200 dark:divide-zinc-800">
        <div className="p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Clear Processing History
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Permanently remove all saved job logs from your account.
              {clearedCount !== null && ` (${clearedCount} records deleted)`}
            </p>
          </div>
          {confirmClear ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleClearHistory()}
                disabled={clearing}
                className="h-9 px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {clearing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm Clear</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="h-9 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="h-9 px-4 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 shrink-0"
            >
              Clear All History
            </button>
          )}
        </div>

        <div className="p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Sign Out</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Return to Guest Mode on this device.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              const confirmed = await logout();
              if (confirmed) navigate('home');
            }}
            className="h-9 px-4 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log Out</span>
          </button>
        </div>

        <div className="p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-red-600 dark:text-red-400">
              Delete Account
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Delete your FolioPress profile, all history records, and authentication credentials.
            </p>
          </div>
          {confirmDelete ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDeleteAccount()}
                disabled={deletingAccount}
                className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {deletingAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Permanently Delete</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="h-9 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="h-9 px-4 rounded-lg border border-red-300 dark:border-red-800 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Account</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
