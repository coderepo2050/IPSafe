import { isProfileValidationError } from '@/lib/profileErrors';

/**
 * The backend's own words for a failed classification call (CLF-66, CLF-79).
 *
 * The classification routes answer `{detail: "<reason>"}` (our validation, e.g.
 * "taxonomy must declare at least one label") or FastAPI's `{detail: [{msg}]}`.
 * The BFF adds a generic `message` ("External API error: 422 …") next to it,
 * which `parseFieldErrors` would pick first — so read `detail` directly.
 */
export function backendErrorMessage(error: unknown, fallback = 'Request failed'): string {
  if (isProfileValidationError(error)) {
    const body = error.body as Record<string, unknown> | string | null;
    if (body && typeof body === 'object') {
      const detail = body.detail;
      if (typeof detail === 'string' && detail.trim()) return detail;
      if (Array.isArray(detail)) {
        const msgs = detail
          .map((d) => (d && typeof d === 'object' ? (d as Record<string, unknown>).msg : undefined))
          .filter((m): m is string => typeof m === 'string');
        if (msgs.length) return msgs.join('; ');
      }
      if (typeof body.details === 'string' && body.details.trim()) return body.details;
    }
    if (typeof body === 'string' && body.trim()) return body;
    return error.message || fallback;
  }
  if (error instanceof Error) return error.message || fallback;
  return fallback;
}

/** HTTP status of a failed call, when known. */
export function errorStatus(error: unknown): number | undefined {
  return isProfileValidationError(error) ? error.status : undefined;
}
