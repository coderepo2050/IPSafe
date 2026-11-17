/**
 * Live dry-run validation for the Search API form.
 *
 * `POST /search-api/validate` runs exactly the checks `create` runs, without
 * persisting — so anything it says is guaranteed to be what save would say. That is
 * why the frontend can carry no validation rules of its own: it asks.
 *
 * Fired on a debounce while editing, and again on submit. Results are routed to
 * fields by `payload_path` (see lib/searchFormErrors.ts).
 *
 * Two behaviours worth knowing:
 *   - Responses are sequence-guarded, so a slow early request cannot overwrite the
 *     answer to a later edit.
 *   - A transport failure (backend down) clears errors rather than inventing them.
 *     A network problem is not a validation result.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { assemblePayload } from '@/lib/payloadPath';
import {
  distributeSearchErrors,
  NO_SEARCH_ERRORS,
  type SearchErrors,
} from '@/lib/searchFormErrors';
import { SearchApiError, validateSearchApi } from '@/services/searchApiService';
import { tracePayloadAssembled, traceValidation } from '@/lib/searchFormTrace';
import type { SearchFormSchema, SearchFormValues } from '@/types/searchFormSchema';

const DEBOUNCE_MS = 600;

export interface UseSearchValidationResult {
  errors: SearchErrors;
  isValidating: boolean;
  /** Ask for a dry-run now (debounced). Safe to call on every keystroke. */
  revalidate: () => void;
  /** Run immediately and resolve with the result — used just before submit. */
  validateNow: () => Promise<SearchErrors>;
  /** Merge errors from a failed save into the displayed set. */
  setErrors: (errors: SearchErrors) => void;
  clearErrors: () => void;
}

export function useSearchValidation(
  schema: SearchFormSchema | null,
  values: SearchFormValues,
  /** Edit mode: the API being updated, so its own name is not "already taken". */
  editingName?: string | null,
): UseSearchValidationResult {
  const [errors, setErrors] = useState<SearchErrors>(NO_SEARCH_ERRORS);
  const [isValidating, setIsValidating] = useState(false);

  const timerRef = useRef<number | null>(null);
  const sequenceRef = useRef(0);

  // Kept in refs so `revalidate` stays stable and does not re-trigger effects.
  const schemaRef = useRef(schema);
  const valuesRef = useRef(values);
  schemaRef.current = schema;
  valuesRef.current = values;

  const run = useCallback(async (): Promise<SearchErrors> => {
    const currentSchema = schemaRef.current;
    if (!currentSchema) return NO_SEARCH_ERRORS;

    const sequence = (sequenceRef.current += 1);
    const payload = assemblePayload(currentSchema, valuesRef.current);

    // Nothing identifies the config yet — validating would only report the
    // required fields the user is still filling in.
    if (!payload.name) {
      setErrors(NO_SEARCH_ERRORS);
      return NO_SEARCH_ERRORS;
    }

    setIsValidating(true);
    tracePayloadAssembled(currentSchema, valuesRef.current, payload, 'validate');
    try {
      await validateSearchApi(payload);
      if (sequence !== sequenceRef.current) return NO_SEARCH_ERRORS;
      traceValidation(NO_SEARCH_ERRORS, 'dry-run');
      setErrors(NO_SEARCH_ERRORS);
      return NO_SEARCH_ERRORS;
    } catch (error) {
      if (sequence !== sequenceRef.current) return NO_SEARCH_ERRORS;

      if (error instanceof SearchApiError) {
        const distributed = distributeSearchErrors(error.body, currentSchema);
        // In edit mode the API's own name is not a conflict.
        const filtered = editingName
          ? dropSelfNameTaken(distributed, editingName)
          : distributed;
        traceValidation(filtered, 'dry-run');
        setErrors(filtered);
        return filtered;
      }

      // Transport failure — say nothing rather than something wrong.
      setErrors(NO_SEARCH_ERRORS);
      return NO_SEARCH_ERRORS;
    } finally {
      if (sequence === sequenceRef.current) setIsValidating(false);
    }
  }, [editingName]);

  const revalidate = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => void run(), DEBOUNCE_MS);
  }, [run]);

  const validateNow = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    return run();
  }, [run]);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    [],
  );

  return {
    errors,
    isValidating,
    revalidate,
    validateNow,
    setErrors,
    clearErrors: useCallback(() => setErrors(NO_SEARCH_ERRORS), []),
  };
}

/** Editing an API must not report its own name as taken. */
function dropSelfNameTaken(errors: SearchErrors, editingName: string): SearchErrors {
  const byFieldKey: SearchErrors['byFieldKey'] = {};
  let remaining = 0;

  for (const [key, list] of Object.entries(errors.byFieldKey)) {
    const kept = list.filter(
      (error) => !(error.code === 'name_taken' && error.message.includes(editingName)),
    );
    if (kept.length > 0) {
      byFieldKey[key] = kept;
      remaining += kept.length;
    }
  }

  return {
    byFieldKey,
    formLevel: errors.formLevel,
    isEmpty: remaining === 0 && errors.formLevel.length === 0,
  };
}
