import React, { useMemo } from 'react';
import { ArrowRight, Clock, FileDown, FilePenLine, ImageDown, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute, ToolId } from '../types';
import { formatBytes, formatDateTime } from '../utils/format';

const TOOL_LABELS: Record<ToolId, string> = {
  'photo-compressor': 'Photo Compressor',
  'photo-editor': 'Photo Editor',
  'pdf-compressor': 'PDF Compressor',
  'pdf-editor': 'PDF Editor',
};

export function DashboardPage({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { user, profile, history, loadingHistory } = useAuth();

  const stats = useMemo(() => {
    const totalJobs = history.length;
    const totalFiles = history.reduce((acc, r) => acc + (r.fileCount || 1), 0);
    const totalOrig = history.reduce((acc, r) => acc + (r.originalBytes || 0), 0);
    const totalSaved = history.reduce((acc, r) => acc + (r.savedBytes || 0), 0);
    const avgPct = totalOrig > 0 ? ((totalSaved / totalOrig) * 100).toFixed(1) : '0.0';
    return { totalJobs, totalFiles, totalOrig, totalSaved, avgPct };
  }, [history]);

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-5">
        <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-50">
          Dashboard requires an account
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          You are currently in Guest Mode. Sign in with Google to view your saved totals and recent processing activity.
        </p>
        <div className="flex flex-col sm:flex-row justify-center gap-3">
          <button
            type="button"
            onClick={() => navigate('login')}
            className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
          >
            Sign In with Google
          </button>
          <button
            type="button"
            onClick={() => navigate('photo-compressor')}
            className="h-10 px-5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-sm font-medium"
          >
            Continue as Guest
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Welcome back, {profile?.displayName || user.displayName || 'Creator'}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Account overview · Retention policy:{' '}
            {profile?.retentionDays === 0 ? 'Keep forever' : `${profile?.retentionDays ?? 30} days`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('history')}
          className="h-10 px-4 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Clock className="w-4 h-4" />
          <span>Full Processing History</span>
        </button>
      </div>

      {/* KPI Totals Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 min-w-0">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Processing Jobs</p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-50 mt-1">
            {stats.totalJobs}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 min-w-0">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Total Files Processed</p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-50 mt-1">
            {stats.totalFiles}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 min-w-0">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Total Storage Saved</p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {formatBytes(stats.totalSaved).best}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 min-w-0">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Average Size Reduction</p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-50 mt-1">
            {stats.avgPct}%
          </p>
        </div>
      </div>

      {/* Quick Launch Tools */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { route: 'photo-compressor' as AppRoute, title: 'Photo Compressor', icon: ImageDown },
          { route: 'photo-editor' as AppRoute, title: 'Photo Editor', icon: SlidersHorizontal },
          { route: 'pdf-compressor' as AppRoute, title: 'PDF Compressor', icon: FileDown },
          { route: 'pdf-editor' as AppRoute, title: 'PDF Editor', icon: FilePenLine },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => navigate(item.route)}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 text-left hover:border-blue-500 dark:hover:border-blue-500 transition-colors flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <Icon className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {item.title}
                </span>
              </div>
              <ArrowRight className="w-4 h-4 text-zinc-400" />
            </button>
          );
        })}
      </div>

      {/* Recent Activity */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Recent Activity
          </h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => navigate('history')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              View all
            </button>
          )}
        </div>

        {loadingHistory ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-10 rounded-lg bg-zinc-100 dark:bg-zinc-800 animate-pulse" />
            ))}
          </div>
        ) : history.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              No processing activity recorded yet. Compress or edit a file to see your savings here.
            </p>
            <button
              type="button"
              onClick={() => navigate('photo-compressor')}
              className="h-9 px-4 rounded-lg bg-blue-600 text-white text-xs font-semibold"
            >
              Try Photo Compressor
            </button>
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {history.slice(0, 8).map((rec) => (
              <div
                key={rec.id}
                className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    {rec.fileName}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 break-words">
                    {TOOL_LABELS[rec.tool]} · {rec.actionSummary} · {formatDateTime(rec.createdAt)}
                  </p>
                </div>
                <div className="text-xs font-mono tabular-nums text-left sm:text-right shrink-0">
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {formatBytes(rec.originalBytes).best} → {formatBytes(rec.outputBytes).best}
                  </span>
                  <span className="ml-2 font-semibold text-emerald-600 dark:text-emerald-400">
                    {rec.savedPercent >= 0 ? `${rec.savedPercent}% saved` : `+${Math.abs(rec.savedPercent)}%`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
