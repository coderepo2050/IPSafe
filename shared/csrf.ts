/**
 * CSRF custom-request-header contract shared by the browser and the BFF
 * (SAST-FE-18, CWE-352).
 *
 * The browser's global fetch wrapper (client/src/lib/authFetchInterceptor.ts)
 * adds this header to every same-origin state-changing call to /api/* and
 * /backend/*. The BFF (server/csrf.ts) refuses cookie-authenticated
 * POST/PUT/PATCH/DELETE requests that arrive without it. A cross-site page cannot
 * set a custom header without a CORS preflight, and the BFF answers no
 * preflight, so a forged request never carries it.
 */
export const CSRF_HEADER = "X-Requested-With";
export const CSRF_HEADER_VALUE = "XMLHttpRequest";

export const CSRF_SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

/** Paths whose state-changing calls must carry the header. */
export function isCsrfProtectedPath(pathname: string): boolean {
  return (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/backend" ||
    pathname.startsWith("/backend/") ||
    ["/evaluation/", "/test-files/", "/profiles/", "/rbac/authorize/"].some((p) => pathname.startsWith(p))
  );
}
