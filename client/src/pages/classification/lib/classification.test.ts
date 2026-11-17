/**
 * Unit tests — Content Classification V1 (CLF-xx).
 * Run: npm run test:classification
 *
 * Covers the logic that decides what is saved and what is blocked: the draft ⇄
 * config conversion, client-side validation (the backend accepts almost any
 * config — §9.3 of the requirements), catalog readers, task-status rules, error
 * messages, V1 switches and the BFF allow-list. No backend is called: the three
 * live profiles are embedded below exactly as `getconfig` returned them on
 * 2026-09-30.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ProfileValidationError } from '@/lib/profileErrors';
import { allowedRolesForPath, hasRole } from '@/utils/roleUtils';
import {
  connectionCategories,
  enumOptions,
  findStrategy,
  gatingToggle,
  humanizeField,
  metadataFieldOptions,
  modeOptions,
  scalarFields,
  supportsFuzzyThreshold,
} from './catalogFields';
import { backendErrorMessage, errorStatus } from './errors';
import { isV1Strategy, SHOW_V2_STRATEGY_NOTES, V1_STRATEGIES, V2_STRATEGY_EDITORS_ENABLED } from './features';
import {
  buildConfig,
  cleanDimensionKey,
  draftFromConfig,
  emptyDraft,
  stateOutputs,
  strategiesWithoutRules,
  summarizeStrategy,
  usesStrategy,
  withPendingRules,
  withStrategy,
  withTaxonomy,
  type ProfileDraft,
} from './profileDraft';
import { cascadableTypes, DEFAULT_TAXONOMY, DOCUMENT_PROFILE_LABELS, strategyMeta } from './strategyMeta';
import {
  extensionOf,
  extractClassificationResult,
  failureText,
  formatQuantity,
  isTaskFailed,
  isTaskPending,
  POLL_INTERVAL_MS,
  POLL_LIMIT,
} from './task';
import type { ClassificationCatalog, ClassificationConfig } from './types';
import { isValidRegex, RESERVED_DIMENSION_NAMES, issuesFor, parseConfigJson, partOf, validateConfig, validateDraft, type Issue } from './validation';

// ─── Fixtures ────────────────────────────────────────────────────────────────

/** GET /classification/strategy-catalog, as served live on 2026-09-30. */
const CATALOG: ClassificationCatalog = {
  strategies: [
    { type: 'metadata_rules', family: 'location', needs_connection: false, config_fields: [{ name: 'patterns', shape: 'per_label', item: { field: 'source_path|filename|extension', pattern: 'str', mode: 'exact|regex' } }] },
    { type: 'keyword_rules', family: 'content', needs_connection: false, config_fields: [{ name: 'patterns', shape: 'per_label', item: { pattern: 'str', mode: 'exact|fuzzy|regex', fuzzy_threshold: 'float?' } }] },
    {
      type: 'template_match',
      family: 'layout',
      needs_connection: false,
      config_fields: [
        { name: 'has_kv_pairs', type: 'bool' },
        { name: 'min_kv_pairs', type: 'int' },
        { name: 'has_tables', type: 'bool' },
        { name: 'min_tables', type: 'int' },
        { name: 'min_pages', type: 'int' },
      ],
    },
    { type: 'zero_shot_llm', family: 'generative', needs_connection: true, connection_category: 'llm', config_fields: [{ name: 'model', source: 'connection_models' }, { name: 'instructions', type: 'str' }] },
    { type: 'saas_classifier', family: 'external', needs_connection: true, connection_category: 'document_classifier|text_classifier', providers: ['azure_di', 'aws_comprehend'], config_fields: [{ name: 'provider_ref', type: 'str' }, { name: 'label_map', type: 'map' }] },
    { type: 'document_profile', family: 'location', needs_connection: false, config_fields: [] },
  ],
  thresholds: ['confidence_threshold', 'human_review_threshold'],
  options: ['multi_label_enabled', 'position_boost', 'fallback_label'],
  default_cascade: ['metadata_rules', 'keyword_rules', 'template_match', 'zero_shot_llm'],
};

/** The three live profiles (GET /profiles/getconfig, 2026-09-30). */
const LIVE: Record<string, { description: string; config: ClassificationConfig }> = {
  'Enterprise Content Classification Profile': {
    description: 'Classify the domain documents correctly',
    config: {
      taxonomy: { document_type: ['Contract', 'Email', 'Report', 'Resume', 'Form'] },
      dimensions: ['document_type'],
      strategies: { document_type: { type: 'metadata_rules' } },
      fallback_label: 'UNCLASSIFIED',
      position_boost: true,
      multi_label_enabled: { document_type: true },
      confidence_threshold: 0.7,
      human_review_threshold: 0.7,
    },
  },
  'Test Profile': {
    description: '',
    config: {
      taxonomy: { document_type: ['Invoice'] },
      dimensions: ['document_type'],
      strategies: { document_type: { type: 'metadata_rules' } },
      fallback_label: 'UNCLASSIFIED',
      position_boost: true,
      multi_label_enabled: { document_type: true },
      confidence_threshold: 0.7,
      metadata_rules_config: { document_type: { Invoice: { patterns: [{ mode: 'regex', field: 'filename', pattern: 'Invoice Number, Inv No, Inv.No,' }] } } },
      human_review_threshold: 0.5,
    },
  },
  TestClassificationProfile: {
    description: '',
    config: {
      taxonomy: { document_type: ['Invoice', 'Contract', 'Email', 'Report', 'Resume', 'Form'] },
      dimensions: ['document_type'],
      strategies: { document_type: { type: 'keyword_rules' } },
      fallback_label: 'UNCLASSIFIED',
      position_boost: true,
      multi_label_enabled: { document_type: false },
      confidence_threshold: 0.7,
      keyword_rules_config: {
        document_type: {
          Invoice: { patterns: [{ mode: 'fuzzy', pattern: 'Invoice' }] },
          Contract: { patterns: [{ mode: 'regex', pattern: 'Contract' }] },
        },
      },
      human_review_threshold: 0.5,
    },
  },
};

/** Sort keys so the backend's key order does not count as a difference. */
const norm = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(norm)
    : v && typeof v === 'object'
      ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, norm((v as Record<string, unknown>)[k])]))
      : v;

const draft = (p: Partial<ProfileDraft> = {}): ProfileDraft => ({ ...emptyDraft(CATALOG.default_cascade), name: 'p1', ...p });
const errorsOf = (issues: Issue[]) => issues.filter((i) => i.level === 'error');
const warningsOf = (issues: Issue[]) => issues.filter((i) => i.level === 'warning');
const hasError = (issues: Issue[], field: string) => errorsOf(issues).some((i) => i.field === field);

// ─── Draft ⇄ config ──────────────────────────────────────────────────────────

describe('Saved profile loads into the editor and saves back unchanged', () => {
  for (const [name, { description, config }] of Object.entries(LIVE)) {
    it(`CLF-24: "${name}" loads and rebuilds to exactly the saved config`, () => {
      const d = draftFromConfig(config, { name, description }, CATALOG.default_cascade);
      assert.deepEqual(norm(buildConfig(d)), norm(config));
      assert.equal(d.name, name);
      assert.equal(d.description, description);
    });
  }

  it('CLF-24: every Basics value lands in the right field (Enterprise profile)', () => {
    const { config, description } = LIVE['Enterprise Content Classification Profile'];
    const d = draftFromConfig(config, { name: 'Enterprise', description });
    assert.equal(d.strategy, 'metadata_rules');
    assert.deepEqual(d.taxonomy, ['Contract', 'Email', 'Report', 'Resume', 'Form']);
    assert.equal(d.multiLabel, true);
    assert.equal(d.confidenceThreshold, 0.7);
    assert.equal(d.humanReviewThreshold, 0.7);
    assert.equal(d.fallbackLabel, 'UNCLASSIFIED');
    assert.equal(d.positionBoost, true);
  });

  it('CLF-24: keyword rules load per label with their own modes (TestClassificationProfile)', () => {
    const { config } = LIVE.TestClassificationProfile;
    const d = draftFromConfig(config, { name: 'x' });
    assert.deepEqual(d.keywordRules.Invoice, [{ mode: 'fuzzy', pattern: 'Invoice' }]);
    assert.deepEqual(d.keywordRules.Contract, [{ mode: 'regex', pattern: 'Contract' }]);
  });

  it('CLF-22: editing an existing profile — a metadata rule applied to Contract is in the saved config', () => {
    // Reported 2026-10-01: Enterprise profile → Strategy modal → Metadata rules → add → Apply → not saved.
    const { config, description } = LIVE['Enterprise Content Classification Profile'];
    const loaded = draftFromConfig(config, { name: 'Enterprise Content Classification Profile', description });
    const rule = { field: 'filename', pattern: 'contract', mode: 'exact' as const };
    const applied = withPendingRules(loaded, 'metadata', { Contract: rule });
    const saved = buildConfig(applied);
    assert.deepEqual(saved.metadata_rules_config, { document_type: { Contract: { patterns: [rule] } } });
    assert.deepEqual(strategiesWithoutRules(saved), []); // the "No rules" warning clears
  });

  it('CLF-22: a typed-but-not-added rule is kept on Apply and appended after existing rules', () => {
    const d = draft({ taxonomy: ['Invoice'], keywordRules: { Invoice: [{ pattern: 'invoice', mode: 'exact' }] } });
    const next = withPendingRules(d, 'keyword', { Invoice: { pattern: 'INV-\\d+', mode: 'regex' } });
    assert.deepEqual(next.keywordRules.Invoice, [
      { pattern: 'invoice', mode: 'exact' },
      { pattern: 'INV-\\d+', mode: 'regex' },
    ]);
    assert.deepEqual(d.keywordRules.Invoice.length, 1, 'the original draft is not changed');
  });

  it('CLF-22: typed metadata and keyword rules go to their own blocks', () => {
    const d = withPendingRules(draft({ strategy: 'hybrid', taxonomy: ['A'] }), 'metadata', { A: { field: 'extension', pattern: 'pdf', mode: 'exact' } });
    assert.equal(d.metadataRules.A.length, 1);
    assert.deepEqual(d.keywordRules, {});
  });

  it('CLF-26: a config with no rule blocks loads with empty rule tables', () => {
    const d = draftFromConfig(LIVE['Enterprise Content Classification Profile'].config, { name: 'x' });
    assert.deepEqual(d.metadataRules, {});
    assert.deepEqual(d.keywordRules, {});
    assert.deepEqual(d.templateRules, {});
  });

  it('CLF-26: a nearly empty config falls back to safe defaults', () => {
    const d = draftFromConfig({ dimensions: [], strategies: {}, taxonomy: {} }, { name: 'x' });
    assert.equal(d.dimensionKey, 'document_type');
    assert.equal(d.fallbackLabel, 'UNCLASSIFIED');
    assert.equal(d.confidenceThreshold, 0.7);
    assert.equal(d.humanReviewThreshold, 0.5);
    assert.deepEqual(d.taxonomy, []);
  });

  it('CLF-52: the prototype-only all_paragraphs template field is dropped on load', () => {
    const d = draftFromConfig(
      {
        dimensions: ['document_type'],
        strategies: { document_type: { type: 'template_match' } },
        taxonomy: { document_type: ['Invoice'] },
        template_match_config: { document_type: { Invoice: { has_kv_pairs: true, min_kv_pairs: 2, all_paragraphs: true } } },
      },
      { name: 'x' },
    );
    assert.deepEqual(d.templateRules.Invoice, { has_kv_pairs: true, min_kv_pairs: 2 });
  });
});

describe('Config that Save sends', () => {
  it('CLF-63: keyword profile has the prototype buildProfileJson shape', () => {
    const c = buildConfig(draft({ taxonomy: ['Invoice', 'Contract'], keywordRules: { Invoice: [{ pattern: 'invoice', mode: 'exact' }] } }));
    assert.deepEqual(c, {
      dimensions: ['document_type'],
      strategies: { document_type: { type: 'keyword_rules' } },
      taxonomy: { document_type: ['Invoice', 'Contract'] },
      multi_label_enabled: { document_type: false },
      confidence_threshold: 0.7,
      human_review_threshold: 0.5,
      fallback_label: 'UNCLASSIFIED',
      position_boost: true,
      keyword_rules_config: { document_type: { Invoice: { patterns: [{ pattern: 'invoice', mode: 'exact' }] } } },
    });
  });

  it('CLF-63: labels without rules are left out of the rule block', () => {
    const c = buildConfig(draft({ taxonomy: ['Invoice', 'Contract'], keywordRules: { Invoice: [{ pattern: 'inv', mode: 'exact' }], Contract: [] } }));
    assert.deepEqual(Object.keys(c.keyword_rules_config?.document_type ?? {}), ['Invoice']);
  });

  it('CLF-63: rule blocks of strategies not in use are not sent', () => {
    const c = buildConfig(draft({ strategy: 'metadata_rules', taxonomy: ['Invoice'], keywordRules: { Invoice: [{ pattern: 'x', mode: 'exact' }] } }));
    assert.equal(c.keyword_rules_config, undefined);
  });

  it('CLF-53: an LLM profile carries the connection reference, model and instructions', () => {
    const c = buildConfig(draft({ strategy: 'zero_shot_llm', llm: { connection: 'AWS LLM Connection', model: 'nova-lite', instructions: 'Pick one.', maxPages: 2, guardrailProfile: '' } }));
    assert.deepEqual(c.strategies.document_type, { type: 'zero_shot_llm', connection_id: 'AWS LLM Connection', model: 'nova-lite', instructions: 'Pick one.', max_pages: 2 });
    assert.deepEqual(c.llm_config, { connection_id: 'AWS LLM Connection', model: 'nova-lite' });
    assert.equal('GuardrailProfileName' in c, false);
  });

  it('page limit: max_pages goes in the strategy block, not llm_config; a new profile starts at 1', () => {
    assert.equal(emptyDraft().llm.maxPages, 1);
    const c = buildConfig(draft({ strategy: 'zero_shot_llm', llm: { ...emptyDraft().llm, connection: 'c', model: 'm', maxPages: 3 } }));
    assert.equal(c.strategies.document_type.max_pages, 3);
    assert.equal('max_pages' in (c.llm_config ?? {}), false);
    // Rule strategies never send it.
    assert.equal('max_pages' in buildConfig(draft()).strategies.document_type, false);
  });

  it('page limit: an old LLM profile without max_pages opens empty, not pre-filled', () => {
    const cfg: ClassificationConfig = { dimensions: ['d'], strategies: { d: { type: 'zero_shot_llm', connection_id: 'c', model: 'm' } }, taxonomy: { d: ['A'] } };
    assert.equal(draftFromConfig(cfg, { name: 'x' }).llm.maxPages, null);
    assert.equal(draftFromConfig({ ...cfg, strategies: { d: { ...cfg.strategies.d, max_pages: 4 } } }, { name: 'x' }).llm.maxPages, 4);
  });

  it('guardrail: GuardrailProfileName is a top-level key, LLM only, and round-trips', () => {
    const d = draft({ strategy: 'zero_shot_llm', llm: { ...emptyDraft().llm, connection: 'c', model: 'm', guardrailProfile: 'pii-mask' } });
    const c = buildConfig(d);
    assert.equal(c.GuardrailProfileName, 'pii-mask');
    assert.equal('GuardrailProfileName' in c.strategies.document_type, false);
    assert.equal(draftFromConfig(c, { name: 'x' }).llm.guardrailProfile, 'pii-mask');
  });

  it('guardrail: switching away from the LLM strategy clears it', () => {
    const d = draft({ strategy: 'zero_shot_llm', llm: { ...emptyDraft().llm, guardrailProfile: 'pii-mask' } });
    const next = withStrategy(d, 'keyword_rules');
    assert.equal(next.llm.guardrailProfile, '');
    assert.equal('GuardrailProfileName' in buildConfig(next), false);
  });

  it('CLF-95: an LLM profile stores only a connection reference, never a secret', () => {
    const c = buildConfig(draft({ strategy: 'zero_shot_llm', llm: { connection: 'conn', model: 'm', instructions: 'i', maxPages: 1, guardrailProfile: '' } }));
    const text = JSON.stringify(c).toLowerCase();
    for (const secret of ['api_key', 'apikey', 'password', 'secret', 'token']) assert.equal(text.includes(secret), false, secret);
  });

  it('CLF-55: hybrid sends a top-level hybrid_cascade and type "hybrid" (verified live)', () => {
    const c = buildConfig(draft({ strategy: 'hybrid', taxonomy: ['Invoice'], cascade: ['metadata_rules', 'keyword_rules'], keywordRules: { Invoice: [{ pattern: 'invoice', mode: 'exact' }] } }));
    assert.equal(c.strategies.document_type.type, 'hybrid');
    assert.deepEqual(c.hybrid_cascade, ['metadata_rules', 'keyword_rules']);
    assert.ok(c.keyword_rules_config);
  });

  it('CLF-54: SaaS label map keeps only complete provider → taxonomy pairs', () => {
    const c = buildConfig(
      draft({
        strategy: 'saas_classifier',
        taxonomy: ['Invoice'],
        saas: { provider: 'azure_di', connection: '', providerRef: 'clf-v2', labelMap: [{ providerLabel: 'inv', taxonomyLabel: 'Invoice' }, { providerLabel: 'x', taxonomyLabel: '' }] },
      }),
    );
    assert.deepEqual(c.strategies.document_type.label_map, { inv: 'Invoice' });
    assert.equal(c.strategies.document_type.provider_ref, 'clf-v2');
  });

  it('CLF-62: state outputs list the per-dimension fields and the step-level fields', () => {
    assert.deepEqual(stateOutputs(draft()), [
      'document_type',
      'document_type__confidence',
      'document_type__multi_label',
      'document_type__requires_review',
      'primary_label',
      'primary_confidence',
      'overall_confidence',
      'requires_review',
      'fallback_used',
    ]);
  });

  it('CLF-62: __multi_label is always listed (the backend always writes it since 2026-10-07)', () => {
    assert.ok(stateOutputs(draft({ multiLabel: true })).includes('document_type__multi_label'));
    assert.ok(stateOutputs(draft({ multiLabel: false })).includes('document_type__multi_label'));
  });

  it('CLF-32..35: a new profile starts with the documented defaults', () => {
    const d = emptyDraft();
    assert.equal(d.fallbackLabel, 'UNCLASSIFIED');
    assert.equal(d.confidenceThreshold, 0.7);
    assert.equal(d.humanReviewThreshold, 0.5);
    assert.equal(d.positionBoost, true);
    assert.deepEqual(d.taxonomy, DEFAULT_TAXONOMY);
  });
});

describe('Labels', () => {
  it('CLF-40: the dimension key is cleaned to lower-case letters, digits and _', () => {
    assert.equal(cleanDimensionKey('  Doc Type-2! '), 'doc_type_2');
    assert.equal(cleanDimensionKey('document_type'), 'document_type');
    // No double or edge underscores — the backend refuses them.
    assert.equal(cleanDimensionKey('__doc  type__'), 'doc_type');
  });

  it('CLF-48: removing a label drops its rules and reports it', () => {
    const d = draft({ taxonomy: ['Invoice', 'Contract'], keywordRules: { Invoice: [{ pattern: 'inv', mode: 'exact' }], Contract: [{ pattern: 'agr', mode: 'exact' }] } });
    const { draft: next, droppedRulesFor } = withTaxonomy(d, ['Contract']);
    assert.deepEqual(droppedRulesFor, ['Invoice']);
    assert.deepEqual(Object.keys(next.keywordRules), ['Contract']);
  });

  it('CLF-48: removing a label with no rules reports nothing', () => {
    const { droppedRulesFor } = withTaxonomy(draft({ taxonomy: ['A', 'B'] }), ['A']);
    assert.deepEqual(droppedRulesFor, []);
  });

  it('CLF-48: removing a label also drops SaaS mappings that point at it', () => {
    const d = draft({ taxonomy: ['A', 'B'], saas: { provider: '', connection: '', providerRef: '', labelMap: [{ providerLabel: 'p', taxonomyLabel: 'A' }] } });
    assert.deepEqual(withTaxonomy(d, ['B']).draft.saas.labelMap, []);
  });

  it('CLF-47: choosing document_profile locks the taxonomy to born_digital / scanned / mixed', () => {
    const d = withStrategy(draft(), 'document_profile');
    assert.deepEqual(d.taxonomy, DOCUMENT_PROFILE_LABELS);
  });

  it('CLF-47: leaving document_profile restores the default labels', () => {
    const d = withStrategy(withStrategy(draft(), 'document_profile'), 'keyword_rules');
    assert.deepEqual(d.taxonomy, DEFAULT_TAXONOMY);
  });
});

// ─── Validation (the real guard — §9.3) ──────────────────────────────────────

describe('Basics validation', () => {
  it('CLF-30: profile name is required', () => {
    assert.ok(hasError(validateDraft(draft({ name: '  ' }), CATALOG), 'name'));
  });

  it('CLF-32: fallback label is required', () => {
    assert.ok(hasError(validateDraft(draft({ fallbackLabel: '' }), CATALOG), 'fallbackLabel'));
  });

  it('CLF-33: confidence threshold outside 0–1 is an error', () => {
    assert.ok(hasError(validateDraft(draft({ confidenceThreshold: 1.7 }), CATALOG), 'confidenceThreshold'));
    assert.ok(hasError(validateDraft(draft({ confidenceThreshold: -0.1 }), CATALOG), 'confidenceThreshold'));
    assert.ok(hasError(validateDraft(draft({ confidenceThreshold: Number.NaN }), CATALOG), 'confidenceThreshold'));
  });

  it('CLF-34: human review threshold outside 0–1 is an error', () => {
    assert.ok(hasError(validateDraft(draft({ humanReviewThreshold: 2 }), CATALOG), 'humanReviewThreshold'));
  });

  it('CLF-34: review above confidence is a warning, not a block (Q4)', () => {
    const issues = validateDraft(draft({ confidenceThreshold: 0.5, humanReviewThreshold: 0.9 }), CATALOG);
    assert.ok(warningsOf(issues).some((i) => i.field === 'humanReviewThreshold'));
    assert.ok(!hasError(issues, 'humanReviewThreshold'));
  });

  it('CLF-34: equal thresholds raise nothing (the live Enterprise profile uses 0.70 / 0.70)', () => {
    const issues = validateDraft(draft({ confidenceThreshold: 0.7, humanReviewThreshold: 0.7 }), CATALOG);
    assert.equal(issues.filter((i) => i.field === 'humanReviewThreshold').length, 0);
  });
});

describe('Labels validation', () => {
  it('CLF-40: an invalid dimension key is an error', () => {
    assert.ok(hasError(validateDraft(draft({ dimensionKey: 'Doc Type' }), CATALOG), 'dimensionKey'));
  });

  it('CLF-45: at least one label is required', () => {
    assert.ok(hasError(validateDraft(draft({ taxonomy: [] }), CATALOG), 'taxonomy'));
  });

  it('CLF-44: duplicate labels are an error', () => {
    assert.ok(hasError(validateDraft(draft({ taxonomy: ['A', 'A'] }), CATALOG), 'taxonomy'));
  });

  it('CLF-47 (V2, hidden): a document_profile profile now fails on its strategy instead', () => {
    assert.ok(hasError(validateDraft(draft({ strategy: 'document_profile', taxonomy: ['Invoice'] }), CATALOG), 'strategy'));
  });

  it('dimension names: reserved run-state names and malformed names are errors', () => {
    for (const name of ['status', 'task_id', 'primary_label', 'skipped_folders']) {
      assert.ok(hasError(validateDraft(draft({ dimensionKey: name }), CATALOG), 'dimensionKey'), name);
    }
    for (const name of ['doc__type', '_x', 'x_', '1doc', 'Doc']) {
      assert.ok(hasError(validateDraft(draft({ dimensionKey: name }), CATALOG), 'dimensionKey'), name);
    }
    assert.equal(hasError(validateDraft(draft({ dimensionKey: 'doc_type_2' }), CATALOG), 'dimensionKey'), false);
    assert.equal(RESERVED_DIMENSION_NAMES.length, 21);
  });
});

describe('Strategy validation', () => {
  it('CLF-41: a strategy the catalog does not serve is an error', () => {
    assert.ok(hasError(validateDraft(draft({ strategy: 'ml_classifier' }), CATALOG), 'strategy'));
  });

  it('CLF-51: an invalid keyword regex is an error', () => {
    const issues = validateDraft(draft({ taxonomy: ['Invoice'], keywordRules: { Invoice: [{ pattern: '(unclosed', mode: 'regex' }] } }), CATALOG);
    assert.ok(hasError(issues, 'keywordRules'));
  });

  it('CLF-51: a fuzzy threshold outside 0–1 is an error', () => {
    const issues = validateDraft(draft({ taxonomy: ['Invoice'], keywordRules: { Invoice: [{ pattern: 'inv', mode: 'fuzzy', fuzzy_threshold: 1.5 }] } }), CATALOG);
    assert.ok(hasError(issues, 'keywordRules'));
  });

  it('CLF-50: an invalid metadata regex is an error', () => {
    const issues = validateDraft(
      draft({ strategy: 'metadata_rules', taxonomy: ['Invoice'], metadataRules: { Invoice: [{ field: 'filename', pattern: '[', mode: 'regex' }] } }),
      CATALOG,
    );
    assert.ok(hasError(issues, 'metadataRules'));
  });

  it('CLF-64: Zero-shot LLM without a connection is an error', () => {
    assert.ok(hasError(validateDraft(draft({ strategy: 'zero_shot_llm' }), CATALOG), 'llm.connection'));
  });

  it('CLF-53: Zero-shot LLM without a model is an error (backend requires it since 2026-10-07)', () => {
    const issues = validateDraft(draft({ strategy: 'zero_shot_llm', llm: { ...emptyDraft().llm, connection: 'c', model: '' } }), CATALOG);
    assert.ok(hasError(issues, 'llm.model'));
  });

  it('page limit: Zero-shot LLM needs a whole number of pages, 1 or more', () => {
    const llm = (maxPages: number | null) => draft({ strategy: 'zero_shot_llm', llm: { ...emptyDraft().llm, connection: 'c', model: 'm', maxPages } });
    for (const bad of [null, 0, -1, 1.5]) assert.ok(hasError(validateDraft(llm(bad), CATALOG), 'llm.maxPages'), String(bad));
    assert.deepEqual(errorsOf(validateDraft(llm(1), CATALOG)), []);
    assert.deepEqual(errorsOf(validateDraft(llm(500), CATALOG)), []);
  });

  it('V2 strategies (removed from the backend) are an error on the strategy, and their own checks are off', () => {
    for (const strategy of ['saas_classifier', 'template_match', 'document_profile', 'hybrid']) {
      const issues = validateDraft(draft({ strategy, cascade: [] }), CATALOG);
      assert.ok(hasError(issues, 'strategy'), strategy);
      assert.equal(hasError(issues, 'cascade') || hasError(issues, 'saas.provider'), false, strategy);
    }
    assert.equal(V2_STRATEGY_EDITORS_ENABLED, false);
    assert.deepEqual(cascadableTypes(CATALOG.strategies.map((s) => s.type)), ['metadata_rules', 'keyword_rules', 'template_match', 'zero_shot_llm']);
  });

  it('regex bounds: over 200 characters or a nested quantifier is refused', () => {
    assert.notEqual(isValidRegex('a'.repeat(201)), null);
    assert.equal(isValidRegex('a'.repeat(200)), null);
    for (const bad of ['(a+)+', '(\\d*)*', '(x{2,})+', '(\\w+\\s?)*']) assert.notEqual(isValidRegex(bad), null, bad);
    for (const ok of ['INV-\\d+', '(invoice|bill)\\s+no', '(ab)+', '(a|b)*c+']) assert.equal(isValidRegex(ok), null, ok);
    const issues = validateDraft(draft({ taxonomy: ['Invoice'], keywordRules: { Invoice: [{ pattern: '(a+)+', mode: 'regex' }] } }), CATALOG);
    assert.ok(hasError(issues, 'keywordRules'));
  });

  it('CLF-69: a rule strategy with no rules is a warning, not a block', () => {
    const issues = validateDraft(draft({ strategy: 'keyword_rules', keywordRules: {} }), CATALOG);
    assert.ok(warningsOf(issues).some((i) => i.field === 'keyword_rules'));
    assert.equal(errorsOf(issues).length, 0);
  });

  it('CLF-18: the list badge finds rule strategies without rules (Enterprise profile)', () => {
    assert.deepEqual(strategiesWithoutRules(LIVE['Enterprise Content Classification Profile'].config), ['metadata_rules']);
    assert.deepEqual(strategiesWithoutRules(LIVE['Test Profile'].config), []);
    assert.deepEqual(strategiesWithoutRules(LIVE.TestClassificationProfile.config), []);
  });

  it('CLF-10: the list reads strategy and label count from each config', () => {
    assert.deepEqual(summarizeStrategy(LIVE.TestClassificationProfile.config), { type: 'keyword_rules', labels: 6, steps: undefined });
    assert.deepEqual(
      summarizeStrategy({ dimensions: ['d'], strategies: { d: { type: 'hybrid' } }, taxonomy: { d: ['A'] }, hybrid_cascade: ['metadata_rules', 'keyword_rules'] }),
      { type: 'hybrid', labels: 1, steps: 2 },
    );
  });

  it('CLF-22/27: each issue belongs to the Basics card, Labels modal or Strategy modal', () => {
    const issues = validateDraft(draft({ name: '', taxonomy: [], strategy: 'zero_shot_llm' }), CATALOG);
    assert.ok(issuesFor(issues, 'basics').some((i) => i.field === 'name'));
    assert.ok(issuesFor(issues, 'labels').some((i) => i.field === 'taxonomy'));
    assert.ok(issuesFor(issues, 'strategy').some((i) => i.field === 'llm.connection'));
    assert.equal(partOf({ step: 2, field: 'dimensionKey', message: '', level: 'error' }), 'labels');
    assert.equal(partOf({ step: 2, field: 'strategy', message: '', level: 'error' }), 'strategy');
  });

  it('CLF-22: a complete keyword profile has no errors', () => {
    const issues = validateDraft(draft({ taxonomy: ['Invoice'], keywordRules: { Invoice: [{ pattern: 'invoice', mode: 'exact' }] } }), CATALOG);
    assert.deepEqual(errorsOf(issues), []);
  });
});

describe('Final config check — blocks what the backend accepts (§9.3)', () => {
  const base = LIVE['Enterprise Content Classification Profile'].config;
  const rejects = (label: string, cfg: unknown, pattern: RegExp) =>
    it(`CLF-72: rejects ${label}`, () => {
      const errors = validateConfig(cfg, CATALOG);
      assert.ok(errors.some((e) => pattern.test(e)), JSON.stringify(errors));
    });

  it('CLF-72: accepts every live profile', () => {
    for (const { config } of Object.values(LIVE)) assert.deepEqual(validateConfig(config, CATALOG), []);
  });
  rejects('an unknown strategy (ml_classifier)', { ...base, strategies: { document_type: { type: 'ml_classifier' } } }, /not supported/);
  rejects('a removed V2 strategy (hybrid)', { ...base, strategies: { document_type: { type: 'hybrid' } }, hybrid_cascade: ['keyword_rules'] }, /not supported/);
  rejects('Zero-shot LLM with no model', { ...base, strategies: { document_type: { type: 'zero_shot_llm', connection_id: 'c', max_pages: 1 } } }, /needs a model/);
  rejects('Zero-shot LLM with no max_pages', { ...base, strategies: { document_type: { type: 'zero_shot_llm', connection_id: 'c', model: 'm' } } }, /max_pages/);
  rejects('a reserved dimension name', { ...base, dimensions: ['status'], strategies: { status: { type: 'metadata_rules' } }, taxonomy: { status: ['A'] } }, /reserved/);
  rejects('a guardrail on a rule-only profile', { ...base, GuardrailProfileName: 'pii' }, /zero_shot_llm strategy only/);
  rejects('a fuzzy threshold given as a percent', { ...base, keyword_rules_config: { document_type: { Contract: { patterns: [{ pattern: 'x', mode: 'fuzzy', fuzzy_threshold: 60 }] } } } }, /fuzzy_threshold/);
  rejects('a hierarchical taxonomy (worker crashes on it)', { ...base, taxonomy: { document_type: [{ name: 'Finance', children: ['Invoice'] }] } }, /taxonomy/);
  rejects('Zero-shot LLM with no connection', { ...base, strategies: { document_type: { type: 'zero_shot_llm' } } }, /needs a connection/);
  rejects('a threshold of 1.7', { ...base, confidence_threshold: 1.7 }, /confidence_threshold/);
  rejects('an empty taxonomy', { ...base, taxonomy: { document_type: [] } }, /at least one label/);
  rejects('an invalid regex', { ...base, keyword_rules_config: { document_type: { Contract: { patterns: [{ pattern: '(x', mode: 'regex' }] } } } }, /not allowed/);
  rejects('a nested-quantifier regex', { ...base, keyword_rules_config: { document_type: { Contract: { patterns: [{ pattern: '(a+)+', mode: 'regex' }] } } } }, /nested quantifier/);
  rejects('document_profile (removed V2 strategy)', { ...base, strategies: { document_type: { type: 'document_profile' } } }, /not supported/);
  rejects('a dimension without a strategy', { ...base, strategies: {} }, /missing strategy/);
  rejects('a bad dimension key', { ...base, dimensions: ['Doc Type'] }, /dimension names/);

  it('accepts a complete Zero-shot LLM config with a guardrail', () => {
    const cfg = { ...base, strategies: { document_type: { type: 'zero_shot_llm', connection_id: 'c', model: 'm', max_pages: 2 } }, GuardrailProfileName: 'pii' };
    assert.deepEqual(validateConfig(cfg, CATALOG), []);
  });

  it('CLF-72: pasted JSON that is not JSON says so', () => {
    const r = parseConfigJson('{oops', CATALOG);
    assert.equal(r.config, undefined);
    assert.match(r.errors[0], /^Not valid JSON/);
  });

  it('CLF-72: pasted JSON may be wrapped in {classification_config: …}', () => {
    const r = parseConfigJson(JSON.stringify({ classification_config: base }), CATALOG);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.config, base);
  });

  it('CLF-51: regex check matches the browser (valid / invalid)', () => {
    assert.equal(isValidRegex('INV-\\d+'), null);
    assert.notEqual(isValidRegex('(unclosed'), null);
  });
});

// ─── Catalog-driven editors (Q5) ─────────────────────────────────────────────

describe('Catalog readers', () => {
  it('CLF-51: keyword modes and fuzzy support come from the catalog', () => {
    const kw = findStrategy(CATALOG, 'keyword_rules');
    assert.deepEqual(modeOptions(kw, []), ['exact', 'fuzzy', 'regex']);
    assert.equal(supportsFuzzyThreshold(kw), true);
  });

  it('CLF-50: metadata fields and modes come from the catalog', () => {
    const md = findStrategy(CATALOG, 'metadata_rules');
    assert.deepEqual(metadataFieldOptions(md), ['source_path', 'filename', 'extension']);
    assert.deepEqual(modeOptions(md, []), ['exact', 'regex']);
    assert.equal(supportsFuzzyThreshold(md), false);
  });

  it('CLF-50: falls back to the prototype options when the catalog has none', () => {
    assert.deepEqual(metadataFieldOptions(undefined), ['source_path', 'filename', 'extension']);
    assert.deepEqual(modeOptions(undefined, ['exact', 'regex']), ['exact', 'regex']);
  });

  it('CLF-52: template signals come from the catalog; min_* is gated by its has_* toggle', () => {
    const fields = scalarFields(findStrategy(CATALOG, 'template_match'));
    assert.deepEqual(fields.map((f) => f.name), ['has_kv_pairs', 'min_kv_pairs', 'has_tables', 'min_tables', 'min_pages']);
    assert.equal(gatingToggle('min_kv_pairs', fields), 'has_kv_pairs');
    assert.equal(gatingToggle('min_tables', fields), 'has_tables');
    assert.equal(gatingToggle('min_pages', fields), undefined);
    assert.equal(humanizeField('min_kv_pairs'), 'Min KV pairs');
  });

  it('CLF-54: the SaaS connection category string is split on |', () => {
    assert.deepEqual(connectionCategories(findStrategy(CATALOG, 'saas_classifier')), ['document_classifier', 'text_classifier']);
    assert.deepEqual(connectionCategories(findStrategy(CATALOG, 'zero_shot_llm')), ['llm']);
  });

  it('CLF-42: enum strings split; non-enums give nothing', () => {
    assert.deepEqual(enumOptions('a|b|c'), ['a', 'b', 'c']);
    assert.deepEqual(enumOptions('str'), []);
    assert.deepEqual(enumOptions(undefined), []);
  });

  it('CLF-42: every catalog strategy has a label; unknown types fall back to their raw name', () => {
    for (const s of CATALOG.strategies) assert.notEqual(strategyMeta(s.type).label, s.type);
    assert.equal(strategyMeta('future_strategy').label, 'future_strategy');
    assert.equal(strategyMeta('zero_shot_llm').cost, 'metered');
    assert.equal(strategyMeta('keyword_rules').cost, 'free');
  });
});

// ─── V1 scope ────────────────────────────────────────────────────────────────

describe('V1 switches (business decisions 2026-09-30)', () => {
  it('CLF-41: V1 offers only Metadata rules, Keyword rules and Zero-shot LLM', () => {
    assert.deepEqual([...V1_STRATEGIES], ['metadata_rules', 'keyword_rules', 'zero_shot_llm']);
    for (const t of ['template_match', 'saas_classifier', 'document_profile', 'hybrid']) assert.equal(isV1Strategy(t), false, t);
  });

  it('CLF-41: the default strategy for a new profile is a V1 strategy', () => {
    assert.ok(isV1Strategy(emptyDraft().strategy));
  });

  it('CLF-41: V2 notes are hidden in the form', () => {
    assert.equal(SHOW_V2_STRATEGY_NOTES, false);
  });

  it('CLF-04: /classification is open to admin and engineer only, like the other profile pages', () => {
    assert.deepEqual(allowedRolesForPath('/classification'), ['admin', 'engineer']);
    assert.deepEqual(allowedRolesForPath('/classification'), allowedRolesForPath('/chunking'));
    assert.ok(!hasRole('consumer', allowedRolesForPath('/classification')));
  });

  it('V2 strategy editors are switched off (backend removed the strategies 2026-10-07)', () => {
    assert.equal(V2_STRATEGY_EDITORS_ENABLED, false);
  });

  it('CLF-55: a hybrid profile runs each strategy in its cascade', () => {
    const d = draft({ strategy: 'hybrid', cascade: ['metadata_rules', 'zero_shot_llm'] });
    assert.equal(usesStrategy(d, 'zero_shot_llm'), true);
    assert.equal(usesStrategy(d, 'keyword_rules'), false);
  });
});

// ─── Runtime test / polling ──────────────────────────────────────────────────

describe('Runtime test status and results', () => {
  it('CLF-78: polls every 1.5 s and gives up after 60 s', () => {
    assert.equal(POLL_INTERVAL_MS, 1500);
    assert.equal(POLL_LIMIT * POLL_INTERVAL_MS, 60_000);
  });

  it('CLF-78: pending and failed statuses are recognised', () => {
    for (const s of ['pending', 'submitted', 'PENDING']) assert.equal(isTaskPending(s), true, s);
    for (const s of ['success', 'failed', undefined]) assert.equal(isTaskPending(s), false, String(s));
    for (const s of ['failed', 'FAILURE']) assert.equal(isTaskFailed(s), true, s);
    // `error` no longer occurs: a failed status read is an HTTP 404 / 422 / 500 now.
    assert.equal(isTaskFailed('error'), false);
    assert.equal(isTaskFailed('success'), false);
  });

  it('CLF-80/81: reads the verified live result shape', () => {
    const live = {
      task_id: 't1',
      status: 'success',
      result: {
        usage: [],
        status: 'success',
        dimensions: { document_type: { label: 'Invoice', confidence: 1, multi_label: [], fallback_used: false, strategy_used: 'keyword_rules', requires_review: false } },
        primary_label: 'Invoice',
        requires_review: false,
        overall_confidence: 1,
        primary_confidence: 1,
      },
    };
    const r = extractClassificationResult(live);
    assert.equal(r?.primary_label, 'Invoice');
    assert.equal(r?.dimensions?.document_type.strategy_used, 'keyword_rules');
  });

  it('CLF-78: a pending payload has no result yet', () => {
    assert.equal(extractClassificationResult({ task_id: 't', status: 'pending' }), undefined);
    assert.equal(extractClassificationResult(undefined), undefined);
  });

  it('CLF-99: a pipeline result with folders[] is read too', () => {
    const r = extractClassificationResult({ status: 'success', folders: [{ folder_id: 'f1', primary_label: 'Invoice' }] });
    assert.equal(r?.folders?.[0].folder_id, 'f1');
  });

  it('CLF-79: worker failures use error_message (runtime) or message (pipeline)', () => {
    assert.equal(failureText({ status: 'failed', error_message: 'no usable text' }), 'no usable text');
    assert.equal(failureText({ status: 'error', message: 'No result found yet.' }), 'No result found yet.');
    assert.equal(failureText(undefined), 'Classification failed');
  });

  it('CLF-74: the filename becomes sample_metadata.extension', () => {
    assert.equal(extensionOf('invoices/inv_2291.pdf'), 'pdf');
    assert.equal(extensionOf('C:\\docs\\report.final.docx'), 'docx');
    assert.equal(extensionOf('README'), '');
  });

  it('CLF-82: usage quantity objects are shown as readable text', () => {
    assert.equal(formatQuantity({ input_tokens: 812, output_tokens: 4 }), '812 input tokens · 4 output tokens');
    assert.equal(formatQuantity(3), '3');
    assert.equal(formatQuantity(null), '—');
    assert.equal(formatQuantity({}), '—');
  });
});

// ─── Error messages ──────────────────────────────────────────────────────────

describe('Backend error messages', () => {
  const err = (status: number, body: unknown) => new ProfileValidationError('API Error', status, [], body);

  it('CLF-66: shows the backend detail string, not the BFF status line', () => {
    const e = err(422, { status: 'error', message: 'External API error: 422 Unprocessable Entity', detail: "dimension 'document_type': taxonomy must declare at least one label." });
    assert.equal(backendErrorMessage(e), "dimension 'document_type': taxonomy must declare at least one label.");
  });

  it('CLF-79: joins FastAPI field errors (detail as an array)', () => {
    const e = err(422, { detail: [{ loc: ['body', 'foo'], msg: 'Extra inputs are not permitted' }, { msg: 'Field required' }] });
    assert.equal(backendErrorMessage(e), 'Extra inputs are not permitted; Field required');
  });

  it('CLF-66: a 409 is recognised so the name field can own it', () => {
    assert.equal(errorStatus(err(409, { detail: 'Profile with the same name and type already exists.' })), 409);
    assert.equal(errorStatus(new Error('x')), undefined);
  });

  it('CLF-79: plain errors and unknown values fall back sensibly', () => {
    assert.equal(backendErrorMessage(new Error('Network down')), 'Network down');
    assert.equal(backendErrorMessage('???', 'Fallback'), 'Fallback');
  });
});

// ─── BFF allow-list (reads the server source) ────────────────────────────────

describe('BFF proxy routes', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const routes = readFileSync(resolve(here, '../../../../../server/routes.ts'), 'utf8');
  // `/api/classification/…` only — the profile CRUD routes live under `/api/classification-profiles/`.
  const proxied = [...routes.matchAll(/app\.(?:get|post|put|delete)\("(\/api\/classification\/[^"]*)"/g)].map((m) => m[1]);

  it('CLF-96: exactly the three classification routes the backend still serves are proxied', () => {
    // runtime-classify-file, classify and status were removed with their backend routes (2026-10-07).
    assert.deepEqual(proxied.sort(), [
      '/api/classification/runtime-classify',
      '/api/classification/runtime-status/:taskId',
      '/api/classification/strategy-catalog',
    ]);
  });

  it('CLF-96: no route forwards to /internal/classification', () => {
    assert.equal(/\/internal\/classification/.test(routes.replace(/\/\/.*$/gm, '')), false);
  });

  it('CLF-97: the status route re-spells onto the backend runtime_status (underscore)', () => {
    assert.match(routes, /\/classification\/runtime_status\/\$\{encodeURIComponent\(taskId\)\}/);
  });

  it('CLF-71: the text test forwards only one of profile_name / classification_config', () => {
    const block = routes.slice(routes.indexOf('app.post("/api/classification/runtime-classify"'), routes.indexOf('app.get("/api/classification/runtime-status/:taskId"'));
    assert.match(block, /if \(profile_name\) payload\.profile_name = profile_name;\s*else payload\.classification_config = classification_config;/);
  });
});
