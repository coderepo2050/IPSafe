/**
 * The four calls the headless Search API form makes.
 *
 * Every URL comes from `config/api.ts` — the old form built
 * `/api/search-api/create` and `/update/{name}` as inline string literals, which is
 * exactly what the change-spec's kill-list forbids.
 *
 * On failure NOTHING is discarded: the parsed body is attached to the thrown error
 * so the caller can route the backend's field-keyed messages to their inputs.
 */

import { API_CONFIG, buildApiUrl } from '@/config/api';
import { traceHttp } from '@/lib/headlessTrace';
import type { SearchFormSchema } from '@/types/searchFormSchema';

/** An HTTP failure that still carries the response body. */
export class SearchApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(message: string, status: number, body: unknown) {
    super(message);
    this.name = 'SearchApiError';
    this.status = status;
    this.body = body;
    Object.setPrototypeOf(this, SearchApiError.prototype);
  }

  /** A duplicate name on create answers 409, not 422. */
  get isConflict(): boolean {
    return this.status === 409;
  }
}

/**
 * How long to wait for the BFF before giving up.
 *
 * The BFF proxies these calls to the FastAPI backend. Neither hop used to have a
 * deadline, so a backend that accepted the connection and then stalled left the
 * browser's `fetch` pending forever — and the Create/Edit page, which only leaves
 * its loading state when the promise settles, sat on "Loading form definition…"
 * with nothing to show the user. A request that never answers is a failure, and
 * has to be reported as one.
 */
const REQUEST_TIMEOUT_MS = 30_000;

async function request<T>(
  url: string,
  init: RequestInit & { method: string },
  requestBody?: unknown,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<T> {
  const startedAt = performance.now();
  const controller = new AbortController();
  const deadline = window.setTimeout(() => controller.abort(), timeoutMs);

  // Assigned in the try below; the catch always throws, so every path that
  // reaches the code after it has both.
  let response!: Response;
  let raw!: string;
  try {
    response = await fetch(url, {
      credentials: 'include',
      ...init,
      signal: controller.signal,
    });
    // Inside the deadline too: a response whose body never finishes streaming
    // hangs here exactly like a request that never answers.
    raw = await response.text();
  } catch (error) {
    const durationMs = performance.now() - startedAt;
    const timedOut = controller.signal.aborted;
    const message = timedOut
      ? `The server did not respond within ${Math.round(timeoutMs / 1000)}s. It may be down or overloaded.`
      : // SAST-FE-14 (CWE-209): the raw browser/network exception text is shown
        // in dev builds only; production users get a plain explanation.
        import.meta.env.DEV
        ? `Could not reach the server: ${(error as Error).message}`
        : 'Could not reach the server. Check your connection and try again.';

    traceHttp({
      method: init.method,
      url,
      status: 0,
      ok: false,
      durationMs,
      response: message,
      requestBody,
    });

    // Status 0 = never answered. `distributeSearchErrors` finds nothing to route,
    // so callers fall through to showing this message as-is.
    throw new SearchApiError(message, 0, null);
  } finally {
    window.clearTimeout(deadline);
  }

  let parsed: unknown = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = raw;
  }

  traceHttp({
    method: init.method,
    url,
    status: response.status,
    ok: response.ok,
    durationMs: performance.now() - startedAt,
    response: parsed,
    requestBody,
  });

  if (!response.ok) {
    throw new SearchApiError(
      `${response.status} ${response.statusText}`,
      response.status,
      parsed,
    );
  }

  return parsed as T;
}

/** THE form definition. Fetch once per pipeline selection; re-fetch on change. */
export function fetchFormSchema(pipelineName: string): Promise<SearchFormSchema> {
  const url = `${buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.FORM_SCHEMA)}?pipeline_name=${encodeURIComponent(pipelineName)}`;
  return request<SearchFormSchema>(url, { method: 'GET' });
}

/** The pipeline picker's options — needed before a schema can be fetched at all. */
export async function fetchExportedPipelines(): Promise<string[]> {
  const url = buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.EXPORTED_PIPELINES);
  const body = await request<{ pipelines?: string[] } | string[]>(url, { method: 'GET' });
  if (Array.isArray(body)) return body;
  return body?.pipelines ?? [];
}

export interface ValidateResponse {
  status: string;
  name?: string;
  pipeline_name?: string;
}

/** Dry-run. Same checks as create, plus live name availability. */
export function validateSearchApi(payload: unknown): Promise<ValidateResponse> {
  return request<ValidateResponse>(
    buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.VALIDATE),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    payload,
  );
}

export interface CreateResponse {
  status: string;
  name: string;
  version_number?: number;
  endpoint?: string;
  resolved_config?: Record<string, unknown>;
  /**
   * Advisory notices from a save that still succeeded — a scope field with no
   * data behind it yet, an embedding dimension that does not match the
   * collection, and more to come. Server-authored and display-ready: render
   * them verbatim, never parse or branch on their text.
   */
  warnings?: string[];
}

/** Create, or update when `existingName` is given. */
export function saveSearchApi(
  payload: unknown,
  existingName?: string | null,
): Promise<CreateResponse> {
  const url = existingName
    ? `${buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.UPDATE)}/${encodeURIComponent(existingName)}`
    : buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.CREATE);

  return request<CreateResponse>(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    payload,
  );
}

export interface SavedSearchApi {
  name: string;
  version_number?: number;
  pipeline_name?: string;
  config?: Record<string, unknown>;
}

/** Edit-mode source. The form hydrates by walking schema paths over `config`. */
export function fetchSearchApi(name: string): Promise<SavedSearchApi> {
  const url = `${buildApiUrl(API_CONFIG.ENDPOINTS.SEARCH_API.GET_CONFIG)}/${encodeURIComponent(name)}`;
  return request<SavedSearchApi>(url, { method: 'GET' });
}
