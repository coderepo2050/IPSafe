/**
 * Validation-error routing for the headless Search API form.
 *
 * THE ONE THING TO KNOW
 * The backend addresses errors by **payload path**, not by field key:
 *
 *   {"detail": {"status": "error", "errors": [
 *     {"field": "top_k",          "code": "out_of_range",  "message": "top_k must be between 1 and 100",
 *      "allowed": {"min": 1, "max": 100}},
 *     {"field": "retrieval_mode", "code": "invalid_option", "message": "'nope' is not an allowed option…",
 *      "allowed": ["semantic","keyword","hybrid"]}
 *   ]}}
 *
 * …while the form is keyed by `SearchField.key` (`retrieval.top_k`). This module
 * is the translation layer, and the only place that knows the two differ.
 *
 * (Shape verified against the live backend on 2026-08-04 — see the implementation
 * log for the exact probes.)
 *
 * The frontend never composes validation wording. `message` is rendered verbatim;
 * `code` is used only to decide styling, and `allowed` only as a hint beside it.
 */

import {
  parseFieldErrors,
  type ProfileFieldError,
} from '@/lib/profileErrors';
import { indexFieldsByPayloadPath, normalizePath } from '@/lib/payloadPath';
import type { SearchFormSchema } from '@/types/searchFormSchema';

/** One validation failure, already routed to the field key that owns it. */
export interface SearchFieldError extends ProfileFieldError {
  /** The schema field key this belongs to, or `null` for form-level. */
  fieldKey: string | null;
}

/** Errors bucketed for rendering. */
export interface SearchErrors {
  /** Keyed by `SearchField.key`. */
  byFieldKey: Record<string, SearchFieldError[]>;
  /** Errors the backend did not attach to any field we render. */
  formLevel: SearchFieldError[];
  /** True when there is nothing to show. */
  isEmpty: boolean;
}

export const NO_SEARCH_ERRORS: SearchErrors = {
  byFieldKey: {},
  formLevel: [],
  isEmpty: true,
};

/**
 * Parse a 422 body and route each error to its field.
 *
 * An error whose payload path matches no rendered field becomes form-level rather
 * than being dropped — a message the user cannot see is worse than one in the
 * wrong place, and it makes backend/frontend schema drift visible immediately.
 */
export function distributeSearchErrors(
  body: unknown,
  schema: SearchFormSchema | null,
): SearchErrors {
  const parsed = parseFieldErrors(body);
  if (parsed.length === 0) return NO_SEARCH_ERRORS;

  const byPath = schema ? indexFieldsByPayloadPath(schema) : {};
  const byFieldKey: Record<string, SearchFieldError[]> = {};
  const formLevel: SearchFieldError[] = [];

  for (const error of parsed) {
    const path = error.field ? normalizePath(error.field) : null;
    const field = path ? byPath[path] : undefined;

    if (field) {
      const routed: SearchFieldError = { ...error, fieldKey: field.key };
      (byFieldKey[field.key] ||= []).push(routed);
    } else {
      formLevel.push({ ...error, fieldKey: null });
    }
  }

  return {
    byFieldKey,
    formLevel,
    isEmpty: formLevel.length === 0 && Object.keys(byFieldKey).length === 0,
  };
}

/** The errors for one field, or an empty list. */
export function errorsFor(errors: SearchErrors, fieldKey: string): SearchFieldError[] {
  return errors.byFieldKey[fieldKey] ?? [];
}

/** How many errors a section currently owns — drives the header badge. */
export function countSectionErrors(
  errors: SearchErrors,
  fieldKeysInSection: string[],
): number {
  return fieldKeysInSection.reduce(
    (total, key) => total + (errors.byFieldKey[key]?.length ?? 0),
    0,
  );
}

/** The field key that should receive focus after a failed submit. */
export function firstErrorFieldKey(
  errors: SearchErrors,
  schema: SearchFormSchema | null,
): string | null {
  if (!schema) return Object.keys(errors.byFieldKey)[0] ?? null;
  // Follow schema order so focus lands on the topmost problem, not the first one
  // the backend happened to list.
  const found = schema.fields.find((f) => errors.byFieldKey[f.key]?.length);
  return found?.key ?? null;
}

/**
 * Render `allowed` as a short hint. Presentation only.
 * `{min,max}` → "allowed: 1–100"; a list → "allowed: semantic, keyword, hybrid".
 */
export function describeAllowed(allowed: unknown): string | null {
  if (allowed == null) return null;

  if (Array.isArray(allowed)) {
    return allowed.length ? `Allowed: ${allowed.join(', ')}` : null;
  }

  if (typeof allowed === 'object') {
    const a = allowed as Record<string, unknown>;
    if (typeof a.min === 'number' && typeof a.max === 'number') {
      return `Allowed: ${a.min}–${a.max}`;
    }
    if (typeof a.pattern === 'string') return `Pattern: ${a.pattern}`;
    if (typeof a.max_length === 'number') return `Max length: ${a.max_length}`;
  }

  return null;
}

/** The single sentence for a failure toast. Uses the backend's own wording. */
export function summarizeSearchErrors(errors: SearchErrors, fallback: string): string {
  const all = [...errors.formLevel, ...Object.values(errors.byFieldKey).flat()];
  if (all.length === 0) return fallback;
  if (all.length === 1) return all[0].message;
  return `${all.length} fields need attention — see the highlighted inputs.`;
}
