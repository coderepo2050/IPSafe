/**
 * Password and username rules for the login module.
 *
 * The minimum is mirrored from the backend schemas:
 * `ChangeOwnPasswordRequest.new_password` and `ResetPasswordRequest.new_password`
 * both declare `minLength: 12`, and the server answers 422 below it. Validating
 * client-side first turns that into an inline message instead of a round-trip.
 *
 * The maximum is a client-side decision. Probed against the live backend on
 * 27 August 2026: it declares no `maxLength` on password fields and does **not**
 * truncate long values — an 83-character password authenticated in full while
 * its first 72 characters were rejected, so there is no bcrypt-style truncation
 * to design around. 128 is therefore a product cap, not a server limit: it is
 * far above anything a person or password manager produces, and it stops a
 * pathological paste from being sent at all.
 *
 * Enforced by `maxLength` on the inputs, so the browser refuses the keystroke
 * and truncates pasted text natively — which also covers IME input and
 * drag-and-drop, none of which a keydown handler would catch.
 */
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

/** `username` is `maxLength: 255` in the backend schema. */
export const MAX_USERNAME_LENGTH = 255;

/**
 * Returns a message describing why the password is unacceptable, or `null` when
 * it satisfies the policy.
 */
export function describePasswordProblem(password: string): string | null {
  if (!password) return "Enter a new password.";
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `The new password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  // Reachable by paste or autofill even though typing is capped by `maxLength`.
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `The new password must be at most ${MAX_PASSWORD_LENGTH} characters.`;
  }
  return null;
}
