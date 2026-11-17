/**
 * Shared reader for the backend's `strategy-catalog` descriptors.
 *
 * Two endpoints serve the same descriptor shape today:
 *
 *   GET /entity-extraction/strategy-catalog
 *   GET /kg-export/strategy-catalog
 *
 * Both answer `{config_fields: [{name, type, values?, source?, required?,
 * required_when?, default?, min?, max?, connection_category?, description?}]}`,
 * using their OWN field vocabulary (`enum` / `bool` / `int` / `number` /
 * `multiselect` / `connection` / `string`) rather than the widget vocabulary
 * `<ProfileFormRenderer>` speaks.
 *
 * This module owns that translation once, so a third descriptor endpoint costs a
 * hook and nothing else. Domain-specific behaviour (entity-extraction's
 * pack-scoped type list, its gazetteer reveal) stays in the domain's own file and
 * is applied through the `refine` callback.
 *
 * ── The rule this module obeys ──────────────────────────────────────────────
 * It contributes NO displayed text of its own. Labels are derived from the
 * backend's field names by `humanizeFieldKey`, help is the backend's
 * `description` verbatim, options and defaults are the backend's. Bounds become
 * cosmetic input hints only — the backend's 422 is what actually rejects a value.
 */

import type {
  ProfileFieldOption,
  ProfileFieldSpec,
  ProfileInputFields,
} from '@/types/profileSchema';

/** One configurable field, as a strategy catalog describes it. */
export interface StrategyCatalogField {
  name: string;
  type?: string;
  /** Inline choices, for an `enum` that does not point at a catalog list. */
  values?: Array<string | number>;
  /** Names a catalog list to draw choices from. */
  source?: string;
  required?: boolean;
  /** A backend expression, e.g. `engine == 'llm'`. Read for display only. */
  required_when?: string;
  default?: unknown;
  min?: number;
  max?: number;
  connection_category?: string;
  description?: string;
  /** For `type: "profile"`: the saved-profile type to pick from (e.g. `kg_scope`). */
  profile_type?: string;
}

/** Map the catalog's field vocabulary onto a renderable widget type. */
export function widgetForCatalogField(field: StrategyCatalogField): ProfileFieldSpec['type'] {
  switch (field.type) {
    case 'enum':
      return 'select';
    case 'bool':
      return 'boolean';
    case 'int':
      return 'integer';
    case 'number':
      return 'number';
    case 'multiselect':
      return 'multiselect';
    case 'connection':
      return 'connection_profile';
    // A reference to another saved profile, e.g. graph_scope -> kg_scope.
    case 'profile':
      return 'select';
    default:
      return 'string';
  }
}

export interface CatalogAdapterOptions {
  /**
   * Description to use when the catalog itself does not carry one — typically
   * the matching `listcapability` field's `description`. Never a hand-written
   * fallback: a field nobody describes simply shows no help.
   */
  descriptionFor?: (name: string) => string | undefined;
  /** Resolve a field's `source` into concrete options. */
  optionsFor?: (field: StrategyCatalogField) => ProfileFieldOption[] | undefined;
  /** Saved profile names per profile type, for `type: "profile"` fields. */
  profileOptions?: Record<string, string[]>;
  /**
   * Which column of a chosen connection a `connection` field stores.
   *
   * Defaults to `name`, which is what every profile page has always saved and
   * what the one real backend-written `kg_export` profile contains
   * (`{"connection_id": "neo4j"}` — the profile name, not its UUID). Pass
   * `connection_id` only where the backend documents the field as holding an id.
   */
  connectionValue?: 'name' | 'connection_id';
  /** Last pass: attach dynamic options, conditional visibility, etc. */
  refine?: (field: StrategyCatalogField, spec: ProfileFieldSpec) => void;
}

/**
 * Turn a catalog's `config_fields` into a form definition.
 *
 * Ordering is the catalog's own array order — not a sequence chosen here.
 */
export function catalogFieldsToInputFields(
  configFields: StrategyCatalogField[] | undefined,
  options: CatalogAdapterOptions = {},
): ProfileInputFields {
  if (!configFields?.length) return {};

  const fields: ProfileInputFields = {};

  configFields.forEach((field, index) => {
    if (!field?.name) return;

    const type = widgetForCatalogField(field);

    const spec: ProfileFieldSpec = {
      type,
      // `required: true` is a hard requirement. A field the catalog gates with
      // `required_when` is conditional — the backend decides whether it is
      // satisfied; we only stop marking it with a plain `*`.
      required: field.required ? 'always' : field.required_when ? 'conditional' : 'optional',
      description: field.description ?? options.descriptionFor?.(field.name),
      order: index,
    };

    if (field.default !== undefined) spec.default = field.default;

    const resolved =
      (Array.isArray(field.values) && field.values.length > 0
        ? field.values.map((v) => String(v))
        : undefined) ??
      (field.type === 'profile' && field.profile_type
        ? options.profileOptions?.[field.profile_type]
        : undefined) ??
      options.optionsFor?.(field);
    if (resolved) spec.options = resolved;

    if (type === 'connection_profile') {
      spec.connection_category = field.connection_category;
      spec.connection_value = options.connectionValue ?? 'name';
    }

    // Bounds are COSMETIC — an input hint only. The backend's 422 is the gate.
    if (typeof field.min === 'number' || typeof field.max === 'number') {
      spec.validation = {
        ...(typeof field.min === 'number' ? { min: field.min } : {}),
        ...(typeof field.max === 'number' ? { max: field.max } : {}),
      };
    }

    options.refine?.(field, spec);

    fields[field.name] = spec;
  });

  return fields;
}

// ─────────────────────────────────────────────────────────────────────────────
// Backend requirement expressions
// ─────────────────────────────────────────────────────────────────────────────

/** One `field == 'value'` / `field in ('a','b')` test from a backend expression. */
export interface ParsedClause {
  field: string;
  values: string[];
}

/**
 * Parse a backend requirement expression into testable clauses.
 *
 * Backends state these rules as Python expressions rather than structured data,
 * e.g. `engine == 'llm'` or `engine == 'llm' or relation_engine in ('llm','x')`.
 * Parsing rather than restating keeps the backend the single source of truth: a
 * new mode reaches the UI without a frontend edit.
 *
 * Only the `or`-of-equality / membership form backends actually emit is
 * understood. Anything else yields no clauses — callers must then treat the
 * requirement as unknown and SHOW the field, which is the safe direction: a
 * surplus visible field costs nothing, a missing one blocks the user.
 */
export function parseRequirementExpression(expression: string | undefined): ParsedClause[] {
  if (!expression) return [];

  const clauses: ParsedClause[] = [];

  for (const term of expression.split(/\s+or\s+/i)) {
    const equality = /([A-Za-z_][\w.]*)\s*==\s*['"]([^'"]*)['"]/.exec(term);
    if (equality) {
      clauses.push({ field: equality[1], values: [equality[2]] });
      continue;
    }

    const membership = /([A-Za-z_][\w.]*)\s+in\s*\(([^)]*)\)/i.exec(term);
    if (membership) {
      const values = Array.from(membership[2].matchAll(/['"]([^'"]*)['"]/g)).map((m) => m[1]);
      if (values.length > 0) clauses.push({ field: membership[1], values });
    }
  }

  return clauses;
}

/** Does any parsed clause hold against the current values? */
export function clausesHold(clauses: ParsedClause[], values: Record<string, unknown>): boolean {
  // No parsable rule: treat the requirement as unconditional (show the field).
  if (clauses.length === 0) return true;
  return clauses.some((clause) => clause.values.includes(String(values[clause.field] ?? '')));
}
