/**
 * API Logs grid columns (LOGS-01..04, COSTING_V1_HANDOVER_DELTA.md §7).
 * Kept free of React so the column rules can be unit-tested.
 */
import type { DataTableColumn } from "@/components/ui/data-table";

export const BASE_COLUMNS: DataTableColumn[] = [
  { key: "api_name", label: "API Name", filterable: true, searchable: true },
  { key: "principal", label: "Caller", filterable: true, searchable: true },
  { key: "query_text", label: "Query", filterable: true, searchable: true },
  { key: "response_time_ms", label: "Response Time", filterable: false, searchable: false },
  { key: "num_results", label: "Results", filterable: false, searchable: false },
  { key: "agent_log", label: "Agent Log", filterable: true, searchable: true },
  { key: "caller_ip", label: "Caller IP", filterable: true, searchable: true },
  { key: "source", label: "Source", filterable: true, searchable: true },
  { key: "called_at", label: "Called At", filterable: false, searchable: false },
];

/** Newer fields: shown only when the logs API actually returns them (LOGS-01..04). */
export const OPTIONAL_KEYS = ["principal", "num_results", "caller_ip", "source"];

/** Kept out of the default view so the table stays readable; the column menu shows them. */
export const HIDDEN_BY_DEFAULT = ["caller_ip", "source"];

/** Starting widths for the resizable headers (LOGS-04). */
export const DEFAULT_COLUMN_WIDTHS: Record<string, number> = {
  api_name: 180,
  principal: 150,
  query_text: 280,
  response_time_ms: 130,
  num_results: 100,
  agent_log: 180,
  caller_ip: 140,
  source: 120,
  called_at: 160,
};

/** Columns for these rows: optional ones only when at least one row carries the field. */
export function presentColumns(logs: ReadonlyArray<Record<string, unknown> | null | undefined>): DataTableColumn[] {
  const present = new Set(OPTIONAL_KEYS.filter((k) => logs.some((l) => l != null && k in l)));
  return BASE_COLUMNS.filter((c) => !OPTIONAL_KEYS.includes(c.key) || present.has(c.key));
}
