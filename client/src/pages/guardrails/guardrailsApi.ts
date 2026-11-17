import type {
  GuardrailCatalog,
  GuardrailEvent,
  GuardrailPolicy,
  LlmConnectionProfile,
  TestResult,
  EventsFacets,
  ObservabilityConfig,
  RegistryRow,
  SyncResponse,
  GuardrailFieldError,
} from "./types";

const API_PREFIX = "/api/guardrails";

export interface ApiError extends Error {
  status?: number;
  detail?: string;
  /** Field-addressed save errors (400 `detail: [{field, code, message}]`). */
  fieldErrors?: GuardrailFieldError[];
}

const LOG_PREFIX = "🛡️ [guardrails]";

/**
 * Lightweight, consistent console logger for the Guardrails feature so API
 * traffic and issues are traceable in the browser devtools. Mirrors the
 * server-side `🛡️ Guardrails API:` logs to give an end-to-end trail.
 */
export function guardrailsLog(
  scope: string,
  message: string,
  data?: unknown,
): void {
  if (data !== undefined) {
    console.log(`${LOG_PREFIX} ${scope}: ${message}`, data);
  } else {
    console.log(`${LOG_PREFIX} ${scope}: ${message}`);
  }
}

export function guardrailsError(scope: string, message: string, data?: unknown): void {
  if (data !== undefined) {
    console.error(`${LOG_PREFIX} ${scope}: ${message}`, data);
  } else {
    console.error(`${LOG_PREFIX} ${scope}: ${message}`);
  }
}

/**
 * fetch wrapper that logs every Guardrails API call (method, url, status,
 * duration) and surfaces failures to the console with the response detail.
 */
async function guardrailFetch(
  path: string,
  init: RequestInit & { method?: string } = {},
): Promise<Response> {
  const method = init.method || "GET";
  const started = performance.now();
  guardrailsLog("api", `→ ${method} ${path}`, init.body ? { body: safeBody(init.body) } : undefined);
  try {
    const response = await fetch(path, init);
    const ms = Math.round(performance.now() - started);
    if (response.ok) {
      guardrailsLog("api", `← ${method} ${path} ${response.status} (${ms}ms)`);
    } else {
      guardrailsError("api", `← ${method} ${path} ${response.status} ${response.statusText} (${ms}ms)`);
    }
    return response;
  } catch (err: any) {
    const ms = Math.round(performance.now() - started);
    guardrailsError("api", `✕ ${method} ${path} network error (${ms}ms)`, err?.message || err);
    throw err;
  }
}

function safeBody(body: BodyInit | null | undefined): unknown {
  if (typeof body !== "string") return "<binary>";
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

/** FastAPI `loc` → dotted path: ["body","config","checks",2,"mode"] → "config.checks[2].mode". */
function locToPath(loc: unknown[]): string | null {
  const path = loc
    .filter((p) => p !== "body")
    .map((p) => (typeof p === "number" ? `[${p}]` : `.${String(p)}`))
    .join("")
    .replace(/^\./, "");
  return path || null;
}

/**
 * Pull `{ field, code, message }` entries out of an error body. Accepts the
 * guardrails 400 list (`detail: [{field, code, message}]`), FastAPI's native 422
 * (`detail: [{loc, msg, type}]`) and the same lists nested under `message` by
 * older BFF builds.
 */
export function parseGuardrailFieldErrors(data: unknown): GuardrailFieldError[] {
  const body = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const list = [body.detail, body.message, body.errors].find(Array.isArray) as unknown[] | undefined;
  if (!list) return [];
  const out: GuardrailFieldError[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const e = raw as Record<string, unknown>;
    const message =
      typeof e.message === "string" ? e.message : typeof e.msg === "string" ? e.msg : undefined;
    if (!message) continue;
    const field = typeof e.field === "string" ? e.field : Array.isArray(e.loc) ? locToPath(e.loc) : null;
    const code = typeof e.code === "string" ? e.code : typeof e.type === "string" ? e.type : undefined;
    out.push({ field, code, message });
  }
  return out;
}

/** A readable one-liner for an error body — never "[object Object]". */
function errorText(data: unknown, fieldErrors: GuardrailFieldError[], fallback: string): string {
  if (fieldErrors.length === 1) return fieldErrors[0].message;
  if (fieldErrors.length > 1) return fieldErrors.map((e) => e.message).join(" · ");
  const body = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  for (const v of [body.detail, body.message]) {
    if (typeof v === "string" && v.trim()) return v;
  }
  return fallback;
}

async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const fieldErrors = parseGuardrailFieldErrors(data);
    const message = errorText(data, fieldErrors, `HTTP ${response.status} ${response.statusText}`);
    const error: ApiError = new Error(message);
    error.status = response.status;
    error.detail = message;
    error.fieldErrors = fieldErrors;
    guardrailsError("api", `HTTP ${response.status} ${response.url}`, fieldErrors.length ? fieldErrors : message);
    throw error;
  }
  return (await response.json()) as T;
}

export async function fetchGuardrailsHealth(): Promise<{
  enabled: boolean;
  status?: string;
  [key: string]: unknown;
}> {
  const response = await guardrailFetch(`${API_PREFIX}/health`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  return handleResponse<{ enabled: boolean; status?: string }>(response).catch(
    () => ({ enabled: false, status: "offline" }),
  );
}

export async function fetchGuardrailsCatalog(): Promise<GuardrailCatalog> {
  const response = await guardrailFetch(`${API_PREFIX}/checks`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  return handleResponse<GuardrailCatalog>(response).catch(() => ({
    enabled: false,
    engines: [],
  }));
}

export async function listGuardrailPolicies(): Promise<{
  profiles: { name: string; description?: string }[];
}> {
  const response = await guardrailFetch(`${API_PREFIX}/list`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  return handleResponse<{ profiles: { name: string; description?: string }[] }>(
    response,
  );
}

export async function getGuardrailPolicy(name: string): Promise<GuardrailPolicy> {
  const params = new URLSearchParams({ name });
  const response = await guardrailFetch(`${API_PREFIX}/getconfig?${params}`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  return handleResponse<GuardrailPolicy>(response);
}

export async function createGuardrailPolicy(
  policy: GuardrailPolicy,
): Promise<GuardrailPolicy> {
  const response = await guardrailFetch(`${API_PREFIX}/add`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(policy),
  });
  return handleResponse<GuardrailPolicy>(response);
}

export async function updateGuardrailPolicy(
  policy: GuardrailPolicy,
): Promise<GuardrailPolicy> {
  const response = await guardrailFetch(`${API_PREFIX}/update`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(policy),
  });
  return handleResponse<GuardrailPolicy>(response);
}

export async function deleteGuardrailPolicy(name: string): Promise<void> {
  const params = new URLSearchParams({ name });
  const response = await guardrailFetch(`${API_PREFIX}/delete?${params}`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  return handleResponse<void>(response);
}

export async function testGuardrailPolicy(payload: {
  policy: GuardrailPolicy | Record<string, unknown>;
  direction: "input" | "output";
  text: string;
}): Promise<{ results: TestResult[] }> {
  const response = await guardrailFetch(`${API_PREFIX}/test`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });
  return handleResponse<{ results: TestResult[] }>(response);
}

export async function listGuardrailEvents(
  params?: Record<string, string>,
): Promise<{ events: GuardrailEvent[]; total?: number; next_cursor?: string }> {
  const query = new URLSearchParams(params).toString();
  const eventsPath = query ? `${API_PREFIX}/events?${query}` : `${API_PREFIX}/events`;
  const response = await guardrailFetch(eventsPath, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  return handleResponse<{ events: GuardrailEvent[]; total?: number; next_cursor?: string }>(
    response,
  );
}

export async function listLlmConnectionProfiles(): Promise<{
  profiles: LlmConnectionProfile[];
}> {
  const response = await guardrailFetch(`/api/rbac/listConnectionProfiles?category=llm`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  return handleResponse<{ profiles: LlmConnectionProfile[] }>(response)
    .then((res) => {
      // Backend may return connection_profiles or items instead of profiles
      const raw = res as any;
      const list: LlmConnectionProfile[] =
        raw.profiles || raw.connection_profiles || raw.items || [];
      return {
        profiles: list.map((p: any) => ({
          ...p,
          name: p.profile_name || p.name || "unknown",
        })),
      };
    })
    .catch(() => ({ profiles: [] }));
}

// ---------------------------------------------------------------------------
// Audit events — facets for filter dropdowns
// ---------------------------------------------------------------------------
export async function fetchEventsFacets(): Promise<EventsFacets> {
  const response = await guardrailFetch(`${API_PREFIX}/events/facets`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  return handleResponse<EventsFacets>(response).catch(() => ({
    actions: [],
    enforcement_points: [],
    check_types: [],
    profile_names: [],
  }));
}

// ---------------------------------------------------------------------------
// Observability — Tempo / Loki deep-link templates
// ---------------------------------------------------------------------------
export async function fetchObservabilityConfig(): Promise<ObservabilityConfig> {
  const response = await guardrailFetch(`/api/config/observability`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  return handleResponse<ObservabilityConfig>(response).catch(() => ({
    available: false,
  }));
}

// ---------------------------------------------------------------------------
// Catalog admin — registry overlay
// ---------------------------------------------------------------------------
export async function fetchRegistry(): Promise<{ items: RegistryRow[] }> {
  const response = await guardrailFetch(`${API_PREFIX}/checks/registry`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  return handleResponse<{ items: RegistryRow[] }>(response);
}

export async function updateRegistryRow(row: RegistryRow): Promise<{ status: string; check_type: string }> {
  const response = await guardrailFetch(`${API_PREFIX}/checks/registry`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(row),
  });
  return handleResponse<{ status: string; check_type: string }>(response);
}

/** Sync result, normalised so the page never has to guess field names. */
export interface SyncSummary {
  /** Checks newly captured by this sync. */
  added: number;
  /** Checks the service reports in total, when known. */
  total: number | null;
  /** Check types found but still switched off (names, when the backend lists them). */
  waiting: string[];
  /** How many are waiting — may exceed `waiting.length` if only a count came back. */
  waitingCount: number;
}

function countOrList(v: unknown): { count: number; names: string[] } {
  if (Array.isArray(v)) {
    const names = v
      .map((x) => (typeof x === "string" ? x : (x as any)?.check_type))
      .filter((x): x is string => typeof x === "string");
    return { count: v.length, names };
  }
  return { count: typeof v === "number" ? v : 0, names: [] };
}

export function normalizeSyncResponse(raw: SyncResponse): SyncSummary {
  const added = countOrList(raw.added ?? raw.synced);
  const waiting = countOrList(raw.captured_not_offered);
  const total = typeof raw.total === "number" ? raw.total : typeof raw.total_engines === "number" ? raw.total_engines : null;
  return { added: added.count, total, waiting: waiting.names, waitingCount: waiting.count };
}

export async function syncRegistry(): Promise<SyncSummary> {
  const response = await guardrailFetch(`${API_PREFIX}/checks/sync`, {
    method: "POST",
    headers: { Accept: "application/json" },
  });
  const raw = await handleResponse<SyncResponse>(response);
  guardrailsLog("admin", "sync response", raw);
  return normalizeSyncResponse(raw);
}
