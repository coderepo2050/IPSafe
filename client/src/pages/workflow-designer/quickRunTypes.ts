// ============================================================================
// quickRunTypes.ts — Shared Quick Run types
// Extracted so the QuickRunConsole, the per-node Run tab (ConfigPanel) and the
// store can all reference the same run/step shapes without circular imports.
// ============================================================================

export interface QuickRunStepTrace {
  node_id: string;
  step_name: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped' | 'awaiting_approval' | string;
  task_id?: string;
  /** Backend may send either `type_key` or `step_type` for the node semantic. */
  type_key?: string;
  step_type?: string;
  /** Backend uses `attempt` (singular); some payloads send `attempts`. */
  attempt?: number;
  attempts?: number;
  started_at?: string;
  finished_at?: string;
  completed_at?: string;
  error?: string;
  error_msg?: string;
  duration_ms?: number;
  /** Raw detail dict from backend — worker_response / response may be nested here */
  detail?: Record<string, unknown>;
  details?: Record<string, unknown>;
  /** What was dispatched to the worker (dag_id, run_id, step_name, step_config). */
  input_snapshot?: unknown;
  /** Raw worker callback payload (job_id, status, file_count, folder_statuses…). */
  output_snapshot?: unknown;
  /** Entity-scoped variable writes for this step: entity_key → { var: value }. */
  entity_variables?: Record<string, Record<string, unknown>>;
  /** Routing / merge / split detail carried by control nodes. */
  selected_branch?: unknown;
  routing_decisions?: unknown;
  merge_strategy?: unknown;
  split_outgoing_branches?: unknown;
}

/** One resolved pipeline-variable write (name → value, with originating step). */
export interface QuickRunVariableDetail {
  name: string;
  value?: unknown;
  type?: string;
  scope?: string;
  source_step?: string;
  entity_values?: Record<string, unknown>;
}

export interface QuickRunStatusResponse {
  quick_run_id: string;
  id?: string;
  /** template name shown in list rows */
  template_name?: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'validation_failed' | 'awaiting_approval' | string;
  message?: string;
  run_id?: string;
  pipeline_name?: string;
  /** Owner (session user) the run is scoped to — from durable history. */
  created_by?: string;
  /** Stable user ID for the owner; `created_by` remains the display name. */
  created_by_user_id?: string | number | null;
  /** FIFO-retention pin flag. Pinned runs are protected from the unpinned cap. */
  pinned?: boolean;
  quickrun_folder?: string;
  current_node_id?: string;
  current_step_name?: string;
  started_at?: string;
  finished_at?: string;
  updated_at?: string;
  elapsed_ms?: number;
  error?: string;
  nodes: QuickRunStepTrace[];
  steps?: QuickRunStepTrace[];
  /** Rich per-step execution detail (task_id, duration, timestamps, worker io). */
  trace?: QuickRunStepTrace[];
  node_count?: number;
  completed_count?: number;
  failed_count?: number;
  skipped_count?: number;
  running_count?: number;
  /** Pipeline variables snapshot */
  variables?: Record<string, { type?: string; value?: unknown; source_step?: string; entity_values?: Record<string, unknown> }>;
  /** Resolved per-variable detail rows (name → value/source_step) for run-scoped writes. */
  variable_details?: QuickRunVariableDetail[];
}

/** Per-node config tab id — `run` is the live execution tab. */
export type ConfigTabId = 'general' | 'config' | 'input' | 'output' | 'run';

/** Apply every defined (non-null) field of `extra` over `base`. */
function mergeDefined(base: QuickRunStepTrace, extra: QuickRunStepTrace): QuickRunStepTrace {
  const out = { ...base } as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(extra)) {
    if (v !== undefined && v !== null) out[k] = v;
  }
  return out as unknown as QuickRunStepTrace;
}

/**
 * Canonical per-step list for a run. The backend returns a lightweight
 * `nodes[]` (node_id, step_name, status, type) plus a rich `trace[]`
 * (task_id, duration_ms, timestamps, worker io). We merge them by node_id so
 * every consumer sees the full detail regardless of which array carried it.
 */
export function getRunSteps(run: QuickRunStatusResponse | null): QuickRunStepTrace[] {
  if (!run) return [];
  const base = run.nodes?.length ? run.nodes : (run.steps ?? []);
  const trace = run.trace ?? [];
  if (trace.length === 0) return base;
  if (base.length === 0) return trace;

  const traceByNode = new Map<string, QuickRunStepTrace>();
  for (const t of trace) if (t.node_id) traceByNode.set(t.node_id, t);

  const merged = base.map((n) => {
    const t = n.node_id ? traceByNode.get(n.node_id) : undefined;
    return t ? mergeDefined(n, t) : n;
  });

  // Surface trace-only entries (e.g. control nodes) not present in `base`.
  const baseIds = new Set(base.map((n) => n.node_id));
  for (const t of trace) if (t.node_id && !baseIds.has(t.node_id)) merged.push(t);
  return merged;
}

/** Resolve the merged step detail for a given canvas node id from a run status. */
export function findStepTrace(run: QuickRunStatusResponse | null, nodeId: string | null): QuickRunStepTrace | null {
  if (!run || !nodeId) return null;
  return getRunSteps(run).find((s) => s.node_id === nodeId) ?? null;
}

/** Read a field from the step, falling back to its nested detail/details dict. */
function field<T = unknown>(s: QuickRunStepTrace | null | undefined, ...keys: string[]): T | undefined {
  if (!s) return undefined;
  const detail = (s.detail ?? s.details ?? {}) as Record<string, unknown>;
  const self = s as unknown as Record<string, unknown>;
  for (const k of keys) {
    const top = self[k];
    if (top !== undefined && top !== null) return top as T;
    const nested = detail[k];
    if (nested !== undefined && nested !== null) return nested as T;
  }
  return undefined;
}

/** Normalised accessor helpers (backend field aliases, detail-aware) */
export const stepType = (s?: QuickRunStepTrace | null): string | undefined => field<string>(s, 'type_key', 'step_type');
export const stepAttempts = (s?: QuickRunStepTrace | null): number | undefined => field<number>(s, 'attempt', 'attempts', 'try_number');
export const stepError = (s?: QuickRunStepTrace | null): string | undefined => field<string>(s, 'error', 'error_msg', 'message');
export const stepTaskId = (s?: QuickRunStepTrace | null): string | undefined => field<string>(s, 'task_id', 'task_instance_id', 'celery_task_id');
export const stepStarted = (s?: QuickRunStepTrace | null): string | undefined => field<string>(s, 'started_at', 'start_date', 'start_time');
export const stepFinished = (s?: QuickRunStepTrace | null): string | undefined => field<string>(s, 'finished_at', 'completed_at', 'end_date', 'end_time');

/** The dispatch payload sent to the worker (dag_id, run_id, step_name, step_config). */
export const stepWorkerDispatch = (s?: QuickRunStepTrace | null): unknown => {
  if (!s) return undefined;
  if (s.input_snapshot != null) return s.input_snapshot;
  return field<unknown>(s, 'input_snapshot', 'worker_dispatch', 'dispatch', 'dispatched',
    'request', 'input_payload', 'input', 'inputs', 'payload', 'args', 'task_args', 'task_kwargs');
};

/** The raw worker callback payload (output_snapshot — the worker's full response). */
export const stepWorkerCallback = (s?: QuickRunStepTrace | null): unknown => {
  if (!s) return undefined;
  if (s.output_snapshot != null) return s.output_snapshot;
  return field<unknown>(s, 'output_snapshot', 'worker_response', 'response', 'callback',
    'callback_payload', 'result', 'results');
};

/** The output values / result snapshot produced by the step. */
export const stepOutput = (s?: QuickRunStepTrace | null): unknown => {
  if (!s) return undefined;
  if (s.output_snapshot != null) return s.output_snapshot;
  return field<unknown>(s, 'output', 'outputs', 'output_values', 'result', 'results', 'data');
};

/** Worker-envelope keys that are transport noise, not declared state outputs. */
const ENVELOPE_KEYS = new Set([
  'job_id', 'task_id', 'status', 'final_status', 'message', 'process_name',
  'dag_id', 'run_id', 'step_name', 'error', 'error_msg', 'traceback', 'queue_name', 'worker_name',
]);

/** Is a value a renderable scalar (string/number/bool/null)? */
const isScalar = (v: unknown): boolean =>
  v === null || ['string', 'number', 'boolean'].includes(typeof v);

/**
 * Scalar state outputs = primitive fields the node contributes to pipeline state.
 * Prefers an explicit backend `state_outputs`/`scalar_state` dict; otherwise
 * curates the worker callback's primitive fields, dropping transport-envelope keys.
 */
export const scalarStateOutputs = (s?: QuickRunStepTrace | null): Record<string, unknown> => {
  if (!s) return {};
  const explicit = field<Record<string, unknown>>(s, 'state_outputs', 'scalar_state', 'node_state', 'state');
  const src = (explicit && typeof explicit === 'object' ? explicit : stepWorkerCallback(s)) as Record<string, unknown> | undefined;
  if (!src || typeof src !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if (!ENVELOPE_KEYS.has(k) && isScalar(v)) out[k] = v;
  }
  return out;
};

/**
 * Per-folder state outputs = state keyed by folder after fan-out.
 * Prefers an explicit backend field; falls back to the callback's `folder_statuses`.
 */
export const perFolderStateOutputs = (s?: QuickRunStepTrace | null): Record<string, unknown> => {
  if (!s) return {};
  const explicit = field<Record<string, unknown>>(s, 'per_folder_state', 'per_folder_outputs', 'folder_state');
  const cb = stepWorkerCallback(s) as Record<string, unknown> | undefined;
  const folderStatuses = cb && typeof cb === 'object' ? (cb.folder_statuses as Record<string, unknown> | undefined) : undefined;
  const src = (explicit && Object.keys(explicit).length > 0) ? explicit : folderStatuses;
  return src && typeof src === 'object' ? src : {};
};

/** Entity-scoped (per-document) variable writes for this step: entity_key → { var: value }. */
export const stepEntityVariables = (s?: QuickRunStepTrace | null): Record<string, Record<string, unknown>> => {
  if (!s) return {};
  if (s.entity_variables && typeof s.entity_variables === 'object') return s.entity_variables;
  const v = field<Record<string, Record<string, unknown>>>(s, 'entity_variables', 'entity_writes', 'per_document_variables');
  return v && typeof v === 'object' ? v : {};
};

/** The output-binding resolution log (slot → variable, resolved value) for this step. */
export const stepBindingLog = (s?: QuickRunStepTrace | null): unknown =>
  field<unknown>(s, 'binding_resolution', 'output_bindings', 'resolution_log', 'binding_log', 'bindings_resolved');

/**
 * Run-scoped variable writes attributed to a step: pulled from the run's
 * `variable_details[]` (or `variables` map), filtered to those whose
 * `source_step` matches the step name and that are not entity-scoped.
 */
export const runScopedVariableWrites = (
  run: QuickRunStatusResponse | null,
  stepName?: string,
): QuickRunVariableDetail[] => {
  if (!run || !stepName) return [];
  const out: QuickRunVariableDetail[] = [];
  if (Array.isArray(run.variable_details)) {
    for (const d of run.variable_details) {
      if (d.source_step === stepName && !(d.entity_values && Object.keys(d.entity_values).length > 0)) {
        out.push(d);
      }
    }
  }
  if (out.length === 0 && run.variables && typeof run.variables === 'object') {
    for (const [name, v] of Object.entries(run.variables)) {
      if (v?.source_step === stepName && !(v.entity_values && Object.keys(v.entity_values).length > 0)) {
        out.push({ name, value: v.value, type: v.type, source_step: v.source_step });
      }
    }
  }
  return out;
};

/** Worker log lines (array) or a raw log blob (string) for the step. */
export const stepLogs = (s?: QuickRunStepTrace | null): unknown =>
  field<unknown>(s, 'logs', 'log', 'log_lines', 'stdout', 'console', 'messages');

/** A deep-link URL into the observability backend for this step's worker logs. */
export const stepLogsUrl = (s?: QuickRunStepTrace | null): string | undefined =>
  field<string>(s, 'logs_url', 'log_url', 'observability_url', 'trace_url');

/** The full raw detail dict from the backend — fallback so nothing stays hidden. */
export const stepRawDetail = (s?: QuickRunStepTrace | null): Record<string, unknown> | null => {
  const detail = (s?.detail ?? s?.details) as Record<string, unknown> | undefined;
  return detail && Object.keys(detail).length > 0 ? detail : null;
};

/** Step duration in ms — use explicit value, else derive from timestamps. */
export const stepDuration = (s?: QuickRunStepTrace | null): number | undefined => {
  if (!s) return undefined;
  const explicit = field<number>(s, 'duration_ms');
  if (typeof explicit === 'number') return explicit;
  const startRaw = stepStarted(s);
  const endRaw = stepFinished(s);
  const start = startRaw ? Date.parse(startRaw) : NaN;
  const end = endRaw ? Date.parse(endRaw) : NaN;
  if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start) return end - start;
  return undefined;
};

/** Human-friendly duration label. */
export const formatDurationMs = (ms?: number): string => {
  if (ms == null) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${ms}ms`;
};
