/**
 * Save-error state for a profile form (FE-1), shared by every profile page.
 *
 * Each page used to need the same six lines: hold the errors, clear them before
 * a new attempt, fill them from a failed response, clear them on success and
 * when a different profile is opened. This puts that in one place so the pages
 * do not grow another copy each.
 *
 * The frontend enforces nothing here — it only carries the backend's messages to
 * the inputs they name.
 */

import { useCallback, useState } from 'react';
import {
  distributeErrors,
  parseFieldErrors,
  EMPTY_DISTRIBUTED_ERRORS,
  type DistributedErrors,
  type ProfileFieldError,
} from '@/lib/profileErrors';

export interface ProfileSaveErrors {
  /** Errors bucketed per field path, plus the form-level banner list. */
  errors: DistributedErrors;
  /** Drop everything — call before a new save attempt and when opening a profile. */
  clear: () => void;
  /**
   * Read a failed `Response` and store whatever field errors it carried.
   * Returns the single sentence to show in a toast, so the caller does not have
   * to compose one. Never throws.
   */
  captureFromResponse: (response: Response, fallbackMessage: string) => Promise<string>;
  /** Store an already-parsed error list (e.g. from a dry-run call). */
  set: (fieldErrors: ProfileFieldError[]) => void;
}

export function useProfileSaveErrors(): ProfileSaveErrors {
  const [errors, setErrors] = useState<DistributedErrors>(EMPTY_DISTRIBUTED_ERRORS);

  const clear = useCallback(() => setErrors(EMPTY_DISTRIBUTED_ERRORS), []);

  const set = useCallback((fieldErrors: ProfileFieldError[]) => {
    setErrors(distributeErrors(fieldErrors));
  }, []);

  const captureFromResponse = useCallback(
    async (response: Response, fallbackMessage: string): Promise<string> => {
      let body: unknown = null;
      try {
        const text = await response.text();
        if (text) {
          try {
            body = JSON.parse(text);
          } catch {
            body = text;
          }
        }
      } catch {
        body = null;
      }

      const fieldErrors = parseFieldErrors(body);
      setErrors(distributeErrors(fieldErrors));

      if (fieldErrors.length === 1) return fieldErrors[0].message;
      if (fieldErrors.length > 1) {
        return `${fieldErrors.length} fields need attention — see the highlighted inputs.`;
      }
      return fallbackMessage;
    },
    [],
  );

  return { errors, clear, captureFromResponse, set };
}
