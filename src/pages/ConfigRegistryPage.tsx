/**
 * @fileoverview Page 3 — Configuration Registry.
 * Full CRUD key-value configuration management routed through the Raft consensus engine,
 * featuring search, category filtering, 7-step write lifecycle visualization, quorum
 * protection alerts, and immutable version history inspection.
 */

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  History,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useCluster } from '../context/ClusterContext';
import { ConfigEntry, ConfigValueType, WriteLifecycleStep } from '../core/types';

export function ConfigRegistryPage() {
  const { clusterState, metrics, saveConfig, removeConfig, mutating } = useCluster();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Create / Edit Form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState('');
  const [valueInput, setValueInput] = useState('');
  const [typeInput, setTypeInput] = useState<ConfigValueType>('string');
  const [categoryInput, setCategoryInput] = useState('core');
  const [descInput, setDescInput] = useState('');

  // Feedback & Lifecycle state
  const [lastLifecycle, setLastLifecycle] = useState<WriteLifecycleStep[] | null>(null);
  const [mutationBanner, setMutationBanner] = useState<{
    accepted: boolean;
    message: string;
  } | null>(null);

  // Version History inspection modal
  const [historyKey, setHistoryKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const configs = useMemo(() => {
    if (!clusterState) return [];
    return Object.values(clusterState.configurations).sort((a, b) =>
      a.key.localeCompare(b.key)
    );
  }, [clusterState]);

  const categories = useMemo(() => {
    const set = new Set(configs.map((c) => c.category));
    return ['all', ...Array.from(set).sort()];
  }, [configs]);

  const filteredConfigs = useMemo(() => {
    return configs.filter((c) => {
      const matchesCat = categoryFilter === 'all' || c.category === categoryFilter;
      const matchesSearch =
        !search.trim() ||
        c.key.toLowerCase().includes(search.toLowerCase()) ||
        c.value.toLowerCase().includes(search.toLowerCase());
      return matchesCat && matchesSearch;
    });
  }, [configs, categoryFilter, search]);

  if (!clusterState || !metrics) return null;

  const displayedLifecycle = lastLifecycle ?? clusterState.lastWriteLifecycle;

  const openCreateModal = () => {
    setEditingKey(null);
    setKeyInput('');
    setValueInput('');
    setTypeInput('string');
    setCategoryInput('core');
    setDescInput('');
    setFormOpen(true);
  };

  const openEditModal = (cfg: ConfigEntry) => {
    setEditingKey(cfg.key);
    setKeyInput(cfg.key);
    setValueInput(cfg.value);
    setTypeInput(cfg.valueType);
    setCategoryInput(cfg.category);
    setDescInput(cfg.description);
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await saveConfig({
      key: keyInput,
      value: valueInput,
      valueType: typeInput,
      category: categoryInput,
      description: descInput,
    });
    if (res) {
      setLastLifecycle(res.lifecycle);
      setMutationBanner({
        accepted: res.accepted,
        message: res.bannerMessage ? `${res.bannerMessage}: ${res.message}` : res.message,
      });
      if (res.accepted) {
        setFormOpen(false);
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const res = await removeConfig(deleteTarget);
    setDeleteTarget(null);
    if (res) {
      setLastLifecycle(res.lifecycle);
      setMutationBanner({
        accepted: res.accepted,
        message: res.bannerMessage ? `${res.bannerMessage}: ${res.message}` : res.message,
      });
    }
  };

  const keyHistory = historyKey
    ? clusterState.configurationHistory.filter((h) => h.key === historyKey)
    : [];

  return (
    <div className="space-y-6">
      {/* Quorum Status Warning Banner */}
      {!metrics.quorumAvailable && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
          <div>
            <div className="font-semibold">QUORUM LOST — WRITE OPERATIONS BLOCKED</div>
            <p className="mt-1 text-xs">
              Only {metrics.reachableFromLeader} of {metrics.totalNodes} nodes are reachable by an
              active leader. Any configuration create, update, or delete proposal will be rejected by
              the Raft engine to preserve linearizability.
            </p>
          </div>
        </div>
      )}

      {/* Result Banner from Latest Write */}
      {mutationBanner && (
        <div
          role="status"
          className={`flex items-center justify-between rounded-xl border p-4 text-xs font-medium ${
            mutationBanner.accepted
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-red-300 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200'
          }`}
        >
          <span>{mutationBanner.message}</span>
          <button
            type="button"
            onClick={() => setMutationBanner(null)}
            aria-label="Dismiss write result banner"
            className="p-1 hover:opacity-75"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Main Key-Value Registry Table */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Committed Configuration Store
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {configs.length} active keys · Latest Committed Index:{' '}
                <span className="font-mono font-semibold tabular-nums">
                  #{metrics.committedLogIndex}
                </span>
              </p>
            </div>

            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>New Configuration</span>
            </button>
          </div>

          {/* Search & Category Filters */}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by key or value..."
                aria-label="Search configuration keys"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Table */}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Key</th>
                  <th className="py-2.5 pr-3 font-medium">Value</th>
                  <th className="py-2.5 pr-3 font-medium">Type / Category</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Ver / Index</th>
                  <th className="py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filteredConfigs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                    >
                      No configuration entries match your current filter.
                    </td>
                  </tr>
                ) : (
                  filteredConfigs.map((cfg) => (
                    <tr
                      key={cfg.key}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-3 pr-3 align-top">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {cfg.key}
                        </div>
                        {cfg.description && (
                          <div className="mt-0.5 max-w-xs truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {cfg.description}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3 align-top font-mono text-slate-700 dark:text-slate-200">
                        <span className="inline-block max-w-[180px] truncate align-bottom">
                          {cfg.value}
                        </span>
                      </td>
                      <td className="py-3 pr-3 align-top text-slate-600 dark:text-slate-300">
                        {cfg.valueType} · {cfg.category}
                      </td>
                      <td className="py-3 pr-3 text-right align-top font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        v{cfg.version} / #{cfg.committedIndex}
                      </td>
                      <td className="py-3 text-right align-top">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setHistoryKey(cfg.key)}
                            aria-label={`View version history for ${cfg.key}`}
                            title="Version History"
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                          >
                            <History className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(cfg)}
                            aria-label={`Edit ${cfg.key}`}
                            title="Edit Configuration"
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(cfg.key)}
                            aria-label={`Delete ${cfg.key}`}
                            title="Delete Configuration"
                            className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 7-Step Raft Write Lifecycle Inspector */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Raft Write Lifecycle
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Every mutation passes through leader validation, WAL append, majority replication, and
            state machine commit.
          </p>

          <div className="mt-4 space-y-3">
            {displayedLifecycle && displayedLifecycle.length > 0 ? (
              displayedLifecycle.map((step) => (
                <div
                  key={step.step}
                  className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                >
                  {step.status === 'completed' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {step.step}. {step.name}
                    </div>
                    <p className="mt-0.5 text-slate-600 dark:text-slate-300">{step.detail}</p>
                  </div>
                </div>
              ))
            ) : (
              <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Create, update, or delete any configuration key to inspect the live 7-step Raft
                consensus pipeline.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Create / Edit Configuration Modal */}
      {formOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="config-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <h3
                id="config-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {editingKey ? `Update "${editingKey}"` : 'Propose New Configuration'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close configuration form"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div>
                <label
                  htmlFor="cfg-key"
                  className="block font-medium text-slate-700 dark:text-slate-300"
                >
                  Configuration Key
                </label>
                <input
                  id="cfg-key"
                  type="text"
                  required
                  disabled={Boolean(editingKey)}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="e.g. cache.ttl"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="cfg-type"
                    className="block font-medium text-slate-700 dark:text-slate-300"
                  >
                    Value Type
                  </label>
                  <select
                    id="cfg-type"
                    value={typeInput}
                    onChange={(e) => setTypeInput(e.target.value as ConfigValueType)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value="string">String</option>
                    <option value="number">Number</option>
                    <option value="boolean">Boolean</option>
                    <option value="json">JSON</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="cfg-category"
                    className="block font-medium text-slate-700 dark:text-slate-300"
                  >
                    Category
                  </label>
                  <input
                    id="cfg-category"
                    type="text"
                    required
                    value={categoryInput}
                    onChange={(e) => setCategoryInput(e.target.value)}
                    placeholder="core, network, features..."
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="cfg-value"
                  className="block font-medium text-slate-700 dark:text-slate-300"
                >
                  Value
                </label>
                <textarea
                  id="cfg-value"
                  required
                  rows={3}
                  value={valueInput}
                  onChange={(e) => setValueInput(e.target.value)}
                  placeholder={
                    typeInput === 'json'
                      ? '{"enabled": true, "retries": 3}'
                      : typeInput === 'boolean'
                        ? 'true or false'
                        : 'Enter configuration value'
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="cfg-desc"
                  className="block font-medium text-slate-700 dark:text-slate-300"
                >
                  Description
                </label>
                <input
                  id="cfg-desc"
                  type="text"
                  value={descInput}
                  onChange={(e) => setDescInput(e.target.value)}
                  placeholder="Optional operational description"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={mutating}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {mutating ? 'Replicating...' : 'Propose via Leader'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Version History & Diff Modal */}
      {historyKey && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h3
                  id="history-modal-title"
                  className="font-mono text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Version History: {historyKey}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Immutable Raft log commit history across terms
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryKey(null)}
                aria-label="Close history modal"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 max-h-80 space-y-2.5 overflow-y-auto">
              {keyHistory.map((item, idx) => {
                const prevItem = keyHistory[idx + 1];
                return (
                  <div
                    key={item.id}
                    className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        v{item.version} · {item.operation} · Index #{item.logIndex} (Term{' '}
                        {item.term})
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {item.committedAt.slice(11, 19)}
                      </span>
                    </div>
                    <div className="mt-1.5 font-mono text-slate-700 dark:text-slate-200">
                      Value: {item.value ?? '(deleted)'}
                    </div>
                    {prevItem && (
                      <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        Previous (v{prevItem.version}): {prevItem.value ?? '(deleted)'}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete Configuration "${deleteTarget}"?`}
        description="This submits a DELETE entry through the Raft leader. Once committed by majority quorum, the key will be removed from active configuration state while preserving audit history."
        confirmLabel="Propose Delete"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
