/**
 * The field-definition vocabulary for the headless Search API creation form.
 *
 * Source of truth: `GET /search-api/form-schema?pipeline_name=…`.
 * These types were written against the LIVE response (backend 10.73.88.101:8000,
 * `schema_version: 1`, verified 2026-08-04) — not from prose — so every optional
 * marker below reflects a key the backend actually omits or nulls in practice.
 *
 * ── The principle ────────────────────────────────────────────────────────────
 * The frontend carries ZERO search-specific field knowledge. Sections, fields,
 * controls, options, defaults, bounds, presets, visibility rules and validation
 * messages all arrive here. Adding a field or disabling an agent template is a
 * backend registry edit with no frontend release.
 *
 * ── Division of responsibility ───────────────────────────────────────────────
 * The frontend READS `allowed` but never ENFORCES it. Validation belongs to the
 * backend and reaches the user through the 422 path (see lib/searchFormErrors.ts).
 * `allowed.pattern` / `max_length` may only be used as cosmetic input hints, never
 * as a gate on submit. The single exception the spec permits is "required fields
 * are set" per the schema's own `required` flags.
 *
 * See: FixSummary/requirements/search page/search-api-creation-ui-change-spec.md
 */

// ─────────────────────────────────────────────────────────────────────────────
// Wire shapes
// ─────────────────────────────────────────────────────────────────────────────

/** Every widget the renderer knows how to draw. */
export type SearchControl =
  | 'select'
  | 'slider'
  | 'int'
  | 'float'
  | 'toggle'
  | 'text'
  | 'textarea'
  | 'group';

/** One choice in a `select`. Store-gated choices carry `enabled: false` + a reason. */
export interface SearchOption {
  value: string | number | boolean;
  /** Falls back to `value` when the backend omits it (it does for simple lists). */
  label?: string;
  /** Present on the agent-template cards — its presence promotes the select to a card gallery. */
  description?: string;
  /** Short pill shown on the card (e.g. "Recommended", "Highest cost"). */
  badge?: string;
  /** `false` ⇒ render greyed and non-clickable, never hidden. */
  enabled?: boolean;
  /** Why the option is disabled. Shown as a tooltip. */
  disabled_reason?: string;
  /** Store capability for this option (`native` | `extension` | …). May badge the option. */
  support?: string;
  note?: string;
  /**
   * Spec v13 §7d — values this option configures, as `{field.key: value}`.
   *
   * Verified against the live schema (2026-08-11): the keys are FIELD KEYS, not
   * payload paths. Choosing the option resets every defaulted field and then
   * writes this map; see `applyOptionSets`. Store-gated targets are stripped by
   * the backend before we receive it, so applying it verbatim is always safe.
   */
  sets?: Record<string, unknown> | null;
  /**
   * What this option could not configure on this pipeline, with reasons.
   *
   * Populated only when a store cannot serve something the option's `sets` map
   * wanted (an mssql chunk store and keyword retrieval, say) — empty on an
   * ordinary pipeline, which is why the element shape went unverified until
   * 2026-08-12. Objects, not strings; only `reason` is for display.
   */
  unavailable?: SearchUnavailableTarget[] | null;
}

/**
 * One target an option wanted to set but this pipeline's stores cannot serve.
 *
 * `reason` is server-authored and display-ready. `key` and `value` say which
 * config path was dropped and to what — carried so the UI *can* be smarter later
 * (highlighting the field in question); neither is meant to be rendered.
 */
export interface SearchUnavailableTarget {
  key: string;
  value: unknown;
  reason: string;
}

/** Numeric range for a `slider` / `int` / `float`. */
export interface SearchBounds {
  min: number;
  max: number;
  step?: number;
}

/** A one-click value shown as a segmented button above a slider. */
export interface SearchPreset {
  label: string;
  value: number;
}

/**
 * An instruction to fetch a dropdown's choices at runtime.
 *
 * `endpoint` may contain `{field.key}` placeholders that interpolate from the
 * current form values (the model list depends on the chosen connection profile).
 */
export interface SearchOptionsSource {
  endpoint: string;
  /** Names the array inside the response when it is nested (`"apis"`, `"pipelines"`). */
  items_path?: string;
  /** Property of each item to use as the option value. Omitted ⇒ the item is a bare string. */
  value_key?: string;
  /** Property to use as the visible label. Falls back to the value. */
  label_key?: string;
  /** Extra query parameters to append. */
  params?: Record<string, string | number | boolean>;
  /** Drop the option whose value equals the current form's `name` (self-loop guard). */
  exclude_self?: boolean;
}

/** One row's control inside a `group` field. */
export interface SearchItemField {
  key: string;
  control: SearchControl;
  label?: string;
  help?: string;
  default?: unknown;
  options?: SearchOption[];
  /** Show this cell only while the row's own values satisfy the condition. */
  visible_when?: SearchVisibleWhen;
  /** Read-only: the backend enforces it. Used at most to mark the cell. */
  required_when?: SearchVisibleWhen;
  allowed?: SearchAllowed;
}

/**
 * Control-shaping flags. The backend mirrors `min`/`max`/`step`/`presets`/`options`
 * both here and at the top level of the field; the top-level copies are canonical
 * and this object is read only for the flags that appear nowhere else.
 */
export interface SearchAllowed {
  /** `select`: value is a list of chosen values. */
  multiple?: boolean;
  /** `select`: the user may type a value that is not in the list. */
  allow_custom?: boolean;
  /**
   * `toggle`: this is NOT a boolean value. ON ⇒ include the object at
   * `payload_path`; OFF ⇒ omit that path entirely. Never send a bare boolean.
   */
  presence_toggle?: boolean;
  /** `group`: the per-row controls. */
  item_fields?: SearchItemField[];
  /**
   * `group`: the group is a MAP keyed by this name rather than an array of rows
   * (the adaptive-router category → template map). When absent the group is an
   * array and `payload_path` ends in `[]`.
   */
  keyed_by?: string;
  /** `text` / `textarea`: cosmetic input hints only — never a submit gate. */
  pattern?: string;
  max_length?: number;
  /** Mirrors of the top-level copies. Read the top-level ones instead. */
  min?: number;
  max?: number;
  step?: number;
  presets?: SearchPreset[];
  options?: SearchOption[];
  [flag: string]: unknown;
}

/**
 * Cross-field visibility: `{field_key: value | [values]}`, AND across entries.
 *
 * Presentation only — a hidden field is neither rendered nor submitted. Whether
 * its absence is an error remains the backend's call.
 */
export type SearchVisibleWhen = Record<string, unknown>;

/** One field in the search form. */
export interface SearchField {
  /** Stable identity used for values, visibility and React keys (e.g. `agent.llm_model`). */
  key: string;
  /** Which section this field renders under — matches a `SearchSection.key`. */
  section: string;
  /**
   * Where the value is written in the request body (`agent_config.llm.llm_model`).
   * A trailing `[]` marks an array target. This is ALSO the key the backend uses
   * to address validation errors.
   */
  payload_path: string;
  label?: string;
  help?: string | null;
  control: SearchControl;
  required?: boolean;
  default?: unknown;
  visible_when?: SearchVisibleWhen | null;
  /**
   * Spec v13 §7c — same shape as `visible_when`, opposite effect: while it holds
   * the field renders DISABLED with its `note`, and any value already set is
   * still submitted. For facts only the form knows (what the user has selected);
   * `enabled: false` remains the server's pre-resolved gate.
   */
  disabled_when?: SearchVisibleWhen | null;
  options_source?: SearchOptionsSource | null;
  allowed?: SearchAllowed | null;
  /** Field-level gate (store capability). `false` ⇒ render disabled with `note`. */
  enabled?: boolean;
  /** Store support level for the whole field (`native` | `extension`). */
  support?: string | null;
  /** Why the field is gated, or an advisory shown beside it. */
  note?: string | null;
  bounds?: SearchBounds | null;
  presets?: SearchPreset[] | null;
  options?: SearchOption[] | null;
}

/** An accordion section. Fields point at these by `key`. */
export interface SearchSection {
  key: string;
  label: string;
  sort_order: number;
}

/** A scope dimension the pipeline's export profile declares as available. */
export interface SearchScopeField {
  name: string;
  source: string;
  metadata_key: string | null;
  data_type: string;
  built_in: boolean;
  description: string | null;
}

/**
 * What the vector collection was actually built with (spec v2 addendum §2).
 *
 * Read-only facts, never editable here — the build-time choices live on the export
 * profile. `null` when the backend cannot determine them. When `compression` is
 * `"none"` the schema itself greys the rescore field with a reason, so the frontend
 * draws no conclusions from these values; it only displays them.
 */
export interface SearchIndexFacts {
  index_type?: 'graph' | 'exact' | string;
  compression?: 'none' | 'balanced' | 'compact' | string;
  metric?: 'cosine' | 'dot' | 'euclid' | string;
}

/** Read-only context about the pipeline backing this API. */
export interface SearchPipelineInfo {
  pipeline_name: string;
  pipeline_id?: string;
  export_profile_name?: string;
  vector_store?: string;
  chunk_store?: string;
  use_separate_chunk_store?: boolean;
  embedding_provider?: string;
  embedding_model?: string;
  embedding_dimensions?: number;
  /** Spec v2 addendum §2. Absent on backends that predate it. */
  index_facts?: SearchIndexFacts | null;
}

/** The whole form definition. */
export interface SearchFormSchema {
  schema_version: number;
  pipeline: SearchPipelineInfo;
  sections: SearchSection[];
  /** Flat list — fields carry their own `section`, they are not nested under it. */
  fields: SearchField[];
  scope_fields: SearchScopeField[];
}

/** The form's value map, keyed by `SearchField.key`. */
export type SearchFormValues = Record<string, unknown>;

// ─────────────────────────────────────────────────────────────────────────────
// Helpers — pure schema reading. No validation, no business rules.
// ─────────────────────────────────────────────────────────────────────────────

/** Turn `agent.llm_model` into `Llm Model` for a fallback label. */
export function humanizeKey(key: string): string {
  const last = key.split('.').pop() ?? key;
  return last
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** The label to show for a field. */
export function fieldLabel(field: Pick<SearchField, 'key' | 'label'>): string {
  return field.label?.trim() || humanizeKey(field.key);
}

/** The label to show for one option. Bare-value options label themselves. */
export function optionLabel(option: SearchOption): string {
  return option.label?.trim() || String(option.value);
}

/** An option is clickable unless the backend explicitly disabled it. */
export function isOptionEnabled(option: SearchOption): boolean {
  return option.enabled !== false;
}

/** A field is editable unless the backend explicitly gated it. */
export function isFieldEnabled(field: Pick<SearchField, 'enabled'>): boolean {
  return field.enabled !== false;
}

/** True when the select should render as a card gallery rather than a dropdown. */
export function isCardGallery(options: SearchOption[] | null | undefined): boolean {
  return !!options?.some((o) => o.description || o.badge);
}

/**
 * An optional single-choice select — the user may set it back to "none".
 *
 * Keyed off `required`/`control` only, never field names: every optional select
 * (guardrail profiles, agent LLM connection, graph embedding profile, …) behaves
 * the same. Multi-selects are excluded — deselecting every option already clears.
 */
export function canClear(field: SearchField): boolean {
  return field.control === 'select' && field.required !== true && !field.allowed?.multiple;
}

/**
 * A toggle whose job is to include/omit an object rather than carry a boolean.
 * ON ⇒ the object at `payload_path` is written; OFF ⇒ that path is omitted.
 */
export function isPresenceToggle(field: SearchField): boolean {
  return field.control === 'toggle' && field.allowed?.presence_toggle === true;
}

/** A `group` whose value is a map keyed by `allowed.keyed_by`, not an array of rows. */
export function isKeyedGroup(field: SearchField): boolean {
  return field.control === 'group' && typeof field.allowed?.keyed_by === 'string';
}

/**
 * Evaluate a `visible_when` condition against the current values.
 *
 * `{key: value}` must match; `{key: [a, b]}` matches any of them; multiple
 * entries are ANDed. Returns `true` when there is no condition.
 */
export function evaluateVisibleWhen(
  condition: SearchVisibleWhen | null | undefined,
  values: SearchFormValues,
): boolean {
  if (!condition || typeof condition !== 'object') return true;

  return Object.entries(condition).every(([key, expected]) => {
    const actual = values[key];
    const matches = (want: unknown) => {
      // Loose compare so a schema's `true` matches a stored `"true"`, which the
      // backend's own config round-trip can produce.
      if (typeof want === 'boolean') return Boolean(actual) === want;
      return String(actual ?? '') === String(want ?? '');
    };
    return Array.isArray(expected) ? expected.some(matches) : matches(expected);
  });
}

/**
 * True while the field's own `disabled_when` holds.
 *
 * The presence check is load-bearing: `evaluateVisibleWhen` returns `true` for an
 * absent condition — right for visibility, exactly wrong here. Without it every
 * field on the form would disable itself.
 */
export function isDisabledByCondition(
  field: Pick<SearchField, 'disabled_when'>,
  values: SearchFormValues,
): boolean {
  return !!field.disabled_when && evaluateVisibleWhen(field.disabled_when, values);
}

/**
 * Whether `field.note` should be shown right now.
 *
 * A note means two different things depending on which gate attached it, and the
 * live schema carries both on the same section:
 *
 *   enabled: false        the STORE reason ("pg_trgm is not installed") — always
 *                         true, so always shown.
 *   disabled_when         the MODE reason ("not applied in Semantic mode") — only
 *                         true while the condition holds, so shown only then.
 *                         Otherwise it sits under a live control contradicting it.
 *
 * A field carrying both shows the server's note, per the spec.
 */
export function shouldShowNote(field: SearchField, values: SearchFormValues): boolean {
  if (!field.note) return false;
  if (!isFieldEnabled(field)) return true;
  if (field.disabled_when) return isDisabledByCondition(field, values);
  return true;
}

/** Every field key any of this field's options writes through `sets`. */
function optionSetTargets(field: SearchField): string[] {
  const options = field.options ?? field.allowed?.options ?? [];
  const targets: string[] = [];
  for (const option of options) {
    for (const key of Object.keys(option.sets ?? {})) {
      if (!targets.includes(key)) targets.push(key);
    }
  }
  return targets;
}

/**
 * The values that result from choosing `optionValue`, applying its `sets` map.
 * Returns `null` when the chosen option configures nothing — the caller then
 * does an ordinary single-field write.
 *
 * Reset-then-apply, per spec §7d: selecting an architecture must leave the form
 * showing THAT architecture, not the previous one plus leftovers. So every field
 * declaring a `default` goes back to it first, and the `sets` targets that have
 * no default to return to are cleared outright (`agent.template` is the only one
 * today — derived from the option list, so a fifth architecture costs nothing).
 *
 * The 16 fields with no default are untouched, which is what protects the API
 * name, the pipeline, authored scope rows and the guardrail profiles.
 *
 * This must be applied as ONE write. Applying the entries one at a time against
 * a single-key setter would land only the last of them.
 */
export function applyOptionSets(
  schema: SearchFormSchema,
  values: SearchFormValues,
  field: SearchField,
  optionValue: unknown,
): SearchFormValues | null {
  const options = field.options ?? field.allowed?.options ?? [];
  const option = options.find((o) => String(o.value) === String(optionValue));
  const sets = option?.sets;
  if (!sets || Object.keys(sets).length === 0) return null;

  const declared = new Map(schema.fields.map((f) => [f.key, f]));
  const next: SearchFormValues = { ...values, ...buildDefaultValues(schema) };

  for (const target of optionSetTargets(field)) {
    const targetField = declared.get(target);
    if (targetField && (targetField.default === undefined || targetField.default === null)) {
      delete next[target];
    }
  }

  next[field.key] = optionValue;

  for (const [key, value] of Object.entries(sets)) {
    // Registry drift: never throw, but never swallow it silently either.
    if (!declared.has(key)) {
      console.warn(
        `[search-form] option "${String(option.value)}" sets unknown field "${key}" — skipped`,
      );
      continue;
    }
    next[key] = value;
  }

  return next;
}

/** Fields that should currently be drawn, in schema order. */
export function visibleFields(
  schema: SearchFormSchema,
  values: SearchFormValues,
): SearchField[] {
  return schema.fields.filter((f) => evaluateVisibleWhen(f.visible_when, values));
}

/**
 * Section keys that fields point at but `sections[]` never declares.
 *
 * This should always be empty. It is not: the backend shipped the three
 * `semantic.*` fields (spec v2 addendum §1) without adding the `semantic` row to
 * `sections[]`, so a renderer that trusts `sections[]` alone drops three fields the
 * backend is actively serving — invisibly. Tracked as BE-6.
 *
 * Callers use this to warn; `visibleSections` renders them anyway.
 */
export function orphanSectionKeys(schema: SearchFormSchema): string[] {
  const declared = new Set(schema.sections.map((s) => s.key));
  const seen = new Set<string>();
  const orphans: string[] = [];

  for (const field of schema.fields) {
    if (declared.has(field.section) || seen.has(field.section)) continue;
    seen.add(field.section);
    orphans.push(field.section);
  }

  return orphans;
}

/**
 * Sections in `sort_order`, dropping any that currently have no visible field.
 *
 * Undeclared sections are synthesized and appended rather than dropped. A field the
 * backend serves must always be reachable: silently losing one is the worst failure
 * mode for a schema renderer, because nothing on screen says anything is missing.
 * A synthesized section is marked `synthesized: true` so the UI can flag it.
 */
export function visibleSections(
  schema: SearchFormSchema,
  values: SearchFormValues,
): Array<{ section: SearchSection; fields: SearchField[]; synthesized?: boolean }> {
  const shown = visibleFields(schema, values);

  const declared = [...schema.sections]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((section) => ({
      section,
      fields: shown.filter((f) => f.section === section.key),
    }));

  const lastOrder = schema.sections.reduce((max, s) => Math.max(max, s.sort_order), 0);
  const synthesized = orphanSectionKeys(schema).map((key, index) => ({
    section: { key, label: humanizeKey(key), sort_order: lastOrder + index + 1 },
    fields: shown.filter((f) => f.section === key),
    synthesized: true,
  }));

  return [...declared, ...synthesized].filter((entry) => entry.fields.length > 0);
}

/**
 * Initial values from the schema's own `default`s.
 *
 * `null` defaults are treated as "no value" so an untouched field is omitted from
 * the payload — the spec requires we submit only what the user actually set.
 */
export function buildDefaultValues(schema: SearchFormSchema): SearchFormValues {
  const values: SearchFormValues = {};
  for (const field of schema.fields) {
    if (field.default !== undefined && field.default !== null) {
      values[field.key] = field.default;
    }
  }
  return values;
}

/**
 * Keep the values that still make sense after the schema is re-fetched (the user
 * switched pipeline). Values whose key the new schema no longer declares are
 * dropped; the caller can report what was lost.
 */
export function carryOverValues(
  nextSchema: SearchFormSchema,
  previous: SearchFormValues,
): { values: SearchFormValues; dropped: string[] } {
  const declared = new Set(nextSchema.fields.map((f) => f.key));
  const values: SearchFormValues = {};
  const dropped: string[] = [];

  for (const [key, value] of Object.entries(previous)) {
    if (declared.has(key)) values[key] = value;
    else dropped.push(key);
  }

  return { values, dropped };
}

/**
 * Required fields that are currently visible but still empty.
 *
 * This is the ONLY client-side gate the spec allows, and it is driven entirely by
 * the schema's own `required` flags — it composes no validation wording of its own.
 */
export function missingRequiredFields(
  schema: SearchFormSchema,
  values: SearchFormValues,
): SearchField[] {
  return visibleFields(schema, values).filter((field) => {
    if (!field.required) return false;
    // A field the user cannot type into must never block the submit — that is a
    // deadlock with no way out. If the backend still needs it, its 422 says so.
    if (!isFieldEnabled(field) || isDisabledByCondition(field, values)) return false;
    const value = values[field.key];
    if (value === undefined || value === null || value === '') return true;
    return Array.isArray(value) && value.length === 0;
  });
}
