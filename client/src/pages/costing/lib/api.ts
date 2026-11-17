/**
 * Costing — data access (COST-40).
 *
 * All calls go through the BFF (`/api/cost/*`, proxied by server/routes.ts).
 * The API returns usage only: events, estimated_events, quantities, dates.
 *
 * Pipeline vs search split (COST-90..94)
 * --------------------------------------
 * The backend has no "row kind" filter yet (Q15). Every search row carries a
 * `principal_type` and every pipeline row has it `null`, so we add
 * `principal_type` to each `group_by`, keep the rows of the chosen kind and
 * re-add them per requested dims. The same trick lets a drill into a `null`
 * group ("Not stated") narrow to that group — the API cannot filter on null.
 */

import { useQueries, useQuery } from "@tanstack/react-query";
import { isEmptyValue, isValidDay, nextDay, type Quantities } from "./format";

const API_BASE = "/api/cost";

// ─── Filters ─────────────────────────────────────────────────────────────────

export type Kind = "pipeline" | "search";

export interface Filters {
  provider_name: string;
  model: string;
  charge_category: string;
  pipeline: string;
  process_name: string;
  search_api: string;
  principal: string;
  principal_type: string;
  user_subject: string;
  date_from: string;
  date_to: string;
}

export type FilterKey = keyof Filters;

export const EMPTY_FILTERS: Filters = {
  provider_name: "",
  model: "",
  charge_category: "",
  pipeline: "",
  process_name: "",
  search_api: "",
  principal: "",
  principal_type: "",
  user_subject: "",
  date_from: "",
  date_to: "",
};

/** Which kind each filter applies to (COST-93). */
export const FILTER_SCOPE: Record<FilterKey, Kind | "both"> = {
  provider_name: "both",
  model: "both",
  charge_category: "both",
  pipeline: "both",
  process_name: "pipeline",
  search_api: "search",
  principal: "search",
  principal_type: "search",
  user_subject: "search",
  date_from: "both",
  date_to: "both",
};

export const appliesTo = (k: FilterKey, kind: Kind): boolean =>
  FILTER_SCOPE[k] === "both" || FILTER_SCOPE[k] === kind;

/** Drop filters that do not apply to the chosen kind. */
export const filtersForKind = (f: Filters, kind: Kind): Filters => {
  const out = { ...f };
  (Object.keys(out) as FilterKey[]).forEach((k) => {
    if (!appliesTo(k, kind)) out[k] = "";
  });
  return out;
};

/**
 * Filters → query params. Half-typed dates are never sent (the backend 500s on
 * them) and `date_to` is sent as the next day because the backend end is exclusive.
 */
export const filterParams = (f: Filters, kind: Kind): Record<string, string> => {
  const out: Record<string, string> = {};
  (Object.keys(f) as FilterKey[]).forEach((k) => {
    const v = f[k];
    if (!v || !appliesTo(k, kind)) return;
    if (k === "date_from") {
      if (isValidDay(v)) out.date_from = v;
    } else if (k === "date_to") {
      if (isValidDay(v)) out.date_to = nextDay(v);
    } else {
      out[k] = v;
    }
  });
  if (out.date_from && out.date_to && out.date_from >= out.date_to) delete out.date_to;
  return out;
};

// ─── Response types ──────────────────────────────────────────────────────────

export interface UsageFigures {
  events: number;
  estimated_events?: number;
  quantities: Quantities;
  estimated_quantities?: Quantities;
  first_seen?: string | null;
  last_seen?: string | null;
}

export interface SummaryData extends UsageFigures {
  documents?: number;
  by_charge_category: Array<UsageFigures & { charge_category: string }>;
  by_provider: Array<UsageFigures & { provider_name: string; model?: string | null }>;
}

export interface UnitEconomicsData {
  documents?: number;
  queries?: number;
  quantities_per_document?: Quantities;
  quantities_per_query?: Quantities;
}

export type GroupedRow = UsageFigures & { [dim: string]: unknown };

export interface DayPoint {
  day: string;
  events: number;
  quantities: Quantities;
}

// ─── Fetch ───────────────────────────────────────────────────────────────────

const toQuery = (params: Record<string, string>): string => {
  const p = new URLSearchParams();
  Object.keys(params)
    .sort()
    .forEach((k) => p.set(k, params[k]));
  const s = p.toString();
  return s ? `?${s}` : "";
};

async function costGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const r = await fetch(`${API_BASE}${path}${toQuery(params)}`, { credentials: "include" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j?.status === "error") {
    throw new Error(j?.message || j?.detail || `HTTP ${r.status}`);
  }
  return (j?.data ?? j) as T;
}

const costQuery = <T,>(path: string, params: Record<string, string>, enabled = true) => ({
  queryKey: ["cost", path, toQuery(params)],
  queryFn: () => costGet<T>(path, params),
  enabled,
  staleTime: 60_000,
});

function useCost<T>(path: string, params: Record<string, string>, enabled = true) {
  return useQuery<T, Error>(costQuery<T>(path, params, enabled));
}

export const useSummary = (params: Record<string, string>) =>
  useCost<SummaryData>("/summary", params);

export const useUnitEconomics = (params: Record<string, string>) =>
  useCost<UnitEconomicsData>("/unit-economics", params);

/** `group_by` is always sent as one comma-joined string (COST-74). */
export const groupedParams = (dims: string[], params: Record<string, string>): Record<string, string> => ({
  ...params,
  group_by: dims.join(","),
});

export const useGroupedRaw = (dims: string[], params: Record<string, string>, enabled = true) =>
  useCost<{ groups: GroupedRow[] }>("/grouped", groupedParams(dims, params), enabled);


// ─── Kind split + re-aggregation ─────────────────────────────────────────────

const SPLIT_DIM = "principal_type";

const addQty = (into: Quantities, q?: Quantities) => {
  if (!q) return;
  for (const [k, v] of Object.entries(q)) {
    if (typeof v === "number") into[k] = (into[k] ?? 0) + v;
  }
};

const minIso = (a?: string | null, b?: string | null) => (!a ? b : !b ? a : a < b ? a : b);
const maxIso = (a?: string | null, b?: string | null) => (!a ? b : !b ? a : a > b ? a : b);

export interface KindRows {
  rows: GroupedRow[];
  /** false when the backend did not return `principal_type`, so kinds are mixed. */
  split: boolean;
}

/**
 * Keep rows of `kind` whose `nullDims` are all empty, then sum them per `dims`.
 * Returns one row per distinct `dims` value (one row total when `dims` is empty).
 */
export function aggregateByKind(
  raw: GroupedRow[],
  dims: string[],
  kind: Kind,
  nullDims: string[] = [],
): KindRows {
  const split = raw.length === 0 || raw.some((r) => SPLIT_DIM in r);
  const keep = raw.filter(
    (r) =>
      (!split || (kind === "pipeline" ? isEmptyValue(r[SPLIT_DIM]) : !isEmptyValue(r[SPLIT_DIM]))) &&
      nullDims.every((d) => isEmptyValue(r[d])),
  );

  const byKey = new Map<string, GroupedRow>();
  for (const r of keep) {
    const key = dims.map((d) => (isEmptyValue(r[d]) ? "\u0000" : String(r[d]))).join("\u0001");
    let acc = byKey.get(key);
    if (!acc) {
      acc = { events: 0, quantities: {}, estimated_quantities: {} };
      dims.forEach((d) => (acc![d] = isEmptyValue(r[d]) ? null : r[d]));
      byKey.set(key, acc);
    }
    acc.events += r.events ?? 0;
    if (typeof r.estimated_events === "number") {
      acc.estimated_events = (acc.estimated_events ?? 0) + r.estimated_events;
    }
    addQty(acc.quantities, r.quantities);
    addQty(acc.estimated_quantities!, r.estimated_quantities);
    acc.first_seen = minIso(acc.first_seen, r.first_seen);
    acc.last_seen = maxIso(acc.last_seen, r.last_seen);
  }
  return { rows: Array.from(byKey.values()).sort((a, b) => b.events - a.events), split };
}

/**
 * Grouped usage for one kind. `drill` values narrow the scope: non-empty values
 * go to the API as filters, empty ones are applied client-side.
 */
export function useKindGrouped(
  dims: string[],
  params: Record<string, string>,
  kind: Kind,
  drill: Record<string, string | null> = {},
) {
  const nullDims = Object.keys(drill).filter((d) => drill[d] === null);
  const scope = { ...params };
  Object.entries(drill).forEach(([d, v]) => {
    if (v !== null) scope[d] = v;
  });
  const groupBy = Array.from(new Set([...nullDims, ...dims, SPLIT_DIM]));
  const q = useGroupedRaw(groupBy, scope);
  const agg = q.data ? aggregateByKind(q.data.groups ?? [], dims, kind, nullDims) : undefined;
  return { ...q, rows: agg?.rows, split: agg?.split ?? true };
}

// ─── Per-day rows from /cost/breakdown (COST-80) ─────────────────────────────

const DATE_ARRAY_KEYS = ["by_date", "dates", "by_day", "days", "daily", "timeline"];
const DATE_FIELD_KEYS = ["date", "day", "bucket", "period"];

/**
 * The breakdown response shape is not documented (Q16). Look for a per-day
 * array and read it; return null when there is none so the chart can say so.
 */
export function parseDays(data: unknown): DayPoint[] | null {
  if (!data || typeof data !== "object") return null;
  const obj = data as Record<string, unknown>;
  const arr = DATE_ARRAY_KEYS.map((k) => obj[k]).find(Array.isArray) as
    | Array<Record<string, unknown>>
    | undefined;
  if (!arr) return null;
  const points: DayPoint[] = [];
  for (const row of arr) {
    const dk = DATE_FIELD_KEYS.find((k) => typeof row[k] === "string");
    if (!dk) continue;
    points.push({
      day: String(row[dk]).slice(0, 10),
      events: Number(row.events ?? 0),
      quantities: (row.quantities as Quantities) ?? {},
    });
  }
  return points;
}

/** Fill missing days with zeros so the line has no gaps (COST-83). */
export function fillDays(points: DayPoint[], from?: string, toExclusive?: string): DayPoint[] {
  if (points.length === 0 && !(from && toExclusive)) return points;
  const byDay = new Map(points.map((p) => [p.day, p]));
  const days = points.map((p) => p.day).sort();
  const start = from ?? days[0];
  const endIncl = toExclusive
    ? new Date(new Date(`${toExclusive}T00:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10)
    : days[days.length - 1];
  const out: DayPoint[] = [];
  const d = new Date(`${start}T00:00:00Z`);
  // Guard against a runaway range (e.g. a far-past From date): cap at ~3 years.
  for (let i = 0; i < 1100; i++) {
    const s = d.toISOString().slice(0, 10);
    if (s > endIncl) break;
    out.push(byDay.get(s) ?? { day: s, events: 0, quantities: {} });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const addDays = (into: Map<string, DayPoint>, points: DayPoint[], sign: 1 | -1) => {
  for (const p of points) {
    const acc = into.get(p.day) ?? { day: p.day, events: 0, quantities: {} };
    acc.events += sign * p.events;
    for (const [k, v] of Object.entries(p.quantities)) acc.quantities[k] = (acc.quantities[k] ?? 0) + sign * v;
    into.set(p.day, acc);
  }
};

/**
 * Per-day usage for one kind (COST-80, COST-91). `/cost/breakdown` has no kind
 * filter but does accept `principal_type`, and only search rows carry one:
 *   search   = sum over caller types (or just the chosen caller type)
 *   pipeline = all rows − search
 * `days` is null when the response has no per-day rows.
 */
export function useKindDays(
  params: Record<string, string>,
  kind: Kind,
  callerTypes: string[] | null,
) {
  const typesReady = callerTypes !== null;
  const typeParams =
    kind === "search" && params.principal_type
      ? [params]
      : (callerTypes ?? []).map((t) => ({ ...params, principal_type: t }));
  const needTotal = kind === "pipeline";
  const specs = [
    ...(needTotal ? [costQuery<unknown>("/breakdown", params, typesReady)] : []),
    ...typeParams.map((p) => costQuery<unknown>("/breakdown", p)),
  ];
  const results = useQueries({ queries: specs });

  const isLoading = !typesReady || results.some((r) => r.isLoading);
  const error = (results.find((r) => r.error)?.error as Error | undefined) ?? null;
  const days =
    !isLoading && !error ? combineKindDays(results.map((r) => parseDays(r.data)), needTotal) : null;
  return { days, isLoading, isError: !!error, error };
}

/**
 * Combine per-day series (COST-91). With `subtractRest`, the first series is the
 * all-rows total and the others (one per caller type) are subtracted, leaving
 * pipeline rows; otherwise all series are summed (search). Negative rounding
 * leftovers are clamped to 0. Null when any series had no per-day rows.
 */
export function combineKindDays(parsed: (DayPoint[] | null)[], subtractRest: boolean): DayPoint[] | null {
  if (parsed.some((d) => d === null)) return null;
  const series = parsed as DayPoint[][];
  const byDay = new Map<string, DayPoint>();
  if (subtractRest && series.length > 0) {
    const [first, ...rest] = series;
    addDays(byDay, first, 1);
    rest.forEach((d) => addDays(byDay, d, -1));
  } else {
    series.forEach((d) => addDays(byDay, d, 1));
  }
  return Array.from(byDay.values())
    .map((p) => ({
      ...p,
      events: Math.max(0, p.events),
      quantities: Object.fromEntries(Object.entries(p.quantities).map(([k, v]) => [k, Math.max(0, v)])),
    }))
    .sort((a, b) => a.day.localeCompare(b.day));
}
