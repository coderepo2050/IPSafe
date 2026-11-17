/**
 * Content Classification — wire types.
 *
 * Every shape here was verified against the live backend on 2026-09-30
 * (see CONTENT_CLASSIFICATION_V1_REQUIREMENTS.md §6.1 and §9).
 */

// ─── Strategy catalog (GET /classification/strategy-catalog) ─────────────────

/**
 * One configurable field. The catalog uses its own loose vocabulary:
 *   - `{name, type: "bool" | "int" | "str" | "map"}`
 *   - `{name, source: "connection_models"}`
 *   - `{name, shape: "per_label", item: {field: "a|b|c", pattern: "str", mode: "x|y", fuzzy_threshold: "float?"}}`
 */
export interface CatalogConfigField {
  name: string;
  type?: string;
  source?: string;
  shape?: string;
  item?: Record<string, string>;
}

export interface CatalogStrategy {
  type: string;
  family?: string;
  needs_connection?: boolean;
  /** One string, possibly `a|b` (e.g. `document_classifier|text_classifier`). */
  connection_category?: string;
  providers?: string[];
  config_fields?: CatalogConfigField[];
}

export interface ClassificationCatalog {
  strategies: CatalogStrategy[];
  thresholds?: string[];
  options?: string[];
  default_cascade?: string[];
}

// ─── Profiles (generic /profiles/* with type=classification) ─────────────────

export interface ClassificationProfileRow {
  id: number;
  name: string;
  /** Comes back as "Classification" (capital C) — compare case-insensitively. */
  type?: string;
  queue_name?: string;
  description?: string;
  created_at?: string;
  updated_at?: string;
  created_by?: string | number | null;
  updated_by?: string | number | null;
  created_by_name?: string | null;
  updated_by_name?: string | null;
}

export type MatchMode = 'exact' | 'fuzzy' | 'regex';

export interface KeywordPattern {
  pattern: string;
  mode: MatchMode;
  fuzzy_threshold?: number;
}

export interface MetadataPattern {
  field: string;
  pattern: string;
  mode: MatchMode;
}

export interface TemplateSignals {
  has_kv_pairs?: boolean;
  min_kv_pairs?: number;
  has_tables?: boolean;
  min_tables?: number;
  min_pages?: number;
  [key: string]: unknown;
}

/** One dimension's strategy block inside `strategies`. */
export interface StrategyBlock {
  type: string;
  connection_id?: string;
  model?: string;
  instructions?: string;
  /** zero_shot_llm: how many leading pages the model reads (whole number ≥ 1). */
  max_pages?: number;
  provider?: string;
  provider_ref?: string;
  label_map?: Record<string, string>;
  [key: string]: unknown;
}

/** The saved / dispatched config (`classification_config`), unwrapped. */
export interface ClassificationConfig {
  dimensions: string[];
  strategies: Record<string, StrategyBlock>;
  taxonomy: Record<string, string[]>;
  multi_label_enabled?: Record<string, boolean>;
  confidence_threshold?: number;
  human_review_threshold?: number;
  fallback_label?: string;
  position_boost?: boolean;
  keyword_rules_config?: Record<string, Record<string, { patterns: KeywordPattern[] }>>;
  metadata_rules_config?: Record<string, Record<string, { patterns: MetadataPattern[] }>>;
  template_match_config?: Record<string, Record<string, TemplateSignals>>;
  llm_config?: { connection_id?: string; model?: string };
  /** Guardrail profile screening the text sent to the LLM. Top-level; LLM strategy only. */
  GuardrailProfileName?: string;
  hybrid_cascade?: string[];
  [key: string]: unknown;
}

// ─── Results (runtime_status + status) ───────────────────────────────────────

export interface DimensionResult {
  label?: string;
  confidence?: number;
  multi_label?: string[];
  strategy_used?: string;
  requires_review?: boolean;
  fallback_used?: boolean;
  /**
   * Present on every fallback since 2026-10-07: `no rule matched`, `below confidence
   * threshold`, `model answer outside the taxonomy`, `guardrail blocked`,
   * `no text in the pages the profile reads`.
   */
  fallback_reason?: string;
  [key: string]: unknown;
}

/** One metered call. `quantity` is an object, e.g. `{input_tokens, output_tokens}`. */
export interface UsageRow {
  charge_category?: string;
  provider_name?: string;
  model?: string | null;
  quantity?: Record<string, number> | number | null;
  [key: string]: unknown;
}

export interface ClassificationResult {
  status?: string;
  task_id?: string;
  process_name?: string;
  folder_id?: string;
  primary_label?: string;
  primary_confidence?: number;
  overall_confidence?: number;
  requires_review?: boolean;
  fallback_used?: boolean;
  usage?: UsageRow[];
  dimensions?: Record<string, DimensionResult>;
  /** Present on pipeline (`classify`) results — one entry per folder. */
  folders?: ClassificationResult[];
  [key: string]: unknown;
}

/**
 * Poll payload. Runtime status uses `error_message`; the pipeline `status`
 * endpoint uses `message` and adds `folder_ids` — both are read.
 */
export interface ClassificationStatusResponse {
  task_id?: string;
  status?: string;
  result?: ClassificationResult;
  error_message?: string;
  message?: string;
  folder_ids?: string[];
  [key: string]: unknown;
}

export interface SubmitResponse {
  task_id?: string;
  status?: string;
  [key: string]: unknown;
}
