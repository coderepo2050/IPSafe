/**
 * Shared reading of the retrieval-evaluation contract (backend
 * `specs/retrieval-evaluation`). Evaluation measures RETRIEVAL only — which
 * chunks an API returns for a question, and in what order. Nothing generates
 * or grades an answer, so no label here may say "answer accuracy".
 *
 * Where each figure lives:
 *  - run view `GET .../run/{id}` and the runs list → `aggregated_metrics_json`,
 *    the full aggregate (`final_avg_*`, `final_completed_avg_*`, counts, ranking,
 *    no-answer, judge calls).
 *  - summary `GET .../run/{id}/summary` → `metrics.aggregated` carries only the
 *    four headline averages, plus run info, configuration and timeline.
 *  - queries `GET .../run/{id}/queries` → per question `query_metrics`,
 *    `retrieved_results`, `expected_passages`.
 */

/** Headline metrics, averaged as `final_avg_<key>` / `final_completed_avg_<key>`. */
export const HEADLINE_METRICS = [
  { key: 'precision', label: 'Precision' },
  { key: 'recall', label: 'Recall' },
  { key: 'mrr', label: 'MRR' },
  { key: 'coverage', label: 'Coverage' },
] as const;

/** Ranking metrics. A cut-off above the API's `top_k` is simply absent. */
export const RANKING_METRICS = [
  { key: 'hit_at_1', label: 'Hit@1' },
  { key: 'hit_at_3', label: 'Hit@3' },
  { key: 'hit_at_5', label: 'Hit@5' },
  { key: 'hit_at_10', label: 'Hit@10' },
  { key: 'recall_at_1', label: 'Recall@1' },
  { key: 'recall_at_3', label: 'Recall@3' },
  { key: 'recall_at_5', label: 'Recall@5' },
  { key: 'recall_at_10', label: 'Recall@10' },
  { key: 'ndcg', label: 'nDCG' },
  { key: 'r_precision', label: 'R-precision' },
] as const;

const ALL_METRIC_LABELS: Record<string, string> = Object.fromEntries(
  [...HEADLINE_METRICS, ...RANKING_METRICS].map((m) => [m.key, m.label]),
);

/** Label for an aggregate key such as `final_completed_avg_hit_at_3`. */
export function aggregateKeyLabel(key: string): string {
  if (key === 'final_no_answer_pass_rate') return 'Unanswerable pass rate';
  const completed = key.startsWith('final_completed_avg_');
  const base = key.replace(/^final_completed_avg_|^final_avg_/, '');
  const label = ALL_METRIC_LABELS[base] ?? base.replace(/_/g, ' ');
  return completed ? `${label} (completed only)` : label;
}

/** JSON columns may arrive as objects or as JSON strings, depending on the column type. */
export function parseMaybeJson<T = any>(value: unknown): T | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }
  return value as T;
}

export function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * A 0–1 metric as a percentage. `null` / missing means "not applicable" (for
 * example recall without an answer key) — shown as "n/a", never as 0%.
 */
export function formatMetric(value: unknown): string {
  if (!isNumber(value)) return 'n/a';
  return `${Math.round(value * 1000) / 10}%`;
}

export function formatSeconds(value: unknown): string {
  if (!isNumber(value)) return '—';
  return `${Math.round(value * 100) / 100}s`;
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** The backend's own rule: any type naming a judge or an LLM is a judge run. */
export function isJudgeRun(type: unknown): boolean {
  const value = String(type ?? '').toLowerCase();
  return value.includes('judge') || value.includes('llm');
}

export function evaluationTypeLabel(type: unknown): string {
  return isJudgeRun(type) ? 'LLM as Judge' : 'Vector similarity';
}

/** The full run aggregate from a run view / runs-list row. Empty until the run is finalized. */
export function runAggregate(run: any): Record<string, any> {
  return parseMaybeJson<Record<string, any>>(run?.aggregated_metrics_json ?? run?.aggregated_metrics) ?? {};
}

/** The judge a run graded with (`judge` on the run view); null for a vector-similarity run. */
export interface RunJudge {
  connection_profile?: string;
  model?: string;
  guardrail_profile?: string;
}

export function runJudge(run: any): RunJudge | null {
  const judge = run?.judge;
  return judge && typeof judge === 'object' ? (judge as RunJudge) : null;
}

/** "Bedrock · nova-pro · pii-mask" — the judge settings in one line. */
export function judgeSummary(judge: RunJudge | null): string {
  if (!judge) return '—';
  return [judge.connection_profile, judge.model, judge.guardrail_profile].filter(Boolean).join(' · ') || '—';
}

/** Run status → badge classes. Statuses are upper-case: PENDING, RUNNING, COMPLETED, FAILED. */
export function runStatusClass(status: unknown): string {
  switch (String(status ?? '').toUpperCase()) {
    case 'COMPLETED':
      return 'bg-green-100 text-green-800 border-green-200';
    case 'FAILED':
      return 'bg-red-100 text-red-800 border-red-200';
    default:
      return 'bg-yellow-100 text-yellow-800 border-yellow-200';
  }
}

export function isRunFinished(status: unknown): boolean {
  const s = String(status ?? '').toUpperCase();
  return s === 'COMPLETED' || s === 'FAILED';
}

/** `ndcg_basis` decides what an nDCG figure means. */
export function ndcgBasisNote(basis: unknown): string | null {
  if (basis === 'answer_key') return 'Ranking score against the answer key.';
  if (basis === 'ordering_only') {
    return 'Ordering only: says whether chunks came back in judge-grade order. 1.0 does not mean "perfect".';
  }
  return null;
}

/** Read the backend error body: `detail` (string or validation list) or `message`. */
export async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json();
    const detail = body?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) {
      const msgs = detail.map((d: any) => d?.msg).filter((m: unknown) => typeof m === 'string');
      if (msgs.length) return msgs.join('. ');
    }
    if (detail && typeof detail.message === 'string') return detail.message;
    if (typeof body?.message === 'string') return body.message;
  } catch {
    /* non-JSON body */
  }
  return fallback;
}

/** One retrieved chunk, whichever of the search API's field names it carries. */
export function describeRetrievedResult(result: any) {
  const meta = result?.document_metadata || {};
  return {
    documentName: result?.document_name || meta.document_name || '—',
    text: result?.chunk_text || result?.text_preview || result?.text || result?.content || meta.chunk_text || '',
    score: isNumber(result?.score) ? result.score : null,
    chunkId: result?.chunk_id || result?.id || null,
  };
}
