/**
 * Costing — number, date and label helpers (COST-43, COST-72, COST-73).
 *
 * Costing V1 is usage-only: there is no money anywhere in the API, so there
 * are deliberately no currency helpers here.
 */

export type Quantities = Record<string, number>;

export const fmtNum = (n: number | null | undefined): string =>
  n == null || Number.isNaN(n) ? "—" : new Intl.NumberFormat().format(n);

/** 3,688,462 → "3.69M" — for big KPI numbers and chart axes. */
export const fmtCompact = (n: number | null | undefined): string =>
  n == null || Number.isNaN(n)
    ? "—"
    : new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 2 }).format(n);

/** Per-unit figures are fractional (11.76 vectors per document). */
export const fmtRatio = (n: number): string =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: n < 10 ? 2 : 1 }).format(n);

export const fmtDate = (iso?: string | null): string =>
  iso ? new Date(iso).toLocaleDateString() : "—";

export const fmtDateRange = (a?: string | null, b?: string | null): string => {
  if (!a && !b) return "—";
  const da = fmtDate(a);
  const db = fmtDate(b);
  return da === db ? da : `${da} – ${db}`;
};

// ─── Usage units ─────────────────────────────────────────────────────────────

/** Display order + labels for quantity keys. Unknown keys keep their raw name. */
const UNIT_LABEL: Record<string, string> = {
  input_tokens: "input tokens",
  output_tokens: "output tokens",
  vectors: "vectors",
  documents: "documents",
};
const UNIT_ORDER = ["input_tokens", "output_tokens", "vectors"];

export const unitLabel = (k: string): string => UNIT_LABEL[k] ?? k.replace(/_/g, " ");

/** Quantity entries in a stable order, zeros dropped. Units are never summed (COST-65). */
export const qtyEntries = (q?: Quantities | null): Array<[string, number]> => {
  if (!q) return [];
  return Object.entries(q)
    .filter(([, v]) => typeof v === "number" && v !== 0)
    .sort(([a], [b]) => {
      const ia = UNIT_ORDER.indexOf(a);
      const ib = UNIT_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    });
};

/**
 * Per-unit tile content (COST-64, COST-65): undefined → not loaded ("—"),
 * `{}` → nothing to divide by ("n/a", never 0), otherwise one line per unit.
 */
export const perUnitView = (q?: Quantities | null): "none" | "na" | Array<[string, number]> => {
  if (q === undefined || q === null) return "none";
  const entries = qtyEntries(q);
  return entries.length ? entries : "na";
};

export const fmtQty = (q?: Quantities | null): string =>
  qtyEntries(q)
    .map(([k, v]) => `${fmtNum(v)} ${unitLabel(k)}`)
    .join(" · ");

// ─── Dimension labels ────────────────────────────────────────────────────────

export const DIM_LABEL: Record<string, string> = {
  connection_profile_name: "Connection",
  connection_type: "Connection type",
  pipeline: "Pipeline",
  run_type: "Run type",
  step_name: "Step",
  job_id: "Run",
  provider_name: "Provider",
  model: "Model",
  charge_category: "Category",
  process_name: "Run name",
  search_api: "Search API",
  principal: "Caller",
  principal_type: "Caller type",
  user_subject: "End user",
};

const CATEGORY_LABEL: Record<string, string> = {
  llm: "LLM",
  embedding: "Embedding",
};

const RUN_TYPE_LABEL: Record<string, string> = {
  quick_run: "Quick runs",
  production: "Pipeline runs",
  runtime_test: "Runtime tests",
};

const STEP_LABEL: Record<string, string> = {
  query_embedding: "Query embedding",
  agent_llm: "Agent model call",
  graph_cypher: "Graph query",
  graph_answer: "Graph answer",
};

const PRINCIPAL_TYPE_LABEL: Record<string, string> = {
  session: "User session",
  consumer: "Consumer app",
  service: "Service account",
  bundle: "Bundle",
  unknown: "Unknown",
};

const titleCase = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export const categoryLabel = (c: string): string =>
  CATEGORY_LABEL[c.toLowerCase()] ?? titleCase(c.replace(/_/g, " "));

/**
 * Label for an empty (`null`) group — depends on which dimension it is (COST-73).
 * Views are split by kind, so a null caller seen here is a search row whose
 * caller was not identified (seen live), not a pipeline run.
 */
export const nullLabel = (dim: string): string => {
  switch (dim) {
    case "search_api":
      return "No search API";
    case "principal":
      return "Not identified";
    case "principal_type":
      return "Pipeline runs (no caller)";
    case "user_subject":
      return "Not stated";
    default:
      return "Unattributed";
  }
};

export const isEmptyValue = (v: unknown): boolean => v === null || v === undefined || v === "";

/** Human label for one dimension value. Raw values are what the backend takes and returns. */
export const dimValueLabel = (dim: string, v: unknown): string => {
  if (isEmptyValue(v)) return nullLabel(dim);
  const s = String(v);
  switch (dim) {
    case "charge_category":
      return categoryLabel(s);
    case "run_type":
      return RUN_TYPE_LABEL[s] ?? s;
    case "step_name":
      return STEP_LABEL[s] ?? s;
    case "principal_type":
      return PRINCIPAL_TYPE_LABEL[s] ?? s;
    default:
      return s;
  }
};

// ─── Dates ───────────────────────────────────────────────────────────────────

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** True only for a complete, real calendar date — the backend 500s on a bad one. */
export const isValidDay = (s: string): boolean => {
  if (!ISO_DAY.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** `date_to` is exclusive on the backend, so send the day after the chosen one. */
export const nextDay = (s: string): string => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
