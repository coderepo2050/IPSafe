/**
 * The field-definition vocabulary for headless profile forms (FE-2).
 *
 * These types model what the backend serves as the form definition. Today the
 * source is `GET /profiles/listcapability?capability_type=X`, which already
 * returns `capability_schema.input_fields` — the thin `{type, required,
 * options?, description}` shape. The backend's phase P2/P3 enriches the SAME
 * keys with render hints (`label`, `help`, `group`, `order`, `when`,
 * `connection_category`, `item_schema`, `properties`), and phase P4 moves it to
 * `GET /profiles/form-schema`.
 *
 * Every enrichment key is therefore optional here: the renderer works against
 * today's thin schema and lights up automatically as the backend enriches it,
 * with no component changes.
 *
 * IMPORTANT — division of responsibility:
 * The frontend READS `validation` but never ENFORCES it. Validation is the
 * backend's job and is surfaced through the 422 path (see lib/profileErrors.ts).
 * `validation` may only be used for cosmetic hints (an input `maxlength`, a
 * number `step`), never as a gate on save.
 *
 * See: FixSummary/requirements/profile pages/headless-profile-FRONTEND-only.md §2.3
 */

/** Every widget the renderer knows how to draw. */
export type ProfileFieldType =
  | 'string'
  | 'text'
  | 'integer'
  | 'number'
  | 'boolean'
  | 'select'
  /**
   * A checkbox set over a FIXED option list, saved as an array of the chosen
   * values. Distinct from `array`, which is a free-form add/remove repeater —
   * a multiselect can only ever hold values the schema already offers.
   *
   * Options may be static (`options`) or resolved at render time from a sibling
   * field via `options_from` (e.g. `entity_types` offers whichever types the
   * currently selected `ontology_pack` declares).
   */
  | 'multiselect'
  | 'db_identifier'
  | 'connection_profile'
  | 'model'
  | 'secondary_option'
  | 'object'
  | 'array'
  | 'json';

/** `required` tri-state. Legacy schemas send a plain boolean. */
export type ProfileFieldRequired = 'always' | 'optional' | 'conditional';

/**
 * Cross-field condition: show (and, when `required: 'conditional'`, require)
 * this field only while another field holds a given value.
 *
 * Two spellings are supported because the backend documents both:
 *   - the operator form `{field, op, value}` (matches the Workflow Designer's
 *     existing `WhenClause`), and
 *   - the shorthand map `{"DoclingDoPictureDescription": true}` used in the
 *     source requirement's example.
 */
export interface ProfileWhenClause {
  field: string;
  op?: 'exists' | 'absent' | 'eq' | 'neq' | 'in';
  value?: unknown;
}

export type ProfileWhen = ProfileWhenClause | Record<string, unknown>;

/** A static dropdown choice. Backends send either a bare string or an object. */
export type ProfileFieldOption = string | number | { label?: string; value: string | number; description?: string };

/**
 * Machine-readable validation rules. READ-ONLY to the frontend — see the module
 * note above. Typed so cosmetic hints can be picked off without `any`.
 */
export interface ProfileFieldValidation {
  pattern?: string;
  min?: number;
  max?: number;
  min_length?: number;
  max_length?: number;
  reference_exists?: string;
  [rule: string]: unknown;
}

/** One field in a profile form. */
export interface ProfileFieldSpec {
  /** Picks the widget. The only key the backend always sends. */
  type: ProfileFieldType | string;
  /** Visible label. Falls back to a humanised key when absent. */
  label?: string;
  /** Helper text under the field. `description` is the legacy spelling. */
  help?: string;
  description?: string;
  /** Section heading to group this field under. */
  group?: string;
  /** Sort position within the form / section. */
  order?: number;
  /** Initial value when creating a new profile. */
  default?: unknown;
  /** `true`/`false` accepted for backwards compatibility with thin schemas. */
  required?: ProfileFieldRequired | boolean;
  /** Legacy flags some workers emit instead of `required`. */
  required_always?: boolean;
  /** Show / require only when this condition holds. */
  when?: ProfileWhen;
  /** Static dropdown choices (`select`). */
  options?: ProfileFieldOption[];
  /**
   * The other spelling of `options`, and the one several workers actually emit:
   * an enum list carried on a plain scalar field, e.g. the Export profile's
   *
   *   "IndexType": {"type": "string", "allowed": ["graph", "exact"], "default": "graph"}
   *
   * A field like this IS a dropdown — the backend has already said which values
   * are legal. Treating it as free text (which is what happens if only `options`
   * is understood) throws that away and lets the user type anything.
   * See `fieldOptions` and `effectiveFieldType`.
   */
  allowed?: ProfileFieldOption[];
  /** Dynamic dropdown source (`connection_profile` / `model` / `secondary_option`). */
  options_source?: string;
  /**
   * Options that depend on a sibling field's current value (`select` /
   * `multiselect`). Kept as plain data so the widget stays generic: the caller
   * builds the map from whatever the backend served, and the renderer only
   * looks it up. Falls back to `options` when the sibling holds no value or the
   * map has no entry for it.
   */
  options_from?: {
    /** Sibling field key whose value picks the option list. */
    field: string;
    /** Sibling value -> the options to offer. */
    map: Record<string, ProfileFieldOption[]>;
  };
  /** Which connection category to filter the picker by (e.g. `openai`, `aws`). */
  connection_category?: string;
  /** For `model` fields — the sibling field naming the chosen connection. */
  connection_field?: string;
  /**
   * Which column of the chosen connection to store. Defaults to `name`, which is
   * what every profile page has always saved. A field literally named
   * `connection_id` sets `connection_id` instead. Presentation is unaffected —
   * the dropdown shows the profile name either way.
   */
  connection_value?: 'name' | 'connection_id';
  /** For `array` fields — the shape of each element. */
  item_schema?: ProfileFieldSpec;
  /** For `object` fields — the sub-fields. */
  properties?: Record<string, ProfileFieldSpec>;
  /** Read-only to the frontend. Cosmetic hints only. */
  validation?: ProfileFieldValidation;
  /** Placeholder text, when the backend supplies one. */
  placeholder?: string;
  /** Field is managed elsewhere and rendered read-only. */
  locked?: boolean;
  /** Field exists in the payload but is never shown (e.g. queue routing keys). */
  implicit?: boolean;
  /** Marks the field the backend uses to route to a Celery queue. */
  queue_routing?: boolean;
}

/** The form definition: a map of field key -> field spec. */
export type ProfileInputFields = Record<string, ProfileFieldSpec>;

/** The schema object carried on each capability row. */
export interface ProfileCapabilitySchema {
  worker?: string;
  version?: string;
  input_fields?: ProfileInputFields;
  output_fields?: ProfileInputFields;
  [key: string]: unknown;
}

/**
 * A resolved field ready to render: the spec plus the key it lives under and
 * the dotted path used to address it in an error body (`Filters.PII`).
 */
export interface ResolvedProfileField {
  key: string;
  /** Dotted address used for error lookup — equals `key` at the top level. */
  path: string;
  spec: ProfileFieldSpec;
}

/** A group of fields rendered under one section heading. */
export interface ProfileFieldGroup {
  /** `null` for fields the schema left ungrouped. */
  name: string | null;
  fields: ResolvedProfileField[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers — pure schema reading. No validation, no business rules.
// ─────────────────────────────────────────────────────────────────────────────

/** Turn `ChunkOverlap` / `chunk_overlap` into `Chunk Overlap` for a fallback label. */
export function humanizeFieldKey(key: string): string {
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** The label to show for a field. */
export function fieldLabel(key: string, spec: ProfileFieldSpec): string {
  return spec.label?.trim() || humanizeFieldKey(key);
}

/** The helper text to show under a field, if any. */
export function fieldHelp(spec: ProfileFieldSpec): string | undefined {
  const text = spec.help ?? spec.description;
  return typeof text === 'string' && text.trim() ? text : undefined;
}

/**
 * The enum a field offers, under either spelling the backend uses.
 *
 * `options` is the documented key; `allowed` is what several capability schemas
 * actually emit. Both mean the same thing: this field's value must be one of these.
 */
export function fieldOptions(spec: ProfileFieldSpec): ProfileFieldOption[] | undefined {
  if (Array.isArray(spec.options) && spec.options.length > 0) return spec.options;
  if (Array.isArray(spec.allowed) && spec.allowed.length > 0) return spec.allowed;
  return undefined;
}

/** Scalar declarations that should become a dropdown once an enum is present. */
const ENUMERABLE_SCALAR_TYPES = new Set(['string', 'db_identifier', 'integer', 'number']);

/**
 * The widget a field should actually render as.
 *
 * Normally this is just `spec.type`. The one correction: a scalar field that
 * carries an enum is a dropdown, whichever key the enum arrived under. Without
 * this, `{"type": "string", "allowed": [...]}` renders as a free-text box and the
 * backend's own list of legal values is silently discarded — which is exactly what
 * happened to the Export profile's Index Type / Compression / Search Type fields.
 *
 * Fields that already declare a richer widget (`select`, `connection_profile`,
 * `model`, `object`, …) are returned unchanged.
 */
export function effectiveFieldType(spec: ProfileFieldSpec): ProfileFieldType | string {
  if (ENUMERABLE_SCALAR_TYPES.has(spec.type) && fieldOptions(spec)) return 'select';
  return spec.type;
}

/** Normalise the several `required` spellings into the tri-state. */
export function fieldRequired(spec: ProfileFieldSpec): ProfileFieldRequired {
  if (spec.required_always) return 'always';
  if (spec.required === true) return 'always';
  if (spec.required === false) return 'optional';
  if (spec.required === 'always' || spec.required === 'conditional' || spec.required === 'optional') {
    return spec.required;
  }
  return 'optional';
}

/** Normalise both `when` spellings into a list of clauses that must all hold. */
export function normalizeWhen(when: ProfileWhen | undefined): ProfileWhenClause[] {
  if (!when || typeof when !== 'object') return [];

  // Operator form: { field, op, value }
  if (typeof (when as ProfileWhenClause).field === 'string') {
    const clause = when as ProfileWhenClause;
    return [{ field: clause.field, op: clause.op ?? 'eq', value: clause.value }];
  }

  // Shorthand map form: { "SomeSiblingField": true }
  return Object.entries(when as Record<string, unknown>).map(([field, value]) => ({
    field,
    op: 'eq' as const,
    value,
  }));
}

/**
 * Evaluate a field's `when` condition against the current form values.
 * Returns `true` when there is no condition.
 *
 * This is presentation logic (show/hide), not validation — a hidden field is
 * simply not rendered; whether its absence is an error remains the backend's call.
 */
export function evaluateWhen(
  when: ProfileWhen | undefined,
  values: Record<string, unknown>,
): boolean {
  const clauses = normalizeWhen(when);
  if (clauses.length === 0) return true;

  return clauses.every(({ field, op, value }) => {
    const actual = values[field];
    switch (op) {
      case 'exists':
        return actual !== undefined && actual !== null && actual !== '';
      case 'absent':
        return actual === undefined || actual === null || actual === '';
      case 'neq':
        return actual !== value;
      case 'in':
        return Array.isArray(value) && value.includes(actual as never);
      case 'eq':
      default:
        // Loose compare so a schema's `true` matches a stored `"true"`, which
        // the backend's own config round-trip can produce.
        if (typeof value === 'boolean') return Boolean(actual) === value;
        return String(actual ?? '') === String(value ?? '');
    }
  });
}

/**
 * Order fields by the schema's `order`, then by label, and bucket them into
 * `group` sections. Fields without a group land in a single leading `null` group
 * so a schema that declares no groups renders as one flat form — which is what
 * the pages look like today.
 */
export function groupFields(fields: ResolvedProfileField[]): ProfileFieldGroup[] {
  const sorted = [...fields].sort((a, b) => {
    const ao = a.spec.order ?? Number.MAX_SAFE_INTEGER;
    const bo = b.spec.order ?? Number.MAX_SAFE_INTEGER;
    if (ao !== bo) return ao - bo;
    return fieldLabel(a.key, a.spec).localeCompare(fieldLabel(b.key, b.spec));
  });

  const groups: ProfileFieldGroup[] = [];
  const index = new Map<string | null, ProfileFieldGroup>();

  for (const field of sorted) {
    const name = field.spec.group?.trim() || null;
    let group = index.get(name);
    if (!group) {
      group = { name, fields: [] };
      index.set(name, group);
      groups.push(group);
    }
    group.fields.push(field);
  }

  return groups;
}

/**
 * Build the initial values for a form: every field's `default` from the schema,
 * then the saved config merged over the top (edit mode).
 *
 * Saved keys the schema does not declare are preserved so they round-trip
 * untouched on save — the backend owns the full config object, not the form.
 */
export function buildInitialValues(
  inputFields: ProfileInputFields,
  savedConfig?: Record<string, unknown> | null,
): Record<string, unknown> {
  const values: Record<string, unknown> = {};

  for (const [key, spec] of Object.entries(inputFields)) {
    if (spec.default !== undefined) {
      values[key] = spec.default;
    } else if (spec.type === 'object' && spec.properties) {
      values[key] = buildInitialValues(spec.properties);
    } else if (spec.type === 'array') {
      values[key] = [];
    }
  }

  if (savedConfig) {
    for (const [key, value] of Object.entries(savedConfig)) {
      if (value === undefined) continue;
      const spec = inputFields[key];
      // Merge object sub-forms rather than replacing, so a saved config that
      // omits a sub-key keeps that sub-key's schema default.
      if (
        spec?.type === 'object' &&
        spec.properties &&
        value &&
        typeof value === 'object' &&
        !Array.isArray(value)
      ) {
        values[key] = {
          ...(values[key] as Record<string, unknown> | undefined),
          ...(value as Record<string, unknown>),
        };
      } else {
        values[key] = value;
      }
    }
  }

  return values;
}

/** Fields the renderer must never draw (payload plumbing, not user input). */
export function isHiddenField(spec: ProfileFieldSpec): boolean {
  return spec.implicit === true || spec.queue_routing === true;
}

/** Resolve a raw `input_fields` map into renderable, visible fields. */
export function resolveFields(
  inputFields: ProfileInputFields | undefined,
  pathPrefix = '',
): ResolvedProfileField[] {
  if (!inputFields) return [];
  return Object.entries(inputFields)
    .filter(([, spec]) => spec && typeof spec === 'object' && !isHiddenField(spec))
    .map(([key, spec]) => ({
      key,
      path: pathPrefix ? `${pathPrefix}.${key}` : key,
      spec,
    }));
}
