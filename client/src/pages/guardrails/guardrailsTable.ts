/**
 * Pure helpers behind the guardrails grids (Guardrail Feed, Policies, Catalog
 * Admin): column order, paging maths, action colours and the feed query.
 * Kept free of React so they can be unit-tested (see guardrailsTable.test.ts).
 */
import type { GuardrailEvent, RegistryRow } from "./types";
import { isValidRegex } from "./guardrailsValidation";

/** Rows per page on every guardrails grid. */
export const GUARDRAILS_PAGE_SIZE = 15;
export const GUARDRAILS_PAGE_SIZE_OPTIONS = [15, 30, 50];

// ---------------------------------------------------------------------------
// Paging
// ---------------------------------------------------------------------------

export interface PagerInput {
  page: number;
  pageSize: number;
  /** Rows actually shown on this page. */
  rowsOnPage: number;
  /** Total rows when the server reports it; null when unknown. */
  total: number | null;
  /** Server said there is at least one more row (used when total is unknown). */
  hasNext?: boolean;
}

export interface PagerState {
  /** 1-based index of the first row shown (0 when empty). */
  start: number;
  /** 1-based index of the last row shown. */
  end: number;
  /** null when the total is unknown. */
  totalPages: number | null;
  canPrev: boolean;
  canNext: boolean;
  /** "Last page" needs a known total. */
  canLast: boolean;
}

export function pagerState({ page, pageSize, rowsOnPage, total, hasNext }: PagerInput): PagerState {
  const offset = (page - 1) * pageSize;
  const start = rowsOnPage === 0 ? 0 : offset + 1;
  const end = offset + rowsOnPage;
  if (total !== null) {
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    return { start, end, totalPages, canPrev: page > 1, canNext: page < totalPages, canLast: page < totalPages };
  }
  return { start, end, totalPages: null, canPrev: page > 1, canNext: Boolean(hasNext), canLast: false };
}

/** Client-side slice for grids that already hold every row. */
export function pageSlice<T>(rows: T[], page: number, pageSize: number): T[] {
  const start = (page - 1) * pageSize;
  return rows.slice(start, start + pageSize);
}

/** Keep the page in range after the row count shrinks (delete, filter). */
export function clampPage(page: number, total: number, pageSize: number): number {
  const last = Math.max(1, Math.ceil(total / pageSize));
  return Math.min(Math.max(1, page), last);
}

// ---------------------------------------------------------------------------
// Guardrail Feed
// ---------------------------------------------------------------------------

export type FeedColumnKey =
  | "time"
  | "profile"
  | "check"
  | "direction"
  | "action"
  | "score"
  | "point"
  | "caller"
  | "run"
  | "trace"
  | "details";

export interface FeedColumn {
  key: FeedColumnKey;
  label: string;
  /** Fixed width so header and cells always line up (table-layout: fixed). */
  width: string;
  align?: "left" | "center" | "right";
}

/**
 * Column order reads like a sentence: *when* → *which policy / check / direction*
 * → *what it did* (action, score) → *where / who* → trace links → details.
 * Change the order here only — header and cells both render from this list.
 */
export const FEED_COLUMNS: FeedColumn[] = [
  { key: "time", label: "Time", width: "170px" },
  { key: "profile", label: "Policy", width: "200px" },
  { key: "check", label: "Check", width: "140px" },
  { key: "direction", label: "Direction", width: "100px" },
  { key: "action", label: "Action", width: "150px" },
  { key: "score", label: "Score", width: "80px", align: "right" },
  { key: "point", label: "Enforcement point", width: "160px" },
  { key: "caller", label: "Caller", width: "200px" },
  { key: "run", label: "Run ID", width: "130px" },
  { key: "trace", label: "Trace ID", width: "130px" },
  { key: "details", label: "Details", width: "240px" },
];

/** Sum of FEED_COLUMNS widths — the table's minimum width. */
export const FEED_MIN_WIDTH = `${FEED_COLUMNS.reduce((sum, c) => sum + parseInt(c.width, 10), 0)}px`;

/**
 * Colour per action. `flag` / `error_fail_open` are no longer produced but old
 * events still carry them (GRD-23). The two fail-closed outcomes get their own
 * tones so an outage never looks like a content block.
 */
export function actionTone(action?: string | null): string {
  switch (action) {
    case "block":
    case "blocked":
    case "error_fail_open":
      return "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300";
    case "redact":
    case "redacted":
      return "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900 dark:bg-orange-950/60 dark:text-orange-300";
    case "flag":
    case "policy_invalid":
    case "guardrail_policy_invalid":
      return "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300";
    case "service_unavailable":
    case "guardrail_service_unavailable":
      return "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300";
    default:
      return "border-border bg-muted text-muted-foreground";
  }
}

/** "service_unavailable" → "Service unavailable". */
export function humanize(value?: string | null): string {
  if (!value) return "—";
  const text = value.replace(/^guardrail_/, "").replace(/[_-]+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Actions offered in the filter when the facets endpoint returns none (GRD-22). */
export const DEFAULT_ACTION_FILTERS = ["block", "redact"];

/**
 * Query for one feed page. Asks for one row more than a page so we know whether
 * a next page exists even when the backend does not report a total. A half-typed
 * (invalid) enforcement-point regex is not sent.
 */
export function buildEventsQuery(
  filters: Record<string, string>,
  page: number,
  pageSize: number,
): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(filters)) {
    if (v && v.trim()) params[k] = v.trim();
  }
  if (params.enforcement_point && !isValidRegex(params.enforcement_point)) {
    delete params.enforcement_point;
  }
  params.limit = String(pageSize + 1);
  params.offset = String((page - 1) * pageSize);
  return params;
}

/** Split a `limit = pageSize + 1` response into the page rows + paging facts. */
export function readEventsPage(
  res: { events?: GuardrailEvent[]; total?: number },
  pageSize: number,
): { rows: GuardrailEvent[]; hasNext: boolean; total: number | null } {
  const events = Array.isArray(res.events) ? res.events : [];
  return {
    rows: events.slice(0, pageSize),
    hasNext: events.length > pageSize,
    total: typeof res.total === "number" ? res.total : null,
  };
}

/**
 * One-line summary of an event's details for the grid (the drawer shows the full
 * JSON). `{entities: {EMAIL: 2}, count: 3}` → "entities: EMAIL 2 · count: 3".
 */
export function summarizeDetails(details?: Record<string, unknown> | null): string {
  if (!details || Object.keys(details).length === 0) return "—";
  const fmt = (v: unknown): string => {
    if (v === null || v === undefined) return "—";
    if (Array.isArray(v)) return v.map(fmt).join(", ");
    if (typeof v === "object") {
      return Object.entries(v as Record<string, unknown>)
        .map(([k, x]) => `${k} ${fmt(x)}`)
        .join(", ");
    }
    return String(v);
  };
  return Object.entries(details)
    .map(([k, v]) => `${k}: ${fmt(v)}`)
    .join(" · ");
}

// ---------------------------------------------------------------------------
// Catalog Admin
// ---------------------------------------------------------------------------

const REGISTRY_EDITABLE = ["enabled", "display_order", "group_label", "label", "help", "scope"] as const;

/** True when an admin changed a registry row but has not saved it yet. */
export function isRegistryRowDirty(row: RegistryRow, original: RegistryRow | undefined): boolean {
  if (!original) return false;
  return REGISTRY_EDITABLE.some((k) => (row[k] ?? null) !== (original[k] ?? null));
}

/**
 * Rows to highlight after a sync (GRD-03): the names the backend listed in
 * `captured_not_offered`; with only a count, every row that is still off.
 */
export function rowsWaitingAfterSync(
  sync: { waiting: string[]; waitingCount: number },
  rows: RegistryRow[],
): string[] {
  if (sync.waiting.length) return sync.waiting;
  if (sync.waitingCount > 0) return rows.filter((r) => !r.enabled).map((r) => r.check_type);
  return [];
}

/** Number of active filters (for the "Filters (2)" label). */
export function activeFilterCount(filters: Record<string, string>): number {
  return Object.values(filters).filter((v) => v && v.trim()).length;
}
