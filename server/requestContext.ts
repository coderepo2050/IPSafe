import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Per-request context carried through async route handlers via AsyncLocalStorage.
 *
 * The backend now enforces a session cookie on every route (deny-by-default RBAC
 * middleware). The browser sends its HttpOnly session cookie to this Express BFF
 * (same-origin), but the BFF's own server-side fetches to the backend would
 * otherwise drop it. We stash the incoming `Cookie` header here at the start of
 * each request so `backendFetch` can forward it on outbound backend calls
 * without touching all ~190 call sites.
 */
type RequestStore = {
  cookie?: string;
  /** Set when any backend call during this request returned 401 (session gone). */
  backendUnauthorized?: boolean;
};

const storage = new AsyncLocalStorage<RequestStore>();

/** Run `fn` with the given request context bound for its async lifetime. */
export function runWithRequestContext<T>(store: RequestStore, fn: () => T): T {
  return storage.run(store, fn);
}

/** The browser's Cookie header for the in-flight request, if any. */
export function getRequestCookie(): string | undefined {
  return storage.getStore()?.cookie;
}

/**
 * Record that a backend call returned 401 during this request. Some BFF routes
 * swallow backend errors into a 200 "fallback" body for resilience; this flag
 * lets the response layer (server/index.ts) override such a fallback with a real
 * 401 so the browser knows the session is gone and redirects to login.
 */
export function markBackendUnauthorized(): void {
  const store = storage.getStore();
  if (store) store.backendUnauthorized = true;
}

/** Whether any backend call in this request returned 401. */
export function wasBackendUnauthorized(): boolean {
  return storage.getStore()?.backendUnauthorized === true;
}
