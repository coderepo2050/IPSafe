/**
 * Client-side validation.
 *
 * Since 2026-10-07 the backend validates every config at save and at test and
 * answers 422 with a readable `detail` — it is the authority, and its text is
 * shown as is. These checks mirror its rules so most mistakes are caught before
 * the round trip. Two layers:
 *
 *   - `validateDraft`  — per wizard step, with field names for inline messages.
 *   - `validateConfig` — a zod schema over the final config. Gates every save and
 *     every pasted config on the Test page (CLF-72), so both paths agree.
 */

import { z } from 'zod';
import type { ClassificationCatalog, ClassificationConfig } from './types';
import type { ProfileDraft } from './profileDraft';
import { usesStrategy } from './profileDraft';
import { isV1Strategy, V1_STRATEGIES, V2_STRATEGY_EDITORS_ENABLED } from './features';
import { DOCUMENT_PROFILE_LABELS, HYBRID, NOT_CASCADABLE, RULE_STRATEGIES, strategyMeta } from './strategyMeta';

export type WizardStep = 1 | 2 | 3 | 4;

export interface Issue {
  step: WizardStep;
  /** Draft field the message belongs to (for inline display). */
  field: string;
  message: string;
  /** Errors block Next / Save; warnings are shown but do not block. */
  level: 'error' | 'warning';
}

/** Lower-case letters, digits and single underscores, starting with a letter (backend rule). */
const DIMENSION_KEY = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

/** Field names run state already uses — the backend refuses them as dimension names. */
export const RESERVED_DIMENSION_NAMES: readonly string[] = [
  'primary_label', 'primary_confidence', 'overall_confidence', 'requires_review', 'fallback_used',
  'folder_id', 'folder_ids', 'status', 'message', 'error', 'errors', 'error_msg', 'task_id', 'task_ids',
  'job_id', 'process_name', 'final_status', 'fan_out', 'folder_statuses', 'reserved', 'skipped_folders',
];

/** Why a dimension name is refused, or null when it is usable. */
export function dimensionNameProblem(name: string): string | null {
  if (!name || !DIMENSION_KEY.test(name)) {
    return 'Use lower-case letters, digits and single underscores, starting with a letter.';
  }
  if (RESERVED_DIMENSION_NAMES.includes(name)) return `"${name}" is reserved — run state already uses that field name.`;
  return null;
}

/** Backend bound on rule regexes (classification-rule-cost-bounds). */
export const MAX_REGEX_LENGTH = 200;

/**
 * A group that contains a quantifier and is itself quantified, e.g. `(a+)+`,
 * `(\d*)*`, `(x{2,})+`. The backend refuses these (catastrophic backtracking).
 */
const NESTED_QUANTIFIER = /\((?:[^()\\]|\\.)*(?:[+*]|\{\d+,\d*\})(?:[^()\\]|\\.)*\)(?:[+*]|\{\d+,?\d*\})/;

/**
 * Why a regex pattern is refused, or null when it is fine. Checked with the
 * browser's rules; the backend uses Python's, so its 422 can still name one.
 */
export function isValidRegex(pattern: string): string | null {
  if (pattern.length > MAX_REGEX_LENGTH) return `longer than ${MAX_REGEX_LENGTH} characters`;
  try {
    new RegExp(pattern);
  } catch (e) {
    return (e as Error).message;
  }
  if (NESTED_QUANTIFIER.test(pattern)) return 'a nested quantifier such as (a+)+ is not allowed';
  return null;
}

const UNSUPPORTED_STRATEGY = (type: string) =>
  `"${strategyMeta(type).label}" is no longer supported — choose Metadata rules, Keyword rules or Zero-shot LLM.`;

const isWholePages = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 1;

function catalogTypes(catalog: ClassificationCatalog | undefined): string[] {
  return catalog?.strategies.map((s) => s.type) ?? [];
}

export function validateDraft(draft: ProfileDraft, catalog: ClassificationCatalog | undefined): Issue[] {
  const issues: Issue[] = [];
  const err = (step: WizardStep, field: string, message: string) =>
    issues.push({ step, field, message, level: 'error' });
  const warn = (step: WizardStep, field: string, message: string) =>
    issues.push({ step, field, message, level: 'warning' });

  // ── Step 1: basics ──
  if (!draft.name.trim()) err(1, 'name', 'Profile name is required.');
  else if (draft.name.trim().length > 100) err(1, 'name', 'Keep the name under 100 characters.');
  if (!draft.fallbackLabel.trim()) err(1, 'fallbackLabel', 'Fallback label is required.');
  for (const [field, value] of [
    ['confidenceThreshold', draft.confidenceThreshold],
    ['humanReviewThreshold', draft.humanReviewThreshold],
  ] as const) {
    if (!Number.isFinite(value) || value < 0 || value > 1) err(1, field, 'Must be between 0 and 1.');
  }
  // Q4: allowed, but worth saying what it does.
  if (draft.humanReviewThreshold > draft.confidenceThreshold) {
    warn(1, 'humanReviewThreshold', 'Higher than the confidence threshold — some accepted labels will still be flagged for review.');
  }

  // ── Step 2: dimension, strategy, taxonomy ──
  const nameProblem = dimensionNameProblem(draft.dimensionKey);
  if (nameProblem) err(2, 'dimensionKey', nameProblem);
  const known = catalogTypes(catalog);
  if (!V2_STRATEGY_EDITORS_ENABLED && !isV1Strategy(draft.strategy)) {
    err(2, 'strategy', UNSUPPORTED_STRATEGY(draft.strategy));
  } else if (draft.strategy !== HYBRID && catalog && !known.includes(draft.strategy)) {
    err(2, 'strategy', `"${draft.strategy}" is not offered by the backend catalog — choose another strategy.`);
  }
  if (draft.taxonomy.length === 0) err(2, 'taxonomy', 'Add at least one label.');
  if (new Set(draft.taxonomy).size !== draft.taxonomy.length) err(2, 'taxonomy', 'Labels must be unique.');
  if (
    V2_STRATEGY_EDITORS_ENABLED &&
    draft.strategy === 'document_profile' &&
    (draft.taxonomy.length !== DOCUMENT_PROFILE_LABELS.length ||
      DOCUMENT_PROFILE_LABELS.some((l) => !draft.taxonomy.includes(l)))
  ) {
    err(2, 'taxonomy', `Document profile needs exactly: ${DOCUMENT_PROFILE_LABELS.join(', ')}.`);
  }
  if (draft.taxonomy.includes(draft.fallbackLabel)) {
    warn(2, 'taxonomy', `"${draft.fallbackLabel}" is also the fallback label — results will be ambiguous.`);
  }

  // ── Step 3: strategy configuration ──
  if (V2_STRATEGY_EDITORS_ENABLED && draft.strategy === HYBRID) {
    if (draft.cascade.length === 0) err(3, 'cascade', 'Add at least one strategy to the cascade.');
    const unknown = draft.cascade.filter((t) => catalog && !known.includes(t));
    if (unknown.length) err(3, 'cascade', `Not in the backend catalog: ${unknown.join(', ')}.`);
    const blocked = draft.cascade.filter((t) => NOT_CASCADABLE.has(t));
    if (blocked.length) {
      err(3, 'cascade', `${blocked.map((t) => strategyMeta(t).label).join(', ')} cannot run as a cascade step — remove it or choose it as the single strategy.`);
    }
  }
  for (const [label, patterns] of Object.entries(draft.keywordRules)) {
    for (const p of patterns) {
      const problem = p.mode === 'regex' ? isValidRegex(p.pattern) : null;
      if (problem) err(3, 'keywordRules', `Regex for "${label}" is not allowed (${problem}): ${p.pattern}`);
      if (p.fuzzy_threshold !== undefined && (p.fuzzy_threshold < 0 || p.fuzzy_threshold > 1)) {
        err(3, 'keywordRules', `Fuzzy threshold for "${label}" must be between 0 and 1.`);
      }
    }
  }
  for (const [label, patterns] of Object.entries(draft.metadataRules)) {
    for (const p of patterns) {
      const problem = p.mode === 'regex' ? isValidRegex(p.pattern) : null;
      if (problem) err(3, 'metadataRules', `Regex for "${label}" is not allowed (${problem}): ${p.pattern}`);
    }
  }
  if (usesStrategy(draft, 'zero_shot_llm')) {
    // The backend saves this, then the worker fails "no connection reference" (CLF-64).
    if (!draft.llm.connection) err(3, 'llm.connection', 'Select an LLM connection.');
    // Required since 2026-10-07: "zero_shot_llm needs a model."
    if (!draft.llm.model) err(3, 'llm.model', 'Select a model.');
    if (!isWholePages(draft.llm.maxPages)) err(3, 'llm.maxPages', 'Enter how many pages the model reads — a whole number, 1 or more.');
  }
  if (V2_STRATEGY_EDITORS_ENABLED && draft.strategy === 'saas_classifier') {
    if (!draft.saas.provider) err(3, 'saas.provider', 'Select a provider.');
    if (!draft.saas.providerRef.trim()) err(3, 'saas.providerRef', 'Enter the provider classifier id.');
    // CLF-54: allowed — no SaaS connection type exists yet.
    if (!draft.saas.connection) warn(3, 'saas.connection', 'No connection selected — this profile will fail at run time until one is added.');
  }
  // CLF-69: a rule strategy with no rules always falls back.
  for (const type of RULE_STRATEGIES) {
    if (!usesStrategy(draft, type)) continue;
    const rules =
      type === 'keyword_rules'
        ? Object.values(draft.keywordRules).some((p) => p.length > 0)
        : type === 'metadata_rules'
          ? Object.values(draft.metadataRules).some((p) => p.length > 0)
          : Object.keys(draft.templateRules).some((l) => draft.taxonomy.includes(l));
    if (!rules) {
      warn(3, type, `${strategyMeta(type).label} has no rules — it will never match, so documents fall back.`);
    }
  }

  return issues;
}

export const hasErrors = (issues: Issue[], step?: WizardStep) =>
  issues.some((i) => i.level === 'error' && (step === undefined || i.step === step));

/** Which part of the editor owns an issue: the Basics card, Labels modal or Strategy modal. */
export type EditorPart = 'basics' | 'labels' | 'strategy';

const LABEL_FIELDS = new Set(['dimensionKey', 'taxonomy']);

export function partOf(issue: Issue): EditorPart {
  if (issue.step === 1) return 'basics';
  return LABEL_FIELDS.has(issue.field) ? 'labels' : 'strategy';
}

export const issuesFor = (issues: Issue[], part: EditorPart) => issues.filter((i) => partOf(i) === part);

// ─────────────────────────────────────────────────────────────────────────────
// Config schema (final gate + pasted JSON)
// ─────────────────────────────────────────────────────────────────────────────

const unit = z.number().min(0, 'must be ≥ 0').max(1, 'must be ≤ 1');

const patternSchema = z
  .object({ pattern: z.string().min(1), mode: z.string().min(1) })
  .passthrough();

const configSchema = z
  .object({
    dimensions: z
      .array(z.string().regex(DIMENSION_KEY, 'dimension names: lower-case letters, digits and single underscores, starting with a letter'))
      .min(1),
    strategies: z.record(z.string(), z.object({ type: z.string().min(1) }).passthrough()),
    // Flat string lists only — a nested (hierarchical) taxonomy crashes the worker.
    taxonomy: z.record(z.string(), z.array(z.string().min(1), { error: 'labels must be plain strings' }).min(1, 'at least one label')),
    multi_label_enabled: z.record(z.string(), z.boolean()).optional(),
    confidence_threshold: unit.optional(),
    human_review_threshold: unit.optional(),
    fallback_label: z.string().min(1).optional(),
    position_boost: z.boolean().optional(),
    keyword_rules_config: z.record(z.string(), z.record(z.string(), z.object({ patterns: z.array(patternSchema) }).passthrough())).optional(),
    metadata_rules_config: z.record(z.string(), z.record(z.string(), z.object({ patterns: z.array(patternSchema) }).passthrough())).optional(),
    template_match_config: z.record(z.string(), z.record(z.string(), z.record(z.string(), z.unknown()))).optional(),
    hybrid_cascade: z.array(z.string()).optional(),
    GuardrailProfileName: z.string().optional(),
  })
  .passthrough();

/**
 * Validate a complete config. Returns human messages; empty means valid.
 * `catalog` enables the "known strategy" check.
 */
export function validateConfig(raw: unknown, catalog: ClassificationCatalog | undefined): string[] {
  const parsed = configSchema.safeParse(raw);
  if (!parsed.success) {
    return parsed.error.issues.map((i) => `${i.path.join('.') || 'config'}: ${i.message}`);
  }
  const config = parsed.data as unknown as ClassificationConfig;
  const errors: string[] = [];
  const known = catalogTypes(catalog);

  for (const dim of config.dimensions) {
    const block = config.strategies[dim];
    if (!block) {
      errors.push(`strategies.${dim}: missing strategy for dimension "${dim}"`);
      continue;
    }
    if (!config.taxonomy[dim]) errors.push(`taxonomy.${dim}: missing labels for dimension "${dim}"`);
    if (RESERVED_DIMENSION_NAMES.includes(dim)) errors.push(`dimensions: "${dim}" is reserved — run state already uses that field name`);
    if (!V2_STRATEGY_EDITORS_ENABLED && !isV1Strategy(block.type)) {
      errors.push(`strategies.${dim}.type: "${block.type}" is not supported — use one of ${V1_STRATEGIES.join(', ')}`);
      continue;
    }
    if (catalog && block.type !== HYBRID && !known.includes(block.type)) {
      errors.push(`strategies.${dim}.type: "${block.type}" is not in the backend catalog`);
    }
    const inUse = block.type === HYBRID ? (config.hybrid_cascade ?? []) : [block.type];
    if (block.type === HYBRID && inUse.length === 0) errors.push('hybrid_cascade: add at least one strategy');
    if (catalog) {
      for (const t of inUse) if (!known.includes(t)) errors.push(`hybrid_cascade: "${t}" is not in the backend catalog`);
    }
    if (inUse.includes('zero_shot_llm')) {
      if (!(block.connection_id || config.llm_config?.connection_id)) errors.push(`strategies.${dim}: zero_shot_llm needs a connection`);
      if (!(block.model || config.llm_config?.model)) errors.push(`strategies.${dim}: zero_shot_llm needs a model`);
      if (!isWholePages(block.max_pages)) {
        errors.push(`strategies.${dim}.max_pages: zero_shot_llm needs max_pages, the number of pages the model reads (a whole number, 1 or more)`);
      }
    }
    if (V2_STRATEGY_EDITORS_ENABLED && block.type === 'document_profile') {
      const labels = config.taxonomy[dim] ?? [];
      if (labels.length !== 3 || DOCUMENT_PROFILE_LABELS.some((l) => !labels.includes(l))) {
        errors.push(`taxonomy.${dim}: document_profile needs exactly ${DOCUMENT_PROFILE_LABELS.join(', ')}`);
      }
    }
    for (const section of ['keyword_rules_config', 'metadata_rules_config'] as const) {
      for (const [label, cfg] of Object.entries(config[section]?.[dim] ?? {})) {
        for (const p of cfg.patterns) {
          if (p.mode === 'regex') {
            const problem = isValidRegex(p.pattern);
            if (problem) errors.push(`${section}.${dim}.${label}: regex "${p.pattern}" is not allowed (${problem})`);
          }
          const fuzzy = (p as { fuzzy_threshold?: unknown }).fuzzy_threshold;
          if (fuzzy !== undefined && (typeof fuzzy !== 'number' || fuzzy < 0 || fuzzy > 1)) {
            errors.push(`${section}.${dim}.${label}: fuzzy_threshold must be a number between 0 and 1`);
          }
        }
      }
    }
  }
  if (config.GuardrailProfileName) {
    const usesLlm = config.dimensions.some((d) => config.strategies[d]?.type === 'zero_shot_llm');
    if (!usesLlm) errors.push('GuardrailProfileName: guardrails apply to the zero_shot_llm strategy only');
  }
  return errors;
}

/** Parse pasted JSON and validate it (CLF-72). */
export function parseConfigJson(
  text: string,
  catalog: ClassificationCatalog | undefined,
): { config?: ClassificationConfig; errors: string[] } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { errors: [`Not valid JSON: ${(e as Error).message}`] };
  }
  // Accept a `{classification_config: {...}}` wrapper too.
  if (raw && typeof raw === 'object' && 'classification_config' in (raw as Record<string, unknown>)) {
    raw = (raw as Record<string, unknown>).classification_config;
  }
  const errors = validateConfig(raw, catalog);
  return errors.length ? { errors } : { config: raw as ClassificationConfig, errors };
}
