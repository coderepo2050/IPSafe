/**
 * Secret masking for API responses and log lines.
 *
 * Connector and parser-profile configs carry cloud credentials (S3 keys, GCS
 * service-account JSON, Azure keys). They are stored as-is for the pipeline,
 * but must never travel back to the browser or into the logs.
 *
 * Spec: FixSummary/requirements/SAST_REMEDIATION_REQUIREMENTS.md (M1, M7).
 */

/** Placeholder sent instead of a secret value. */
export const SECRET_MASK = "********";

const SECRET_KEY =
  /(secret|password|passwd|token|cookie|authorization|api[-_]?key|access[-_]?key|account[-_]?key|private[-_]?key|credential|connection[-_]?string|service[-_]?account)/i;

export function isSecretKey(key: string): boolean {
  return SECRET_KEY.test(key);
}

/** Deep copy of `value` with every secret-named field replaced by SECRET_MASK. */
export function maskSecrets<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => maskSecrets(v)) as T;
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = isSecretKey(k) && v !== null && v !== undefined && v !== "" ? SECRET_MASK : maskSecrets(v);
    }
    return out as T;
  }
  return value;
}

/**
 * For updates: a field the client sent back still masked keeps its stored
 * value, so a load-edit-save round trip never overwrites a secret with "********".
 */
export function restoreMaskedSecrets(
  incoming: Record<string, unknown>,
  stored: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(incoming)) {
    const prev = stored?.[k];
    if (v === SECRET_MASK) out[k] = prev;
    else if (v && typeof v === "object" && !Array.isArray(v) && prev && typeof prev === "object") {
      out[k] = restoreMaskedSecrets(v as Record<string, unknown>, prev as Record<string, unknown>);
    } else out[k] = v;
  }
  return out;
}

/** Field names only — safe to log for any request body. */
export function describeBody(body: unknown): string {
  if (!body || typeof body !== "object") return typeof body;
  return `{ ${Object.keys(body as object).join(", ")} }`;
}
