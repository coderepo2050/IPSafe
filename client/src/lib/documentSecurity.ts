/**
 * Document-level security of a search API, computed by the backend from the
 * bound pipeline (`document-security-api-indicator`). Read-only.
 *
 * `unknown` = published before enforcement shipped. The backend FILTERS such an
 * API like `enforced`, so it must never be shown as "not enforced".
 */
export type DocumentSecurity = "enforced" | "not_enforced" | "unknown";

export const DOCUMENT_SECURITY_TEXT: Record<DocumentSecurity, { label: string; meaning: string }> = {
  enforced: {
    label: "enforced",
    meaning: "Callers see only what their asserted groups allow.",
  },
  not_enforced: {
    label: "not enforced",
    meaning: "Every granted caller reads this API's whole corpus.",
  },
  unknown: {
    label: "not yet determined",
    meaning:
      "Published before enforcement shipped. Searches are filtered as if enforced; the label resolves the next time the API is published or its pipeline deployed.",
  },
};

export function isDocumentSecurity(value: unknown): value is DocumentSecurity {
  return value === "enforced" || value === "not_enforced" || value === "unknown";
}

/** Read `document_security` from any of the three endpoints; null when absent or unrecognised. */
export function readDocumentSecurity(body: unknown): DocumentSecurity | null {
  const value = (body as { document_security?: unknown } | null)?.document_security;
  return isDocumentSecurity(value) ? value : null;
}
