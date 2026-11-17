/**
 * Privacy / consent feature switches.
 *
 * These exist so the consent journey can be taken out of the user's path
 * without deleting it. Nothing below removes code — flip a flag back to `true`
 * and the previous behaviour returns exactly as it was.
 */

/**
 * Whether the Data Subject Consent form is part of the user journey.
 *
 * Turned off following the audit review (2026-09-03): the consent declaration
 * and its tick-boxes are no longer offered, and the Privacy Notice acceptance
 * is the only thing the user is asked to do.
 *
 * What this switch controls:
 *   - the "Consent Preferences" link in the footer;
 *   - the "Manage Consent" route out of the Privacy Notice;
 *   - `openConsent()`, which becomes a no-op.
 *
 * What it deliberately does NOT control: the consent modal still opens if the
 * *server* reports `consent_required`. The backend refuses every protected
 * endpoint with `403 {"detail":"consent_required"}` until consent is accepted,
 * so suppressing the form while that gate is live would strand the user with no
 * way to clear it. While the backend gate remains enabled the form is therefore
 * still reachable as an escape hatch; once the backend stops sending
 * `consent_required`, it disappears from the journey entirely.
 *
 * See ConsentModal.tsx and PrivacyConsentContext.tsx for the flow being gated.
 */
export const CONSENT_FORM_ENABLED = false;
