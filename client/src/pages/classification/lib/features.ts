/**
 * V1 release switches for Content Classification (business decision 2026-09-30).
 *
 * The code behind each switch is kept — flip it back on for V2 rather than
 * rebuilding.
 */

/**
 * Strategies offered in V1 — and, since 2026-10-07, the only ones the backend
 * accepts at save and test. `template_match`, `saas_classifier`,
 * `document_profile` and the frontend's `hybrid` were removed from the backend.
 * V2: their editors stay in the repo but are unreachable. A saved profile that
 * still uses one opens with an error on the strategy and cannot be saved or
 * tested until a V1 strategy is chosen.
 */
export const V1_STRATEGIES: readonly string[] = ['metadata_rules', 'keyword_rules', 'zero_shot_llm'];

export const isV1Strategy = (type: string) => V1_STRATEGIES.includes(type);

/**
 * Show the "Coming in V2" strategy line and the "not offered in V1" notice in the
 * editor. Off for V1 (business: no V2 notes in the forms); the code stays.
 */
export const SHOW_V2_STRATEGY_NOTES = false;

/**
 * V2: the Hybrid, Template-match, SaaS and Document-profile editors and their
 * validation. Off since the backend removed those strategies (2026-10-07); the
 * code is kept, not deleted, for V2.
 */
export const V2_STRATEGY_EDITORS_ENABLED = false;
