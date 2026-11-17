/**
 * Entity-Extraction form definition — assembled from two backend sources.
 *
 * ── Why two sources ─────────────────────────────────────────────────────────
 * Neither endpoint alone can draw the form:
 *
 *   GET /profiles/listcapability?capability_type=entity_extraction
 *       gives the FIELD LIST, each field's storage type / required tri-state,
 *       and — importantly — a human `description` per field. Keyed
 *       `entity_extraction_config.<name>`. It carries no options and no bounds.
 *
 *   GET /entity-extraction/strategy-catalog
 *       gives the VOCABULARIES — engines, ontology packs and their promotable
 *       types, gazetteer sources, defaults, bounds, and the connection
 *       requirement. It uses its own field vocabulary (`enum` /
 *       `bool` / `int` / `multiselect` / `connection`) rather than the widget
 *       vocabulary, and carries no descriptions.
 *
 * So the catalog decides WHICH fields exist, WHAT they offer and in what ORDER;
 * the capability schema supplies the required tri-state and the help text.
 *
 * ── Nothing here invents a displayed value ──────────────────────────────────
 * There is deliberately NO presentation overlay. Every string the user reads is
 * either served by the backend or derived mechanically from a backend key:
 *
 *   label   <- `humanizeFieldKey(<the backend's own field name>)`
 *   help    <- the capability schema's `description`, verbatim
 *   options <- the catalog's `values` / `source` lists
 *   default <- the catalog's `default`
 *   order   <- the field's position in the catalog's `config_fields` array
 *
 * An earlier revision carried an overlay of hand-written labels and help text.
 * It was removed: `fieldHelp()` reads `help ?? description`, so overlay copy
 * silently SHADOWED the backend's real descriptions. If a label ever reads
 * poorly, the fix belongs in the backend schema, not here.
 *
 * ── What this file may NOT do ───────────────────────────────────────────────
 * It never enforces a bound, never blocks a save, and never invents a rule the
 * backend did not state. `promote_top_n`'s `max` becomes an input hint only —
 * the 422 (`"promote_top_n must be an integer between 0 and 20"`) is the gate.
 */

import type {
  ProfileFieldOption,
  ProfileFieldSpec,
  ProfileInputFields,
  ProfileWhen,
} from '@/types/profileSchema';
import type {
  CatalogConfigField,
  EntityExtractionCatalog,
} from '@/hooks/useEntityExtraction';

/**
 * The prefix the capability schema namespaces its config fields under.
 * The SAVED config strips it — `getconfig` returns `{engine, ontology_pack, …}`.
 */
export const CONFIG_KEY_PREFIX = 'entity_extraction_config.';

/** Strip the schema's namespace so a key matches the saved config. */
export function stripConfigPrefix(key: string): string {
  return key.startsWith(CONFIG_KEY_PREFIX) ? key.slice(CONFIG_KEY_PREFIX.length) : key;
}

/**
 * Fields the gazetteer toggle reveals.
 *
 * THE ONE BEHAVIOUR NOT DERIVABLE FROM THE API. The catalog lists
 * `gazetteer_sources` and `entity_linking` as ordinary independent fields — it
 * declares no dependency on `gazetteer_enabled`. The reveal comes from the
 * change-spec ("when on, reveals gazetteer_sources and entity_linking").
 *
 * It is presentation only: hiding a field never changes what is sent, because
 * `pruneHiddenValues` drops hidden values and the backend validates regardless.
 * Delete this the moment the catalog ships a `when` / `depends_on` for them.
 */
const GAZETTEER_DEPENDENT = new Set(['gazetteer_sources', 'entity_linking']);

/** Turn a list of plain scalars into option objects. */
function toOptions(values: Array<string | number> | undefined): ProfileFieldOption[] | undefined {
  if (!Array.isArray(values) || values.length === 0) return undefined;
  return values.map((v) => String(v));
}

/**
 * Resolve a catalog field's `source` into concrete options.
 *
 *   `"ontology_packs"`                 -> the pack names
 *   `"gazetteer_sources"`              -> a top-level scalar list
 *   `"ontology_pack.promotable_types"` -> deferred; depends on the selected
 *                                         pack, so it becomes `options_from`.
 */
function optionsForSource(
  source: string | undefined,
  catalog: EntityExtractionCatalog,
): ProfileFieldOption[] | undefined {
  if (!source) return undefined;

  if (source === 'ontology_packs') {
    return (catalog.ontology_packs || []).map((pack) => ({
      value: pack.name,
      label: pack.name,
      description: pack.description,
    }));
  }

  const list = (catalog as Record<string, unknown>)[source];
  if (Array.isArray(list) && list.every((v) => typeof v === 'string' || typeof v === 'number')) {
    return toOptions(list as Array<string | number>);
  }

  return undefined;
}

/**
 * The pack -> promotable-types map that `entity_types` narrows itself with.
 *
 * Kept as plain data on the field spec (`options_from`) so the multiselect
 * widget stays generic: it looks up whatever the sibling `ontology_pack` holds
 * and offers that list, with no knowledge of ontologies.
 */
function promotableTypesByPack(
  catalog: EntityExtractionCatalog,
): Record<string, ProfileFieldOption[]> {
  const map: Record<string, ProfileFieldOption[]> = {};
  for (const pack of catalog.ontology_packs || []) {
    map[pack.name] = (pack.promotable_types || []).map((t) => String(t));
  }
  return map;
}

/** Map the catalog's field vocabulary onto a renderable widget type. */
function widgetFor(field: CatalogConfigField): ProfileFieldSpec['type'] {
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

/**
 * Build the form definition.
 *
 * `capabilityFields` is optional: when `listcapability` is reachable its
 * `required` tri-state and descriptions are layered in, but the form still
 * renders in full from the catalog alone if it is not.
 */
export function buildEntityExtractionFields(
  catalog: EntityExtractionCatalog | undefined,
  capabilityFields?: ProfileInputFields,
  /** Saved profile names per profile type, for `type: "profile"` fields (graph_scope). */
  profileOptions?: Record<string, string[]>,
): ProfileInputFields {
  if (!catalog?.config_fields?.length) return {};

  // Re-key the capability schema onto the saved-config names so the two sources
  // line up (`entity_extraction_config.engine` -> `engine`).
  const capabilityByName: ProfileInputFields = {};
  for (const [key, spec] of Object.entries(capabilityFields || {})) {
    capabilityByName[stripConfigPrefix(key)] = spec;
  }

  const packTypes = promotableTypesByPack(catalog);
  // Computed once: every connection field on this form shares one requirement.
  const connectionWhen = connectionVisibility(catalog);
  const fields: ProfileInputFields = {};

  catalog.config_fields.forEach((field, index) => {
    if (!field?.name) return;

    const fromCapability = capabilityByName[field.name];
    const type = widgetFor(field);

    const spec: ProfileFieldSpec = {
      type,
      // The catalog states `required: true` for hard requirements. A field the
      // catalog gates with `required_when` is conditional — the backend decides
      // whether it is satisfied; we only stop marking it with a plain `*`.
      required: field.required ? 'always' : field.required_when ? 'conditional' : 'optional',
      // Help text comes from the backend, verbatim. No fallback copy: a field
      // the backend does not describe simply shows no help.
      description: field.description ?? fromCapability?.description,
      // Ordering is the catalog's own array order, not a hand-picked sequence.
      order: index,
    };

    if (field.default !== undefined) spec.default = field.default;

    // Options: inline `values` first, then a catalog list.
    const options =
      toOptions(field.values) ??
      optionsForSource(field.source, catalog) ??
      (field.type === 'profile' && field.profile_type ? profileOptions?.[field.profile_type] : undefined);
    if (options) spec.options = options;

    // `entity_types` draws from whichever pack is currently selected.
    if (field.source === 'ontology_pack.promotable_types') {
      spec.options_from = { field: 'ontology_pack', map: packTypes };
    }

    if (type === 'connection_profile') {
      spec.connection_category = field.connection_category;
      /**
       * Store the connection PROFILE NAME, not its UUID.
       *
       * The field's description says "LLM connection profile *id*", which reads
       * like a UUID — but the sibling `kg_export` descriptor names its field
       * `connection_id` too, and that backend resolves it BY NAME. Proven live
       * on 2026-08-06: saving `connection_id: "neo4j"` succeeded, while the same
       * connection's UUID was rejected with
       * `connection '5cd2323f-…' does not exist`.
       *
       * Entity-extraction cannot be probed the same way because it does not
       * validate the reference at all (it accepts any string with HTTP 200), so
       * a UUID here would save cleanly and only fail later in the worker. Name
       * is both the safer default and what every other profile page stores.
       */
      spec.connection_value = 'name';
      // Shown only while the backend's own requirement holds — a picker that
      // cannot apply to the selected engine is noise (KG-AC-43).
      if (connectionWhen) spec.when = connectionWhen;
    }

    // Bounds are COSMETIC — an input hint only. The backend's 422 is the gate.
    if (typeof field.min === 'number' || typeof field.max === 'number') {
      spec.validation = {
        ...(typeof field.min === 'number' ? { min: field.min } : {}),
        ...(typeof field.max === 'number' ? { max: field.max } : {}),
      };
    }

    if (GAZETTEER_DEPENDENT.has(field.name)) {
      spec.when = { field: 'gazetteer_enabled', op: 'eq', value: true };
    }

    fields[field.name] = spec;
  });

  return fields;
}

// ─────────────────────────────────────────────────────────────────────────────
// The connection requirement — read from the catalog, not restated
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One `field == 'value'` / `field in ('a','b')` test pulled out of a backend
 * requirement expression.
 */
interface ParsedClause {
  field: string;
  values: string[];
}

/**
 * Parse the catalog's requirement expression into testable clauses.
 *
 * The backend states the rule as a Python expression rather than structured
 * data. Today it serves exactly one:
 *
 *     engine == 'llm'
 *
 * (Before evolve v5 it also carried `or relation_engine in ('llm','rules_llm')`.
 * The `or` handling below is kept anyway — it costs nothing and it is what lets
 * a future mode reach the picker without a frontend edit.)
 *
 * Parsing it keeps the backend as the single source of truth. Only the
 * `or`-of-equality /
 * membership form the backend actually emits is understood — anything else
 * yields no clauses, and the caller falls back to showing the field (see
 * `requiresConnection`), which is the safe direction: an extra visible picker
 * costs nothing, a missing one blocks the user.
 */
function parseRequirementExpression(expression: string | undefined): ParsedClause[] {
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

/** Every clause across every stated connection requirement. */
function connectionClauses(catalog: EntityExtractionCatalog | undefined): ParsedClause[] {
  return (catalog?.connection_requirements || [])
    .map((requirement) => requirement.when)
    .filter((when): when is string => typeof when === 'string')
    .flatMap(parseRequirementExpression);
}

/**
 * Does the current form state require a connection, per the catalog's own rule?
 *
 * Used to decide whether a saved config should carry `connection_id`. It never
 * blocks a save — the backend re-validates and answers a 422 naming the field.
 */
export function needsConnection(
  values: Record<string, unknown>,
  catalog: EntityExtractionCatalog | undefined,
): boolean {
  const clauses = connectionClauses(catalog);

  // No parsable rule: keep the field rather than drop something the backend may
  // demand. The catalog also marks the field itself with `required_when`, so the
  // `*` and the 422 still communicate the requirement.
  if (clauses.length === 0) return true;

  return clauses.some((clause) => clause.values.includes(String(values[clause.field] ?? '')));
}

/**
 * The same rule, restated as a `when` clause the shared renderer can evaluate,
 * so the picker is HIDDEN entirely while it does not apply.
 *
 * Today the catalog states `engine == 'llm'`, so this yields
 * `{field: 'engine', op: 'in', value: ['llm']}` — the connection picker appears
 * the moment the engine is switched to `llm` and disappears again on `spacy`.
 *
 * Returns `undefined` — meaning "always visible" — in the two cases a `when`
 * cannot express the rule faithfully:
 *   - nothing parsed (an expression form we do not understand), and
 *   - clauses over DIFFERENT fields, which is an `or` a single clause cannot
 *     hold.
 * Both fall back to showing the picker, the safe direction: an extra visible
 * field costs a glance, a missing one blocks the user entirely.
 */
function connectionVisibility(catalog: EntityExtractionCatalog | undefined): ProfileWhen | undefined {
  const clauses = connectionClauses(catalog);
  if (clauses.length === 0) return undefined;

  const field = clauses[0].field;
  if (!clauses.every((clause) => clause.field === field)) return undefined;

  const values = Array.from(new Set(clauses.flatMap((clause) => clause.values)));
  return { field, op: 'in', value: values };
}

/**
 * Drop values whose field is not currently visible, so a config never carries
 * gazetteer settings the user turned off again.
 */
export function pruneHiddenValues(
  values: Record<string, unknown>,
  catalog: EntityExtractionCatalog | undefined,
): Record<string, unknown> {
  const next: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === '') continue;
    if (GAZETTEER_DEPENDENT.has(key) && !values.gazetteer_enabled) continue;
    if (key === 'connection_id' && !needsConnection(values, catalog)) continue;
    // An empty subset filter means "no filter" — omit it rather than sending [].
    if (Array.isArray(value) && value.length === 0) continue;
    next[key] = value;
  }

  return next;
}
