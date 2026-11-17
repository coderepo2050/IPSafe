/**
 * Task-status rules for the runtime test — no React, so they can be unit-tested. Used by `hooks/useClassification.ts`.
 */

import type { ClassificationResult, ClassificationStatusResponse } from './types';

/**
 * CLF-78: poll every 1.5 s, give up after 40 polls (60 s). Since 2026-10-07 an
 * unknown task answers 404, so the timeout only covers a worker that never reports.
 */
export const POLL_INTERVAL_MS = 1500;
export const POLL_LIMIT = 40;

const PENDING = new Set(['pending', 'submitted', 'queued', 'running', 'started', 'retry', 'in_progress']);
// `error` is gone: since 2026-10-07 a status read that fails is an HTTP error (404 / 422 / 500).
const FAILED = new Set(['failed', 'failure']);

export const isTaskPending = (status: string | undefined) => PENDING.has(String(status ?? '').toLowerCase());
export const isTaskFailed = (status: string | undefined) => FAILED.has(String(status ?? '').toLowerCase());

/** The result wherever the worker put it: `result`, or the payload itself. */
export function extractClassificationResult(
  payload: ClassificationStatusResponse | undefined,
): ClassificationResult | undefined {
  if (!payload) return undefined;
  const candidates = [payload.result, payload as ClassificationResult];
  for (const c of candidates) {
    if (c && typeof c === 'object' && (c.dimensions || Array.isArray(c.folders) || c.primary_label !== undefined)) {
      return c;
    }
  }
  return undefined;
}

/** Worker-reported failure text (`error_message`; `message` kept as a fallback). */
export function failureText(payload: ClassificationStatusResponse | undefined): string {
  return payload?.error_message ?? payload?.message ?? 'Classification failed';
}

/** `inv_2291.pdf` → `pdf`; handles paths and names without an extension (CLF-74). */
export function extensionOf(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? '';
  return base.includes('.') ? (base.split('.').pop() ?? '') : '';
}

/** CLF-82: `quantity` is an object like `{input_tokens: 812, output_tokens: 4}`. */
export function formatQuantity(q: Record<string, number> | number | null | undefined): string {
  if (q == null) return '—';
  if (typeof q === 'number') return String(q);
  const parts = Object.entries(q).map(([k, v]) => `${v} ${k.replace(/_/g, ' ')}`);
  return parts.join(' · ') || '—';
}
