/**
 * @fileoverview Page 9 — Nexus AI Copilot.
 * Queries the server-side Gemini endpoint (/api/ai/copilot) with the live
 * authoritative ClusterState snapshot, falling back seamlessly to deterministic
 * distributed-systems diagnostics if Gemini API credentials are unavailable.
 */

import React, { useState } from 'react';
import { Bot, Send, User } from 'lucide-react';
import { useCluster } from '../context/ClusterContext';
import { queryAiCopilot } from '../services/clusterApi';

const SUGGESTED_QUESTIONS = [
  'Is the cluster healthy?',
  'Why was the current leader elected?',
  'Why did the latest configuration write fail?',
  'What happens if two additional nodes crash?',
  'Explain the latest network partition.',
  'Why is any follower behind in replication?',
  'How did the system prevent split-brain?',
  'What should be done to restore the cluster?',
  'How many nodes are required for quorum?',
  'Summarize the recent cluster incidents.',
];

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'gemini' | 'deterministic-fallback';
  model?: string;
  warnings?: string[];
  timestamp: string;
}

export function AiCopilotPage() {
  const { metrics, geminiConfigured } = useCluster();
  const [input, setInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask any question about current leadership, election terms, quorum safety, partition behavior, replication lag, or recovery steps. Every response is grounded strictly in live cluster telemetry.',
      timestamp: new Date().toISOString(),
    },
  ]);

  if (!metrics) return null;

  const submitQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || asking) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setAsking(true);

    try {
      const res = await queryAiCopilot(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          source: res.source,
          model: res.model,
          warnings: res.warnings,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Copilot request failed';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: `Unable to reach AI Copilot endpoint: ${msg}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQuestion(input);
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      {/* Main Chat Console */}
      <div className="flex h-[680px] flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 xl:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Nexus AI Copilot
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Grounded in live Raft state ·{' '}
              {geminiConfigured
                ? 'Server-side Gemini API connected'
                : 'Deterministic Diagnostics active (configure GEMINI_API_KEY for LLM mode)'}
            </p>
          </div>
          <div className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Leader: {metrics.currentLeader ?? 'None'} · Term {metrics.currentTerm} ·{' '}
            {metrics.healthyNodes}/5 Healthy
          </div>
        </div>

        {/* Message Stream */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex items-start gap-3 ${
                m.role === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              {m.role === 'assistant' && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600 dark:text-blue-400">
                  <Bot className="h-4 w-4" />
                </div>
              )}

              <div
                className={`max-w-[85%] rounded-xl border px-4 py-3 text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-200'
                }`}
              >
                <div className="whitespace-pre-wrap">{m.text}</div>
                {m.source && (
                  <div className="mt-2 border-t border-slate-200/70 pt-1.5 font-mono text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    Engine: {m.source === 'gemini' ? `Gemini (${m.model})` : 'Deterministic Diagnostics'}
                    {m.warnings && m.warnings.length > 0 ? ` · ${m.warnings[0]}` : ''}
                  </div>
                )}
              </div>

              {m.role === 'user' && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <User className="h-4 w-4" />
                </div>
              )}
            </div>
          ))}

          {asking && (
            <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600">
                <Bot className="h-4 w-4 animate-pulse" />
              </div>
              <span>Analyzing live cluster snapshot...</span>
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleFormSubmit}
          className="flex items-center gap-2 border-t border-slate-200 p-4 dark:border-slate-800"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about leader election, partition safety, write failures, or recovery..."
            aria-label="Ask Nexus AI Copilot"
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={asking || !input.trim()}
            aria-label="Send question"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Ask</span>
          </button>
        </form>
      </div>

      {/* Suggested Questions + Grounded Telemetry Context */}
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Suggested Diagnostic Prompts
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Click any prompt to query live cluster telemetry
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={asking}
                onClick={() => void submitQuestion(q)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-left text-xs text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Live Snapshot Grounding
          </h3>
          <dl className="mt-3 space-y-2">
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Quorum Status</dt>
              <dd className="font-mono font-semibold">{metrics.quorumStatusLabel}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Active Leader</dt>
              <dd className="font-mono font-semibold">{metrics.currentLeader ?? 'None'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Current Term</dt>
              <dd className="font-mono font-semibold tabular-nums">{metrics.currentTerm}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Commit Index</dt>
              <dd className="font-mono font-semibold tabular-nums">#{metrics.committedLogIndex}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Replication Health</dt>
              <dd className="font-mono font-semibold tabular-nums">
                {metrics.replicationHealthPercent}%
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
