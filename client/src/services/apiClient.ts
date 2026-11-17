// Base fetch wrapper for all RBAC / user-management calls.
//
// Every authenticated call goes through the same-origin Express proxy at
// /backend/* — the session HttpOnly cookie is attached automatically by the
// browser (credentials: "include"), so the UI never stores or sends tokens.
//
// Global behaviour (per the API contract):
//   401 → session missing/expired/revoked. Dispatch `auth:unauthorized` so the
//         app can stash unsaved work + redirect to /login, then throw.
//   403 → authenticated but lacks permission. Throw an ApiError; the caller
//         shows a "no permission" state and does NOT redirect to login.
//   4xx → surface backend `detail` verbatim via ApiError.detail.

import { authLog } from "@/lib/authLog";

export const API_BASE = "/backend";

export class ApiError extends Error {
  status: number;
  detail: string;
  /** True when a 403 was a consent block rather than a permission denial. */
  consentRequired: boolean;

  constructor(status: number, detail: string, consentRequired = false) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.consentRequired = consentRequired;
  }
}

/** Custom event dispatched on any 401 so global listeners can force-logout. */
export const AUTH_UNAUTHORIZED_EVENT = "auth:unauthorized";

/**
 * Dispatched when the backend refuses a call because consent is not accepted.
 * The backend answers `403 {"detail":"consent_required","consent_required":true}`
 * on every protected route, so this is distinct from an ordinary permission
 * denial and must open the consent screen instead of the no-permission state.
 */
export const CONSENT_REQUIRED_EVENT = "auth:consent-required";

async function readDetail(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json();
    if (body && typeof body.detail === "string") return body.detail;
    // FastAPI validation errors (422) send `detail` as an array of issues.
    // Join their messages so the caller shows something the user can act on
    // rather than a bare status code.
    if (Array.isArray(body?.detail)) {
      const messages = body.detail
        .map((issue: { msg?: string }) => issue?.msg)
        .filter((msg: unknown): msg is string => typeof msg === "string");
      if (messages.length) return messages.join(". ");
    }
    if (body && typeof body.message === "string") return body.message;
  } catch {
    /* non-JSON body */
  }
  return fallback;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: "include",
    headers: { ...(options.headers || {}) },
  });

  if (response.status === 401) {
    window.dispatchEvent(new CustomEvent(AUTH_UNAUTHORIZED_EVENT));
    throw new ApiError(401, "Unauthorized");
  }

  if (response.status === 403) {
    const detail = await readDetail(response, "");
    if (detail === "consent_required") {
      authLog.warn("gate", "403 consent_required", { path });
      window.dispatchEvent(new CustomEvent(CONSENT_REQUIRED_EVENT));
      throw new ApiError(403, "consent_required", true);
    }
    throw new ApiError(
      403,
      detail || "You do not have permission to perform this action.",
    );
  }

  if (response.status === 429) {
    throw new ApiError(429, "Too many attempts. Please try again shortly.");
  }

  if (!response.ok) {
    const detail = await readDetail(
      response,
      `Request failed with status ${response.status}`,
    );
    throw new ApiError(response.status, detail);
  }

  // 204 / empty body guard
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}
