/**
 * Port 8000 (Knowledge Base backend) calls made by the chat module.
 *
 * Two credentials, never mixed (CHAT_V1_REQUIREMENTS.md §10.3):
 *   - operator/admin CB cookie  → `backendFetch` (forwards the browser cookie)
 *       /rbac/me, /rbac/users, grants, /search-api/status, /search-api/{name}
 *   - role consumer token       → plain fetch, NO cookie
 *       /rbac/token, /api/{name}/search
 *
 * The search call must never carry the operator cookie: an admin CB session
 * ignores document security (finding F5), which would defeat `user_context`.
 */
import { fetch as cookieFetch } from "../backendFetch";
import { backendPool } from "../backendPool";
import { EXTERNAL_API_BASE_URL } from "../config";

const TIMEOUT_MS = 30_000;

/** Backend call without the browser cookie. */
const plainFetch = backendPool.fetch.bind(backendPool);

export class KbError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Pulls the human message out of a FastAPI error body. */
function errorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    const detail = b.detail ?? b.message ?? b.error;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      return detail.map((d: any) => d?.msg ?? JSON.stringify(d)).join("; ");
    }
  }
  if (typeof body === "string" && body.trim()) return body.trim().slice(0, 300);
  return fallback;
}

async function readBody(res: { text(): Promise<string> }): Promise<unknown> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function getWithCookie<T>(path: string): Promise<T> {
  const res = await cookieFetch(`${EXTERNAL_API_BASE_URL}${path}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await readBody(res);
  if (!res.ok) throw new KbError(res.status, errorMessage(body, `${path} failed (${res.status})`));
  return body as T;
}

// ─── Operator / admin cookie calls ──────────────────────────────────────────

export interface CbMe {
  username: string;
  role: string;
}

export function getMe(): Promise<CbMe> {
  return getWithCookie<CbMe>("/rbac/me");
}

export interface CbUser {
  user_id: string;
  username: string;
  role: string;
  is_active: boolean;
}

export async function listCbUsers(): Promise<CbUser[]> {
  const body = await getWithCookie<{ users?: CbUser[] } | CbUser[]>("/rbac/users");
  return Array.isArray(body) ? body : body.users ?? [];
}

/** Names of the search APIs this Consumer account is granted. */
export async function grantedApis(cbUserId: string): Promise<string[]> {
  const body = await getWithCookie<{ search_apis?: { search_api_name: string; granted: boolean }[] }>(
    `/search-api/consumer-grants/eligible?user_id=${encodeURIComponent(cbUserId)}`,
  );
  return (body.search_apis ?? []).filter((a) => a.granted).map((a) => a.search_api_name);
}

export interface ActiveApi {
  name: string;
  /** Path on port 8000, e.g. `/api/docsec_e2e/search`. */
  searchPath: string;
}

let activeCache: { at: number; apis: Map<string, ActiveApi> } | null = null;
const ACTIVE_TTL_MS = 60_000;

/** Active search APIs from /search-api/status, cached for a minute. */
export async function activeApis(force = false): Promise<Map<string, ActiveApi>> {
  if (!force && activeCache && Date.now() - activeCache.at < ACTIVE_TTL_MS) return activeCache.apis;
  const body = await getWithCookie<{ active_apis?: { name?: string; prefix?: string; endpoints?: string[] }[] }>(
    "/search-api/status",
  );
  const apis = new Map<string, ActiveApi>();
  for (const api of body.active_apis ?? []) {
    const name = String(api.name ?? "").trim();
    if (!name || apis.has(name)) continue;
    const endpoints = (api.endpoints ?? []).filter(
      (e): e is string => typeof e === "string" && e.startsWith("/"),
    );
    const searchPath =
      endpoints.find((e) => e.endsWith("/search")) ?? `/api/${encodeURIComponent(name)}/search`;
    apis.set(name, { name, searchPath });
  }
  activeCache = { at: Date.now(), apis };
  return apis;
}

/** `document_security_enforced` from the API's config (F14). */
export async function isApiSecured(name: string): Promise<boolean> {
  const body = await getWithCookie<Record<string, any>>(`/search-api/${encodeURIComponent(name)}`);
  const cfg = body?.config ?? body;
  return Boolean(cfg?.document_security_enforced ?? body?.document_security_enforced);
}

// ─── Consumer-token calls (no cookie) ───────────────────────────────────────

export interface ConsumerToken {
  accessToken: string;
  expiresInSec: number;
}

/** POST /rbac/token (form: username, password) → bearer token (F8). */
export async function exchangeToken(username: string, password: string): Promise<ConsumerToken> {
  const res = await plainFetch(`${EXTERNAL_API_BASE_URL}/rbac/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ username, password }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = (await readBody(res)) as Record<string, any>;
  if (!res.ok || typeof body?.access_token !== "string") {
    // A rejected role credential is NOT a CB session loss — never surface it as
    // 401 (the browser would log the operator out). 400 = bad credential, 502 = backend.
    const status = res.status === 401 || res.status === 403 || res.status === 422 ? 400 : 502;
    throw new KbError(status, `Role sign-in failed: ${errorMessage(body, `token request returned ${res.status}`)}`);
  }
  return { accessToken: body.access_token, expiresInSec: Number(body.expires_in) || 3600 };
}

export interface SearchResponse {
  status: number;
  statusText: string;
  ok: boolean;
  data: unknown;
}

export async function searchWithToken(
  searchPath: string,
  token: string,
  payload: Record<string, unknown>,
): Promise<SearchResponse> {
  const res = await plainFetch(`${EXTERNAL_API_BASE_URL}${searchPath}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(60_000),
  });
  return { status: res.status, statusText: res.statusText, ok: res.ok, data: await readBody(res) };
}

/**
 * Basic mode only (CHAT_ACCESS_MODE=basic): search under the operator's own CB
 * login, exactly as the pre-V1 Knowledge Assistant did through /api/test-api/call.
 * Document security then follows that CB account, not a demo user. Secured mode
 * never calls this — it uses searchWithToken.
 */
export async function searchWithCookie(
  searchPath: string,
  payload: Record<string, unknown>,
): Promise<SearchResponse> {
  const res = await cookieFetch(`${EXTERNAL_API_BASE_URL}${searchPath}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(60_000),
  });
  return { status: res.status, statusText: res.statusText, ok: res.ok, data: await readBody(res) };
}

export { errorMessage as kbErrorMessage };
