// check_type is open-ended (backend-driven) — string is correct
export type CheckType = string;

// "flag" was removed 2026-09-10 (guardrails-flag-mode-removal). A policy saved
// before then may still carry it — see findLegacyIssues() in guardrailsCatalog.
export type CheckMode = "redact" | "block" | "allow";
export type CheckDirection = "input" | "output" | "both";

/** A single field row in the structured_output SchemaBuilder. */
export interface SchemaField {
  name: string;
  type: "string" | "number" | "integer" | "boolean" | "object" | "array";
  required: boolean;
}

/** A single PII redaction-operator row (rows ↔ presidio operators object). */
export interface PiiOperator {
  entity: string;
  type: "mask" | "replace" | "redact" | "hash" | "keep";
  masking_char?: string;
  chars_to_mask?: number;
  from_end?: boolean;
  new_value?: string;
}

/**
 * FieldDescriptor — drives one config control in the dynamic form.
 * Comes from the backend `fields[]` array on each CatalogEngine.
 */
export interface FieldDescriptor {
  name: string;
  label: string;
  widget:
    | "text"
    | "number"
    | "slider"
    | "toggle"
    | "select"
    | "chips"
    | "regex_list"
    | "json_schema_builder"
    | "pii_operators"
    | "connection_profile";
  default?: unknown;
  help?: string;
  required?: boolean;
  placeholder?: string;
  section?: string;
  advanced?: boolean;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: Array<string | { value: string; label: string; description?: string }>;
  visible_if?: { field: string; equals: unknown };
}

export interface GuardrailCheck {
  check_type: CheckType;
  direction: CheckDirection;
  mode: CheckMode;
  config: Record<string, unknown>;
}

/**
 * Every screening failure now fails closed (guardrails-failmode-fix), so the old
 * `fail_mode` / `fail_open_on_timeout` keys are gone — the backend ignores them
 * and the editor no longer sends them.
 */
export interface GuardrailPolicy {
  name: string;
  description?: string;
  config: {
    timeout_ms: number;
    checks: GuardrailCheck[];
  };
}

/**
 * CatalogEngine — fully headless. Everything needed for rendering comes from
 * the backend `GET /guardrails/checks` response.
 */
export interface CatalogEngine {
  check_type: CheckType;
  modes: CheckMode[];
  ready?: boolean;
  requires_llm?: boolean;
  group?: string;
  display_order?: number;
  label?: string;
  description?: string;
  summary?: string;
  technique?: string;
  latency_class?: "instant" | "fast" | "slow";
  egress?: "local" | "external_llm";
  recommended_directions?: CheckDirection[];
  example?: string;
  limitations?: string;
  license?: string;
  test_sample?: string;
  fields?: FieldDescriptor[];
}

export interface GuardrailCatalog {
  enabled: boolean;
  groups?: string[];
  engines: CatalogEngine[];
}

/** Test result from `POST /guardrails/test` */
export interface TestDecision {
  check_type: string;
  action: string;
  score?: number;
  details?: Record<string, unknown>;
}

export interface TestResultItem {
  verdict: string;
  transformed_text?: string | null;
  decisions?: TestDecision[];
}

export interface TestResult {
  verdict: string;
  results?: TestResultItem[];
  elapsed_ms?: number;
  // legacy flat shape (backwards compat)
  check_type?: string;
  direction?: string;
  matched?: string[];
  redacted?: string;
  reason?: string;
  latency_ms?: number;
  request_id?: string;
  [key: string]: unknown;
}

export interface GuardrailEvent {
  id: number;
  occurred_at: string;
  run_id?: string | null;
  enforcement_point?: string | null;
  profile_name?: string | null;
  check_type?: string | null;
  direction?: string | null;
  action?: string | null;
  score?: number | null;
  details?: Record<string, unknown> | null;
  caller?: string | null;
  trace_id?: string | null;
  [key: string]: unknown;
}

/** Distinct filter values from `GET /guardrails/events/facets` */
export interface EventsFacets {
  actions: string[];
  enforcement_points: string[];
  check_types: string[];
  profile_names: string[];
}

/** Deep-link config from `GET /config/observability` */
export interface ObservabilityConfig {
  available: boolean;
  logs_url_template?: string;
  trace_url_template?: string;
  metric_url_template?: string;
}

export interface LlmConnectionProfile {
  name: string;
  profile_name?: string;
  category?: string;
  provider?: string;
  model?: string;
  [key: string]: unknown;
}

/**
 * `POST /guardrails/checks/sync` response. Sync no longer switches new checks on:
 * `captured_not_offered` lists checks that were found but are still off, and so
 * are not offered in the policy editor until an admin enables them.
 * Legacy `synced` / `total_engines` kept for older backends.
 */
export interface SyncResponse {
  enabled?: boolean;
  added?: number | string[];
  total?: number;
  captured_not_offered?: number | string[];
  synced?: number;
  total_engines?: number;
  [key: string]: unknown;
}

/** One entry of a 400 save error: `detail: [{ field, code, message }]`. */
export interface GuardrailFieldError {
  /** e.g. `checks[2].check_type`, `checks[0].config.entites` */
  field?: string | null;
  /** `unknown_check_type` | `unknown_config_key` | … */
  code?: string;
  message: string;
}

/** Registry row for Catalog Admin (Screen E) */
export interface RegistryRow {
  check_type: string;
  enabled: boolean;
  display_order?: number;
  group_label?: string;
  label?: string;
  help?: string;
  field_overrides?: Record<string, { default?: unknown; label?: string; help?: string; hidden?: boolean }>;
  scope?: string;
}
