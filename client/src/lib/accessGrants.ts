import { isDocumentSecurity, type DocumentSecurity } from "./documentSecurity";

/**
 * Machine-account grants — one shape for both kinds:
 *  - `pipeline` (service accounts): eligible → `{templates: [{template_name, pipeline_names, granted}]}`;
 *    the grant is per TEMPLATE, its deployed instances are secondary text.
 *  - `search-api` (consumer applications): eligible →
 *    `{search_apis: [{search_api_name, granted, document_security}]}`.
 *
 * The save is ONE authoritative PUT: the body is the complete desired set, so a
 * shorter list revokes what is missing and an empty list revokes everything.
 */
export type AccessKind = "pipeline" | "search-api";

export type AccessRow = {
  name: string;
  /** null on the create flow (no user_id → nothing to pre-check). */
  granted: boolean | null;
  instances?: string[];
  documentSecurity?: DocumentSecurity;
};

export function parseAccessRows(kind: AccessKind, payload: any): AccessRow[] {
  const rows: AccessRow[] =
    kind === "pipeline"
      ? (Array.isArray(payload?.templates) ? payload.templates : [])
          .filter((t: any) => typeof t?.template_name === "string")
          .map((t: any) => ({
            name: t.template_name,
            granted: typeof t.granted === "boolean" ? t.granted : null,
            instances: Array.isArray(t.pipeline_names) ? t.pipeline_names : [],
          }))
      : (Array.isArray(payload?.search_apis) ? payload.search_apis : [])
          .filter((a: any) => typeof a?.search_api_name === "string")
          .map((a: any) => ({
            name: a.search_api_name,
            granted: typeof a.granted === "boolean" ? a.granted : null,
            documentSecurity: isDocumentSecurity(a.document_security) ? a.document_security : undefined,
          }));
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

/** Edit flow starts from what the account holds now — never from an empty set. */
export function grantedNames(rows: AccessRow[]): Set<string> {
  return new Set(rows.filter((r) => r.granted === true).map((r) => r.name));
}

/** Names the save would revoke (held now, not selected). */
export function revokedNames(initial: Set<string>, selected: Set<string>): string[] {
  return Array.from(initial).filter((n) => !selected.has(n)).sort();
}

export function grantSaveRequest(kind: AccessKind, userId: string, names: string[]): { url: string; body: object } {
  const sorted = [...names].sort();
  return kind === "pipeline"
    ? { url: `/api/pipeline/trigger-grants/${encodeURIComponent(userId)}`, body: { template_names: sorted } }
    : { url: `/api/search-api/consumer-grants/${encodeURIComponent(userId)}`, body: { search_api_names: sorted } };
}
