import { AUTH_UNAUTHORIZED_EVENT, CONSENT_REQUIRED_EVENT } from "@/services/apiClient";
import { CSRF_HEADER, CSRF_HEADER_VALUE, CSRF_SAFE_METHODS, isCsrfProtectedPath } from "@shared/csrf";

/**
 * Global 401 catch-all.
 *
 * The app makes backend calls from many places — React Query, the typed RBAC
 * services, and assorted raw `fetch()` calls in feature pages. To satisfy the
 * requirement that *any* 401 forces a re-login, we wrap `window.fetch` once and
 * dispatch `auth:unauthorized` whenever a same-origin API call comes back 401.
 * `SessionExpiredRedirectHandler` listens for that event and redirects.
 *
 * Excluded: the login endpoint itself (a 401 there means bad credentials, shown
 * inline on the login form — not a session expiry).
 */

const LOGIN_PATH = "/backend/rbac/login";
/** Screens reachable without a session — a 401 there is not a session expiry. */
const UNAUTHENTICATED_ROUTES = ["/login", "/forgot-password"];

function isApiPath(pathname: string): boolean {
  return pathname.startsWith("/api/") || pathname.startsWith("/backend/");
}

function pathnameOf(input: RequestInfo | URL): string | null {
  try {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    // Resolve against the current origin so relative URLs work.
    return new URL(url, window.location.origin).pathname;
  } catch {
    return null;
  }
}

/**
 * SAST-FE-18 (CWE-352): same-origin POST/PUT/PATCH/DELETE calls to the BFF carry
 * the anti-forgery header that server/csrf.ts requires. Cross-origin calls are
 * left untouched, so the header never leaks to third parties.
 */
export function withCsrfHeader(input: RequestInfo | URL, init?: RequestInit): RequestInit | undefined {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (CSRF_SAFE_METHODS.has(method)) return init;

  let url: URL;
  try {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    url = new URL(raw, window.location.origin);
  } catch {
    return init;
  }
  if (url.origin !== window.location.origin || !isCsrfProtectedPath(url.pathname)) return init;

  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  headers.set(CSRF_HEADER, CSRF_HEADER_VALUE);
  return { ...init, headers };
}

let installed = false;

export function installAuthFetchInterceptor(): void {
  if (installed || typeof window === "undefined" || !window.fetch) return;
  installed = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await originalFetch(input as RequestInfo, withCsrfHeader(input, init));

    if (response.status === 401) {
      const pathname = pathnameOf(input);
      if (
        pathname &&
        isApiPath(pathname) &&
        pathname !== LOGIN_PATH &&
        !UNAUTHENTICATED_ROUTES.includes(window.location.pathname)
      ) {
        window.dispatchEvent(new CustomEvent(AUTH_UNAUTHORIZED_EVENT));
      }
    }

    // A consent block is a 403, but it must open the consent screen rather than
    // the no-permission state. Read it from a clone so the caller still gets an
    // unconsumed body.
    if (response.status === 403) {
      const pathname = pathnameOf(input);
      if (pathname && isApiPath(pathname)) {
        try {
          const body = await response.clone().json();
          if (body?.detail === "consent_required" || body?.consent_required === true) {
            window.dispatchEvent(new CustomEvent(CONSENT_REQUIRED_EVENT));
          }
        } catch {
          /* non-JSON 403 — an ordinary permission denial */
        }
      }
    }

    return response;
  };
}
