// src/lib/cost.ts

import { appendJsonl, PATHS } from "./files.js";

export interface CostEntry {
  ts: string;
  scope: string;            // e.g. "phase1", "phase2", "interview:<session-id>"
  label: string;            // e.g. "extract:acme.pdf"
  model: string;
  promptTokens: number;
  completionTokens: number;
  costUsd: number | null;   // null if OpenRouter didn't report a cost
  estimated: boolean;       // true when cost was unavailable
}

const entries: CostEntry[] = [];

/** Record an LLM call in memory and append it to data/costs.jsonl (survives crashes,
 *  and lets you add up total spend for the reflection). */
export async function recordCost(e: Omit<CostEntry, "ts">): Promise<void> {
  const entry: CostEntry = { ts: new Date().toISOString(), ...e };
  entries.push(entry);
  await appendJsonl(PATHS.costLog, entry);
}

export function summarize(scopePrefix?: string) {
  const subset = entries.filter((e) => !scopePrefix || e.scope.startsWith(scopePrefix));
  return {
    calls: subset.length,
    promptTokens: subset.reduce((n, e) => n + e.promptTokens, 0),
    completionTokens: subset.reduce((n, e) => n + e.completionTokens, 0),
    costUsd: subset.reduce((n, e) => n + (e.costUsd ?? 0), 0),
    anyEstimated: subset.some((e) => e.estimated),
  };
}

export function formatSummary(scopePrefix?: string): string {
  const s = summarize(scopePrefix);
  const flag = s.anyEstimated ? " (some costs unavailable, so this is an underestimate)" : "";
  return `${s.calls} LLM calls, ${s.promptTokens} prompt + ${s.completionTokens} completion tokens, $${s.costUsd.toFixed(4)}${flag}`;
}