/**
 * @fileoverview Page 10 (Nav item 9) — Cluster Settings & Persistence Architecture.
 */

import { useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useCluster } from '../context/ClusterContext';

export function SettingsPage() {
  const {
    clusterState,
    persistenceMode,
    supabaseConfigured,
    geminiConfigured,
    theme,
    toggleTheme,
    pollingMs,
    setPollingMs,
    resetCluster,
    mutating,
  } = useCluster();

  const [confirmReset, setConfirmReset] = useState(false);

  if (!clusterState) return null;

  const handleDownloadSnapshot = () => {
    const blob = new Blob([JSON.stringify(clusterState, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nexus-registry-snapshot-term-${clusterState.currentTerm}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Appearance & Polling */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Console Preferences
        </h2>
        <div className="mt-4 space-y-4 text-xs">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">Interface Theme</div>
              <div className="text-slate-500 dark:text-slate-400">
                Currently using {theme === 'dark' ? 'Dark Charcoal' : 'Light Slate'} mode
              </div>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-slate-200 px-3.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Switch to {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                HTTP Heartbeat Polling Interval
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                Serverless-compatible polling frequency (no persistent WebSockets)
              </div>
            </div>
            <select
              value={pollingMs}
              onChange={(e) => setPollingMs(Number(e.target.value))}
              aria-label="Polling interval"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value={2000}>2 seconds</option>
              <option value={4000}>4 seconds</option>
              <option value={8000}>8 seconds</option>
              <option value={0}>Paused</option>
            </select>
          </div>
        </div>
      </section>

      {/* Persistence & Environment Status */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Architecture & Persistence Status
        </h2>
        <div className="mt-4 space-y-3 text-xs">
          <div className="rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Persistence Backend</span>
              <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                {persistenceMode === 'supabase'
                  ? 'Supabase PostgreSQL (Shared)'
                  : 'Local Demo Mode (Browser localStorage)'}
              </span>
            </div>
            <p className="mt-1.5 text-slate-600 dark:text-slate-300">
              {supabaseConfigured
                ? 'Cluster state commits atomically in PostgreSQL using optimistic concurrency locking.'
                : 'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set. Running in deterministic Local Demo Mode with browser storage persistence.'}
            </p>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">Server-Side Gemini AI</span>
            <span className="font-mono font-semibold">
              {geminiConfigured ? 'Configured (gemini-4-hydrogen)' : 'Deterministic Fallback'}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">State Version (CAS)</span>
            <span className="font-mono font-semibold tabular-nums">
              v{clusterState.stateVersion} · Term {clusterState.currentTerm}
            </span>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleDownloadSnapshot}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4" />
            <span>Export Cluster Snapshot</span>
          </button>

          <button
            type="button"
            disabled={mutating}
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Reset Demo Cluster</span>
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmReset}
        title="Reset NEXUS REGISTRY Cluster?"
        description="Restores all 5 logical nodes to healthy status, elects NODE-01 in Term 1, removes active network partitions, and resets configurations to the 8 seeded defaults."
        confirmLabel="Reset Cluster"
        variant="warning"
        onConfirm={() => {
          setConfirmReset(false);
          void resetCluster();
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}
