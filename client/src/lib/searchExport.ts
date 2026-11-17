/**
 * Search API export (`GET /search-api/{name}/export`) — reading the response.
 *
 * The backend names the zip in `Content-Disposition`
 * (`search-standalone-<slug>-<version>.zip`) and sums the bundle up in
 * `X-Export-*` headers, so the page can confirm what was exported without
 * opening the zip. Contract: FixSummary/Backend Handover Changes/frontend-handover_10_08.md,
 * section `search-export-endpoint`.
 */

export interface ExportSummary {
  filename: string;
  api?: string;
  version?: string;
  /** 64 hex characters — what support asks for. */
  fingerprint?: string;
  /** Every API in the bundle as `name@version`; more than one when a fallback chain is bundled. */
  members: string[];
  warningCount: number;
  settingsCount?: number;
}

/** The filename from `Content-Disposition` (plain or RFC 5987 `filename*=`), else `fallback`. */
export function exportFilename(contentDisposition: string | null | undefined, fallback: string): string {
  if (!contentDisposition) return fallback;
  const encoded = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(contentDisposition);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim().replace(/^"|"$/g, ''));
    } catch {
      // fall through to the plain form
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(contentDisposition);
  return plain?.[1]?.trim() || fallback;
}

const toInt = (value: string | null): number | undefined => {
  if (value === null || value.trim() === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
};

/** Read the export summary from the response headers. Missing headers stay undefined. */
export function readExportSummary(headers: Pick<Headers, 'get'>, fallbackName: string): ExportSummary {
  const members = (headers.get('x-export-members') ?? '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  return {
    filename: exportFilename(headers.get('content-disposition'), `${fallbackName}.zip`),
    api: headers.get('x-export-api') ?? undefined,
    version: headers.get('x-export-api-version') ?? undefined,
    fingerprint: headers.get('x-export-fingerprint') ?? undefined,
    members,
    warningCount: toInt(headers.get('x-export-warning-count')) ?? 0,
    settingsCount: toInt(headers.get('x-export-settings-count')),
  };
}

/** A 422 that the operator fixes by republishing the API from the designer / edit form. */
export function suggestsRepublish(detail: string): boolean {
  return /no longer validates|republish/i.test(detail);
}
