/**
 * The optional `degraded` block on a search response (`search-degraded-response`).
 * ABSENT when nothing degraded — there is no empty-list form. `reason` is
 * machine-readable: match on it, never display it raw.
 */
export type DegradedEntry = { signal: string; reason: string; count?: number };

export const DEGRADED_REASON_TEXT: Record<string, string> = {
  trust_rules_unavailable: "Source-trust rules could not be read, so authority scoring did not run.",
  document_metadata_unavailable: "Document metadata could not be read, so confidence scoring did not run.",
  reranker_unavailable: "The reranker did not run; results are in fused-score order.",
  query_logging_disabled: "This API's queries are not being recorded. Results are not affected.",
};

/** Informational — the API working as configured, not a fault. */
export const THRESHOLD_FILTERED = "confidence_threshold_filtered";

/** Pull a valid `degraded` list out of a response body (standard, OpenAI- or ES-compatible). */
export function readDegraded(body: unknown): DegradedEntry[] {
  const list = (body as { degraded?: unknown } | null)?.degraded;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (e: any): e is DegradedEntry => !!e && typeof e.signal === "string" && typeof e.reason === "string",
  );
}

/** Split into faults (worth a warning) and the informational threshold filter. */
export function splitDegraded(entries: DegradedEntry[]): { faults: DegradedEntry[]; filtered: DegradedEntry[] } {
  return {
    faults: entries.filter((e) => e.reason !== THRESHOLD_FILTERED),
    filtered: entries.filter((e) => e.reason === THRESHOLD_FILTERED),
  };
}

/** User-facing text for one fault; unknown reasons fall back to a readable form. */
export function degradedReasonText(entry: DegradedEntry): string {
  return DEGRADED_REASON_TEXT[entry.reason] ?? `${entry.signal}: ${entry.reason.replace(/_/g, " ")}`;
}
