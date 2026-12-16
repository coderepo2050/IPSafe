import {
  Headers,
  type RequestInfo,
  type RequestInit,
  type Response,
} from "undici";
import { backendPool } from "./backendPool";
import {
  EXTERNAL_API_BASE_URLS,
  EVALUATION_API_BASE_URL,
  RTG_API_BASE_URL,
  TEMPLATE_API_BASE_URL,
  GUARDRAIL_API_BASE_URL,
} from "./config";
import { getRequestCookie, markBackendUnauthorized } from "./requestContext";

/**
 * Drop-in replacement for undici's `fetch` used by the BFF route handlers.
 *
 * It forwards the in-flight browser request's session cookie on outbound calls
 * to the backend, so the backend's RBAC middleware sees an authenticated
 * session. The cookie is attached ONLY for requests targeting a known backend
 * origin — never to file shares or other hosts — so the session token can't
 * leak off-platform. Calls to the main backend go to whichever configured host is
 * available (server/backendPool.ts). Otherwise identical to undici `fetch`.
 */

function originOf(url?: string): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

const BACKEND_ORIGINS = new Set(
  [
    ...EXTERNAL_API_BASE_URLS,
    EVALUATION_API_BASE_URL,
    RTG_API_BASE_URL,
    TEMPLATE_API_BASE_URL,
    GUARDRAIL_API_BASE_URL,
  ]
    .map(originOf)
    .filter((o): o is string => o !== null),
);

function targetsBackend(input: RequestInfo): boolean {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : (input as { url?: string }).url;
  const origin = originOf(url);
  return origin !== null && BACKEND_ORIGINS.has(origin);
}

export async function fetch(
  input: RequestInfo,
  init: RequestInit = {},
): Promise<Response> {
  const toBackend = targetsBackend(input);
  const cookie = getRequestCookie();
  if (cookie && toBackend) {
    const headers = new Headers(init.headers);
    // Don't clobber an explicitly-set cookie (none of the call sites do today).
    if (!headers.has("cookie")) headers.set("cookie", cookie);
    init = { ...init, headers };
  }
  const response = await backendPool.fetch(input, init);
  // Flag session loss so the response layer can surface a real 401 even when a
  // route would otherwise swallow it into a 200 fallback.
  if (toBackend && response.status === 401) {
    markBackendUnauthorized();
  }
  return response;
}
