/**
 * The wizard's working copy of a profile, and its conversion to / from the
 * saved `classification_config`.
 *
 * `buildConfig` is a port of the prototype's `buildProfileJson` (CLF-63), minus
 * the `all_paragraphs` template field the catalog does not declare. V1 edits one
 * dimension per profile (§3); a saved multi-dimension config loads its first.
 */

import type {
  ClassificationConfig,
  KeywordPattern,
  MetadataPattern,
  StrategyBlock,
  TemplateSignals,
} from './types';
import { DEFAULT_TAXONOMY, DOCUMENT_PROFILE_LABELS, HYBRID } from './strategyMeta';

export interface LabelMapEntry {
  providerLabel: string;
  taxonomyLabel: string;
}

export interface ProfileDraft {
  name: string;
  description: string;
  fallbackLabel: string;
  confidenceThreshold: number;
  humanReviewThreshold: number;
  positionBoost: boolean;

  dimensionKey: string;
  /** A catalog strategy type, or `hybrid`. */
  strategy: string;
  multiLabel: boolean;
  taxonomy: string[];

  keywordRules: Record<string, KeywordPattern[]>;
  metadataRules: Record<string, MetadataPattern[]>;
  templateRules: Record<string, TemplateSignals>;
  /**
   * `maxPages` → `strategies.<dim>.max_pages` (required by the backend since
   * 2026-10-07; `null` = not entered). `guardrailProfile` → top-level
   * `GuardrailProfileName` ('' = none).
   */
  llm: { connection: string; model: string; instructions: string; maxPages: number | null; guardrailProfile: string };
  saas: { provider: string; connection: string; providerRef: string; labelMap: LabelMapEntry[] };
  /** Hybrid order; top-level `hybrid_cascade` in the config. */
  cascade: string[];
}

export const DEFAULT_LLM_INSTRUCTIONS =
  'Classify this document into exactly one of the provided document types.';

const FALLBACK_CASCADE = ['metadata_rules', 'keyword_rules', 'template_match', 'zero_shot_llm'];

export function emptyDraft(defaultCascade?: string[]): ProfileDraft {
  return {
    name: '',
    description: '',
    fallbackLabel: 'UNCLASSIFIED',
    confidenceThreshold: 0.7,
    humanReviewThreshold: 0.5,
    positionBoost: true,
    dimensionKey: 'document_type',
    strategy: 'keyword_rules',
    multiLabel: false,
    taxonomy: [...DEFAULT_TAXONOMY],
    keywordRules: {},
    metadataRules: {},
    templateRules: {},
    // A new profile starts at 1 page; the catalog declares no default.
    llm: { connection: '', model: '', instructions: DEFAULT_LLM_INSTRUCTIONS, maxPages: 1, guardrailProfile: '' },
    saas: { provider: '', connection: '', providerRef: '', labelMap: [] },
    cascade: defaultCascade?.length ? [...defaultCascade] : [...FALLBACK_CASCADE],
  };
}

/** True when `type` runs for this draft — directly, or as a hybrid step. */
export function usesStrategy(draft: ProfileDraft, type: string): boolean {
  return draft.strategy === type || (draft.strategy === HYBRID && draft.cascade.includes(type));
}

/**
 * Clean a typed dimension key (CLF-40): lower-case letters, digits and single
 * underscores, no `_` at either end — the backend refuses `__` and edge `_`.
 */
export function cleanDimensionKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

/** Drop rule entries for labels no longer in the taxonomy (CLF-48). */
function onlyTaxonomy<T>(rules: Record<string, T>, taxonomy: string[]): Record<string, T> {
  return Object.fromEntries(Object.entries(rules).filter(([label]) => taxonomy.includes(label)));
}

export function buildConfig(draft: ProfileDraft): ClassificationConfig {
  const key = draft.dimensionKey;
  const block: StrategyBlock = { type: draft.strategy };

  if (usesStrategy(draft, 'zero_shot_llm')) {
    block.connection_id = draft.llm.connection;
    block.model = draft.llm.model;
    block.instructions = draft.llm.instructions;
    if (draft.llm.maxPages !== null) block.max_pages = draft.llm.maxPages;
  }
  if (draft.strategy === 'saas_classifier') {
    block.connection_id = draft.saas.connection;
    block.provider = draft.saas.provider;
    block.provider_ref = draft.saas.providerRef;
    block.label_map = Object.fromEntries(
      draft.saas.labelMap
        .filter((e) => e.providerLabel && e.taxonomyLabel)
        .map((e) => [e.providerLabel, e.taxonomyLabel]),
    );
  }

  const keyword = Object.fromEntries(
    Object.entries(onlyTaxonomy(draft.keywordRules, draft.taxonomy))
      .filter(([, patterns]) => patterns.length > 0)
      .map(([label, patterns]) => [label, { patterns }]),
  );
  const metadata = Object.fromEntries(
    Object.entries(onlyTaxonomy(draft.metadataRules, draft.taxonomy))
      .filter(([, patterns]) => patterns.length > 0)
      .map(([label, patterns]) => [label, { patterns }]),
  );
  const template = onlyTaxonomy(draft.templateRules, draft.taxonomy);

  const config: ClassificationConfig = {
    dimensions: [key],
    strategies: { [key]: block },
    taxonomy: { [key]: [...draft.taxonomy] },
    multi_label_enabled: { [key]: draft.multiLabel },
    confidence_threshold: draft.confidenceThreshold,
    human_review_threshold: draft.humanReviewThreshold,
    fallback_label: draft.fallbackLabel,
    position_boost: draft.positionBoost,
  };

  if (usesStrategy(draft, 'keyword_rules') && Object.keys(keyword).length) {
    config.keyword_rules_config = { [key]: keyword };
  }
  if (usesStrategy(draft, 'template_match') && Object.keys(template).length) {
    config.template_match_config = { [key]: template };
  }
  if (usesStrategy(draft, 'metadata_rules') && Object.keys(metadata).length) {
    config.metadata_rules_config = { [key]: metadata };
  }
  if (usesStrategy(draft, 'zero_shot_llm')) {
    config.llm_config = { connection_id: draft.llm.connection, model: draft.llm.model };
    // Top-level key; the backend refuses it when no dimension uses the LLM.
    if (draft.llm.guardrailProfile) config.GuardrailProfileName = draft.llm.guardrailProfile;
  }
  if (draft.strategy === HYBRID) {
    config.hybrid_cascade = [...draft.cascade];
  }
  return config;
}

/** Load a saved config back into the wizard (CLF-24). Missing blocks → empty (CLF-26). */
export function draftFromConfig(
  config: ClassificationConfig,
  meta: { name: string; description?: string },
  defaultCascade?: string[],
): ProfileDraft {
  const base = emptyDraft(defaultCascade);
  const key = Array.isArray(config.dimensions) && config.dimensions[0] ? config.dimensions[0] : base.dimensionKey;
  const block: StrategyBlock = config.strategies?.[key] ?? { type: base.strategy };
  const taxonomy = Array.isArray(config.taxonomy?.[key])
    ? config.taxonomy[key].filter((l): l is string => typeof l === 'string')
    : [];

  const keywordRules: Record<string, KeywordPattern[]> = {};
  for (const [label, cfg] of Object.entries(config.keyword_rules_config?.[key] ?? {})) {
    keywordRules[label] = Array.isArray(cfg?.patterns) ? cfg.patterns : [];
  }
  const metadataRules: Record<string, MetadataPattern[]> = {};
  for (const [label, cfg] of Object.entries(config.metadata_rules_config?.[key] ?? {})) {
    metadataRules[label] = Array.isArray(cfg?.patterns) ? cfg.patterns : [];
  }
  const templateRules: Record<string, TemplateSignals> = {};
  for (const [label, cfg] of Object.entries(config.template_match_config?.[key] ?? {})) {
    // `all_paragraphs` was a prototype-only field; the catalog does not declare it.
    const { all_paragraphs: _ignored, ...signals } = (cfg ?? {}) as TemplateSignals;
    templateRules[label] = signals;
  }

  return {
    ...base,
    name: meta.name,
    description: meta.description ?? '',
    fallbackLabel: config.fallback_label ?? base.fallbackLabel,
    confidenceThreshold: config.confidence_threshold ?? base.confidenceThreshold,
    humanReviewThreshold: config.human_review_threshold ?? base.humanReviewThreshold,
    positionBoost: config.position_boost ?? base.positionBoost,
    dimensionKey: key,
    strategy: block.type || base.strategy,
    multiLabel: Boolean(config.multi_label_enabled?.[key]),
    taxonomy,
    keywordRules,
    metadataRules,
    templateRules,
    llm: {
      connection: String(block.connection_id ?? config.llm_config?.connection_id ?? ''),
      model: String(block.model ?? config.llm_config?.model ?? ''),
      instructions: String(block.instructions ?? DEFAULT_LLM_INSTRUCTIONS),
      // Not pre-filled: an old LLM profile opens empty, with the error showing.
      maxPages: typeof block.max_pages === 'number' ? block.max_pages : null,
      guardrailProfile: typeof config.GuardrailProfileName === 'string' ? config.GuardrailProfileName : '',
    },
    saas: {
      provider: String(block.provider ?? ''),
      connection: block.type === 'saas_classifier' ? String(block.connection_id ?? '') : '',
      providerRef: String(block.provider_ref ?? ''),
      labelMap: Object.entries(block.label_map ?? {}).map(([providerLabel, taxonomyLabel]) => ({
        providerLabel,
        taxonomyLabel: String(taxonomyLabel),
      })),
    },
    cascade: Array.isArray(config.hybrid_cascade) ? [...config.hybrid_cascade] : base.cascade,
  };
}

/** Switching to `document_profile` forces its fixed label set (CLF-47). */
export function withStrategy(draft: ProfileDraft, strategy: string): ProfileDraft {
  // The guardrail applies to the LLM strategy only — clear it when leaving.
  if (strategy !== 'zero_shot_llm' && draft.llm.guardrailProfile) {
    draft = { ...draft, llm: { ...draft.llm, guardrailProfile: '' } };
  }
  if (strategy === 'document_profile') {
    return { ...draft, strategy, taxonomy: [...DOCUMENT_PROFILE_LABELS] };
  }
  if (draft.strategy === 'document_profile') {
    // Leaving document_profile: its fixed labels make no sense elsewhere.
    return { ...draft, strategy, taxonomy: [...DEFAULT_TAXONOMY] };
  }
  return { ...draft, strategy };
}

/**
 * Replace the taxonomy and drop the rules of labels that were removed (CLF-48).
 * Returns the labels whose rules were dropped, so the UI can say so.
 */
export function withTaxonomy(draft: ProfileDraft, taxonomy: string[]): { draft: ProfileDraft; droppedRulesFor: string[] } {
  const removed = draft.taxonomy.filter((l) => !taxonomy.includes(l));
  const droppedRulesFor = removed.filter(
    (l) => draft.keywordRules[l]?.length || draft.metadataRules[l]?.length || draft.templateRules[l],
  );
  const keep = <T,>(rules: Record<string, T>) => onlyTaxonomy(rules, taxonomy);
  return {
    draft: {
      ...draft,
      taxonomy,
      keywordRules: keep(draft.keywordRules),
      metadataRules: keep(draft.metadataRules),
      templateRules: keep(draft.templateRules),
      saas: { ...draft.saas, labelMap: draft.saas.labelMap.filter((e) => taxonomy.includes(e.taxonomyLabel)) },
    },
    droppedRulesFor,
  };
}

/**
 * Add rules the user typed but did not "+ Add" (collected by the modal on Apply).
 * Without this they were dropped silently — reported 2026-10-01.
 */
export function withPendingRules(
  draft: ProfileDraft,
  kind: 'metadata' | 'keyword',
  rules: Record<string, KeywordPattern | MetadataPattern>,
): ProfileDraft {
  if (kind === 'metadata') {
    const next = { ...draft.metadataRules };
    for (const [label, rule] of Object.entries(rules)) next[label] = [...(next[label] ?? []), rule as MetadataPattern];
    return { ...draft, metadataRules: next };
  }
  const next = { ...draft.keywordRules };
  for (const [label, rule] of Object.entries(rules)) next[label] = [...(next[label] ?? []), rule as KeywordPattern];
  return { ...draft, keywordRules: next };
}

/** State fields downstream IfElse / Switch nodes can read (CLF-62, capability schema). */
export function stateOutputs(draft: ProfileDraft): string[] {
  const k = draft.dimensionKey;
  return [
    k,
    `${k}__confidence`,
    // Always written since 2026-10-07 (an empty list when multi-label is off).
    `${k}__multi_label`,
    `${k}__requires_review`,
    'primary_label',
    'primary_confidence',
    'overall_confidence',
    'requires_review',
    'fallback_used',
  ];
}

/** Short strategy summary for the list table, e.g. "Hybrid (3 steps)". */
export function summarizeStrategy(config: ClassificationConfig | undefined): { type?: string; labels?: number; steps?: number } {
  if (!config) return {};
  const key = config.dimensions?.[0];
  if (!key) return {};
  const type = config.strategies?.[key]?.type;
  const labels = Array.isArray(config.taxonomy?.[key]) ? config.taxonomy[key].length : undefined;
  const steps = type === HYBRID && Array.isArray(config.hybrid_cascade) ? config.hybrid_cascade.length : undefined;
  return { type, labels, steps };
}

/**
 * CLF-18: a rule-based strategy with no rules always returns the fallback label.
 * Returns the strategies that are configured but empty.
 */
export function strategiesWithoutRules(config: ClassificationConfig | undefined): string[] {
  if (!config) return [];
  const key = config.dimensions?.[0];
  if (!key) return [];
  const type = config.strategies?.[key]?.type;
  const inUse = type === HYBRID ? (config.hybrid_cascade ?? []) : type ? [type] : [];
  const empty: string[] = [];
  const hasRules = (block: Record<string, unknown> | undefined) =>
    Boolean(block && Object.keys(block).length > 0);
  if (inUse.includes('metadata_rules') && !hasRules(config.metadata_rules_config?.[key])) empty.push('metadata_rules');
  if (inUse.includes('keyword_rules') && !hasRules(config.keyword_rules_config?.[key])) empty.push('keyword_rules');
  if (inUse.includes('template_match') && !hasRules(config.template_match_config?.[key])) empty.push('template_match');
  return empty;
}
