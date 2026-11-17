/**
 * Structured validation-error plumbing for headless profile forms (FE-1).
 *
 * The backend owns every validation rule. On a failed save / update / dry-run it
 * answers HTTP 422 with a field-addressed body:
 *
 *   {
 *     "status": "error",
 *     "errors": [
 *       { "field": "vectordatabasetable", "code": "invalid_naming", "message": "..." },
 *       { "field": "Filters.PII",         "code": "invalid_type",  "message": "..." },
 *       { "field": null,                  "code": "cross_field",   "message": "..." }
 *     ]
 *   }
 *
 * This module turns that body into a typed error and distributes each entry to
 * the input it belongs to. The frontend NEVER writes validation wording of its
 * own — `message` is rendered verbatim. `code` is available only for optional
 * styling / icon choice.
 *
 * See: FixSummary/requirements/profile pages/headless-profile-FRONTEND-only.md §2.4
 */

/** A single field-addressed validation failure from the backend. */
export interface ProfileFieldError {
  /**
   * Exact schema field key. `field.subkey` addresses a container's sub-field.
   * `null` (or omitted) means the error belongs to the whole form.
   */
  field: string | null;
  /** Stable machine code — styling only, never used to compose wording. */
  code?: string;
  /** Human sentence. Shown verbatim. */
  message: string;
  /**
   * What the backend would have accepted (`{pattern}`, `{min,max}`, or an option
   * list). Presentation only — shown beside the message as a hint. The frontend
   * still never enforces it.
   */
  allowed?: unknown;
}

/** Errors bucketed for rendering: per-field slots plus a form-level banner. */
export interface DistributedErrors {
  /** Keyed by the exact `field` string the backend sent (including `a.b` paths). */
  byField: Record<string, ProfileFieldError[]>;
  /** Entries with `field: null` — rendered as a form-level banner. */
  formLevel: ProfileFieldError[];
}

/**
 * Shared "no errors" value so consumers can default a prop without allocating a
 * new object on every render (which would defeat memoisation downstream).
 */
export const EMPTY_DISTRIBUTED_ERRORS: DistributedErrors = {
  byField: {},
  formLevel: [],
};

/**
 * Error thrown by `handleApiResponse` when the backend rejects a request.
 *
 * Always carries the HTTP status and whatever body came back, so callers can
 * render the real reason instead of a generic "API Error: 422". When the body
 * matches the structured contract above, `fieldErrors` is populated.
 */
export class ProfileValidationError extends Error {
  readonly status: number;
  readonly fieldErrors: ProfileFieldError[];
  /** Raw parsed body (or the raw text when the body was not JSON). */
  readonly body: unknown;

  constructor(
    message: string,
    status: number,
    fieldErrors: ProfileFieldError[],
    body: unknown,
  ) {
    super(message);
    this.name = 'ProfileValidationError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.body = body;
    // Required so `instanceof` works after TypeScript's ES5 class downlevelling.
    Object.setPrototypeOf(this, ProfileValidationError.prototype);
  }

  /** True when the backend sent at least one field-addressed error. */
  get hasFieldErrors(): boolean {
    return this.fieldErrors.length > 0;
  }

  /** Errors bucketed into per-field slots + a form-level banner. */
  distribute(): DistributedErrors {
    return distributeErrors(this.fieldErrors);
  }
}

/** Narrowing helper — avoids `instanceof` checks scattered through pages. */
export function isProfileValidationError(e: unknown): e is ProfileValidationError {
  return e instanceof ProfileValidationError;
}

/**
 * Parse a response body into field errors.
 *
 * Accepts the frozen contract (`{status, errors:[…]}`) and degrades gracefully
 * for the shapes the backend still emits elsewhere:
 *   - FastAPI's native 422: `{detail: [{loc: [...], msg, type}]}`
 *   - the legacy proxy shape: `{status:"error", message:"…"}`
 *   - a bare `{detail: "…"}` string
 *
 * Returns `[]` when nothing recognisable is present — the caller then falls back
 * to a status-line message.
 */
export function parseFieldErrors(body: unknown): ProfileFieldError[] {
  if (!body || typeof body !== 'object') return [];
  let obj = body as Record<string, unknown>;

  // ── Envelope: { detail: {status, errors:[…]} } ──
  // FastAPI's HTTPException wraps whatever the route raised inside `detail`, so
  // the Search API's 422s arrive one level deeper than the profile APIs'. Unwrap
  // it and fall through to the same parsers.
  if (
    obj.detail &&
    typeof obj.detail === 'object' &&
    !Array.isArray(obj.detail) &&
    Array.isArray((obj.detail as Record<string, unknown>).errors)
  ) {
    obj = obj.detail as Record<string, unknown>;
  }

  // ── Contract shape: { status: "error", errors: [{field, code, message}] } ──
  if (Array.isArray(obj.errors)) {
    const parsed: ProfileFieldError[] = [];
    for (const raw of obj.errors) {
      if (!raw || typeof raw !== 'object') continue;
      const e = raw as Record<string, unknown>;
      const message = typeof e.message === 'string' ? e.message : undefined;
      if (!message) continue;
      parsed.push({
        field: typeof e.field === 'string' && e.field !== '' ? e.field : null,
        code: typeof e.code === 'string' ? e.code : undefined,
        message,
        allowed: e.allowed,
      });
    }
    if (parsed.length > 0) return parsed;
  }

  // ── FastAPI native 422: { detail: [{loc, msg, type}] } ──
  if (Array.isArray(obj.detail)) {
    const parsed: ProfileFieldError[] = [];
    for (const raw of obj.detail) {
      if (!raw || typeof raw !== 'object') continue;
      const d = raw as Record<string, unknown>;
      const message = typeof d.msg === 'string' ? d.msg : undefined;
      if (!message) continue;
      // `loc` is like ["body", "config", "ChunkSize"] — drop the envelope prefix.
      const loc = Array.isArray(d.loc) ? d.loc : [];
      const path = loc
        .filter((p): p is string => typeof p === 'string')
        .filter((p) => p !== 'body' && p !== 'query' && p !== 'config');
      parsed.push({
        field: path.length > 0 ? path.join('.') : null,
        code: typeof d.type === 'string' ? d.type : undefined,
        message,
      });
    }
    if (parsed.length > 0) return parsed;
  }

  // ── Single-message shapes → one form-level error ──
  const single =
    typeof obj.message === 'string'
      ? obj.message
      : typeof obj.detail === 'string'
        ? obj.detail
        : undefined;
  if (single) return [{ field: null, message: single }];

  return [];
}

/**
 * Bucket a flat error list into per-field slots + a form-level banner.
 *
 * Container sub-fields keep their dotted path as-is (`Filters.PII`), so a
 * sub-form renders them by looking up the same composed key it renders under.
 */
export function distributeErrors(errors: ProfileFieldError[]): DistributedErrors {
  const byField: Record<string, ProfileFieldError[]> = {};
  const formLevel: ProfileFieldError[] = [];

  for (const err of errors) {
    if (err.field == null) {
      formLevel.push(err);
      continue;
    }
    (byField[err.field] ||= []).push(err);
  }

  return { byField, formLevel };
}

/**
 * Look up the errors for one field, tolerating the backend addressing a field by
 * a different casing than the schema key (the "alias soup" the backend is
 * consolidating — see R6). Exact match always wins.
 */
export function errorsForField(
  distributed: DistributedErrors,
  fieldKey: string,
): ProfileFieldError[] {
  const exact = distributed.byField[fieldKey];
  if (exact) return exact;

  const lowered = fieldKey.toLowerCase();
  for (const [key, errs] of Object.entries(distributed.byField)) {
    if (key.toLowerCase() === lowered) return errs;
  }
  return [];
}

/**
 * Build the single sentence to show in a toast when a save fails.
 * Uses the backend's own wording; never invents copy.
 */
export function summarizeErrors(error: unknown, fallback: string): string {
  if (isProfileValidationError(error)) {
    if (error.fieldErrors.length === 1) return error.fieldErrors[0].message;
    if (error.fieldErrors.length > 1) {
      return `${error.fieldErrors.length} fields need attention — see the highlighted inputs.`;
    }
    return error.message || fallback;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
