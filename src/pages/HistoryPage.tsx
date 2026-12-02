import React, { useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { AppRoute, ToolId } from '../types';
import { formatBytes, formatDateTime } from '../utils/format';

const TOOL_OPTIONS: Array<{ id: 'all' | ToolId; label: string }> = [
  { id: 'all', label: 'All Tools' },
  { id: 'photo-compressor', label: 'Photo Compressor' },
  { id: 'photo-editor', label: 'Photo Editor' },
  { id: 'pdf-compressor', label: 'PDF Compressor' },
  { id: 'pdf-editor', label: 'PDF Editor' },
];

export function HistoryPage({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { user, history, loadingHistory, removeHistoryItem, clearHistory } = useAuth();
  const [toolFilter, setToolFilter] = useState<'all' | ToolId>('all');
  const [search, setSearch] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((rec) => {
      if (toolFilter !== 'all' && rec.tool !== toolFilter) return false;
      if (!q) return true;
      return (
        rec.fileName.toLowerCase().includes(q) ||
        rec.actionSummary.toLowerCase().includes(q) ||
        rec.outputFormat.toLowerCase().includes(q)
      );
    });
  }, [history, toolFilter, search]);

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-5">
        <h1 className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-50">
          Processing History
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Sign in with Google to track and filter your photo and PDF processing history privately.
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

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Processing History
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Private log of your local photo and PDF exports isolated to your account.
          </p>
        </div>

        {history.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    await clearHistory();
                    setConfirmClear(false);
                  }}
                  className="h-9 px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                >
                  Confirm Clear All
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="h-9 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="h-9 px-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                Clear History
              </button>
            )}
          </div>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 w-full lg:w-auto">
          {TOOL_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setToolFilter(opt.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                toolFilter === opt.id
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72 min-w-0">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search filename, action, format..."
            className="w-full min-w-0 h-10 pl-9 pr-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100"
          />
        </div>
      </div>

      {/* History List / Table */}
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
        {loadingHistory ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((k) => (
              <div key={k} className="h-10 rounded bg-zinc-100 dark:bg-zinc-800 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              {history.length === 0 ? 'No history entries yet' : 'No matching records found'}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {history.length === 0
                ? 'Processed files from any FolioPress tool will appear here automatically.'
                : 'Try adjusting your search query or selected tool filter.'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Single-Column Stacked Cards */}
            <div className="md:hidden divide-y divide-zinc-200 dark:divide-zinc-800">
              {filtered.map((rec) => (
                <div key={rec.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 break-words">
                        {rec.fileName}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 break-words">
                        {rec.actionSummary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeHistoryItem(rec.id)}
                      aria-label={`Delete history record for ${rec.fileName}`}
                      className="p-2 -mr-1 rounded-lg text-zinc-400 hover:text-red-600 dark:hover:text-red-400 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-zinc-600 dark:text-zinc-300 font-medium">
                      {TOOL_OPTIONS.find((t) => t.id === rec.tool)?.label} · {rec.outputFormat}
                    </span>
                    <span className="font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                      {formatBytes(rec.originalBytes).best} → {formatBytes(rec.outputBytes).best}{' '}
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        ({rec.savedPercent >= 0 ? `${rec.savedPercent}%` : `+${Math.abs(rec.savedPercent)}%`})
                      </span>
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {formatDateTime(rec.createdAt)}
                  </p>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/50 text-xs text-zinc-500 dark:text-zinc-400">
                    <th className="py-3 px-4 font-medium">File & Summary</th>
                    <th className="py-3 px-4 font-medium">Tool</th>
                    <th className="py-3 px-4 font-medium text-right">Original</th>
                    <th className="py-3 px-4 font-medium text-right">Output</th>
                    <th className="py-3 px-4 font-medium text-right">Savings</th>
                    <th className="py-3 px-4 font-medium">Date</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {filtered.map((rec) => (
                    <tr key={rec.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="py-3 px-4 max-w-xs">
                        <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {rec.fileName}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          {rec.actionSummary}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                        {TOOL_OPTIONS.find((t) => t.id === rec.tool)?.label} · {rec.outputFormat}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                        {formatBytes(rec.originalBytes).best}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                        {formatBytes(rec.outputBytes).best}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {rec.savedPercent >= 0 ? `${rec.savedPercent}%` : `+${Math.abs(rec.savedPercent)}%`}
                      </td>
                      <td className="py-3 px-4 text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                        {formatDateTime(rec.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void removeHistoryItem(rec.id)}
                          aria-label={`Delete history record for ${rec.fileName}`}
                          className="p-1.5 rounded text-zinc-400 hover:text-red-600 dark:hover:text-red-400"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
