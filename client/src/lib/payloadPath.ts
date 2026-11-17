/**
 * The `payload_path` engine — the whole of "how a form value becomes a request
 * body", and its inverse for edit-mode hydration.
 *
 * WHY THIS EXISTS
 * The old form hand-assembled its payload: `if (template === 'fusion') payload.fusion = {…}`,
 * an always-sent `alpha`, a `parseFloat(x) || 0.05` coercion that silently turned a
 * temperature of 0 into 0.05. Every one of those was a place the frontend encoded
 * knowledge the backend already owns.
 *
 * Here there is no field-specific code at all. Each schema field declares where its
 * value lives (`agent_config.llm.llm_model`) and this module writes it there. Adding
 * a backend field changes nothing in this file.
 *
 * THE RULES (from the change-spec)
 *   - Only fields that are RENDERED (visible_when satisfied) and SET are written.
 *   - Values are written RAW. No coercion, no normalisation, no defaults injected —
 *     `0` stays `0`, `false` stays `false`.
 *   - A presence toggle is not a value: ON ⇒ its object is included, OFF ⇒ the whole
 *     path is omitted. A bare boolean must never be sent at that path.
 *   - `name` and `pipeline_name` are ordinary schema fields here; they are only
 *     special in that the backend marks them `required`.
 *   - A CLEARED optional select is sent as an explicit `null`. The backend merges
 *     the body over the stored config, where an absent key means "unchanged", so
 *     omitting it would silently keep the old value. Only fields the user can
 *     actually see and edit are nulled — a hidden or disabled field is still
 *     omitted, so its stored value survives (search-api-field-clear-semantics).
 */

import {
  canClear,
  evaluateVisibleWhen,
  isDisabledByCondition,
  isFieldEnabled,
  isKeyedGroup,
  isPresenceToggle,
  type SearchField,
  type SearchFormSchema,
  type SearchFormValues,
} from '@/types/searchFormSchema';

/** A JSON object we build into or read out of. */
type JsonObject = Record<string, unknown>;

/** Strip the array marker: `scope.dimensions[]` → `scope.dimensions`. */
export function normalizePath(path: string): string {
  return path.endsWith('[]') ? path.slice(0, -2) : path;
}

/** True when the path targets an array (`scope.dimensions[]`). */
export function isArrayPath(path: string): boolean {
  return path.endsWith('[]');
}

/**
 * Write `value` at a dotted path, creating intermediate objects as needed.
 * Mutates and returns `target`.
 */
export function setAtPath(target: JsonObject, path: string, value: unknown): JsonObject {
  const segments = normalizePath(path).split('.').filter(Boolean);
  if (segments.length === 0) return target;

  let cursor: JsonObject = target;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const segment = segments[i];
    const next = cursor[segment];
    if (!next || typeof next !== 'object' || Array.isArray(next)) {
      cursor[segment] = {};
    }
    cursor = cursor[segment] as JsonObject;
  }

  cursor[segments[segments.length - 1]] = value;
  return target;
}

/** Read the value at a dotted path, or `undefined` if any hop is missing. */
export function getAtPath(source: unknown, path: string): unknown {
  const segments = normalizePath(path).split('.').filter(Boolean);
  let cursor: unknown = source;

  for (const segment of segments) {
    if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) return undefined;
    cursor = (cursor as JsonObject)[segment];
  }

  return cursor;
}

/** Remove the value at a dotted path, pruning containers it leaves empty. */
export function unsetAtPath(target: JsonObject, path: string): JsonObject {
  const segments = normalizePath(path).split('.').filter(Boolean);
  if (segments.length === 0) return target;

  const parents: JsonObject[] = [target];
  let cursor: JsonObject = target;

  for (let i = 0; i < segments.length - 1; i += 1) {
    const next = cursor[segments[i]];
    if (!next || typeof next !== 'object' || Array.isArray(next)) return target;
    cursor = next as JsonObject;
    parents.push(cursor);
  }

  delete cursor[segments[segments.length - 1]];

  // Prune containers this emptied, deepest first, so an omitted leaf does not
  // leave `{"agent_config": {"llm": {}}}` behind.
  for (let i = parents.length - 1; i > 0; i -= 1) {
    if (Object.keys(parents[i]).length === 0) delete parents[i - 1][segments[i - 1]];
  }

  return target;
}

/** A value the user has not actually provided. */
function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (Array.isArray(value) && value.length === 0) return true;
  if (
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value as JsonObject).length === 0
  ) {
    return true;
  }
  return false;
}

/**
 * Build the request body from the current values.
 *
 * Walks the schema, keeps the fields that are visible and set, and writes each at
 * its `payload_path`. Presence toggles decide whether their sibling object survives.
 */
export function assemblePayload(
  schema: SearchFormSchema,
  values: SearchFormValues,
): JsonObject {
  const payload: JsonObject = {};

  const rendered = schema.fields.filter((field) =>
    evaluateVisibleWhen(field.visible_when, values),
  );

  // Presence toggles are resolved first: a toggle that is OFF suppresses every
  // other field writing beneath its path (`scope` suppresses `scope.dimensions`).
  const suppressed: string[] = [];
  for (const field of rendered) {
    if (!isPresenceToggle(field)) continue;
    if (!values[field.key]) suppressed.push(normalizePath(field.payload_path));
  }

  const isSuppressed = (path: string) =>
    suppressed.some((prefix) => path === prefix || path.startsWith(`${prefix}.`));

  for (const field of rendered) {
    const path = normalizePath(field.payload_path);
    if (isSuppressed(path)) continue;

    // A presence toggle contributes no value of its own — only permission for the
    // object at its path to exist. Something else must fill it, or it stays absent.
    if (isPresenceToggle(field)) continue;

    const value = values[field.key];
    if (isEmpty(value)) {
      // Visible, editable and optional: empty here means "none", so say so.
      // `isFieldEnabled`/`isDisabledByCondition` are the same gates the renderer
      // uses to grey a field out — a field the user could not touch is not cleared.
      if (canClear(field) && isFieldEnabled(field) && !isDisabledByCondition(field, values)) {
        setAtPath(payload, path, null);
      }
      continue;
    }

    setAtPath(payload, path, value);
  }

  return payload;
}

/**
 * Read a saved config back into form values (edit mode).
 *
 * Pure schema walking: for each field, read its `payload_path` out of the stored
 * config. There is deliberately no per-field hydration code here — no
 * `alpha ?? vector_weight`, no legacy `scope_bindings` branch, no
 * `"standard" → "keyword"` coercion. The backend now stores schema-shaped configs
 * (SRCH-AC-9/-11/-12), so any special case would be papering over a backend bug.
 */
export function hydrateValues(
  schema: SearchFormSchema,
  config: unknown,
): SearchFormValues {
  const values: SearchFormValues = {};
  if (!config || typeof config !== 'object') return values;

  for (const field of schema.fields) {
    const path = normalizePath(field.payload_path);
    const stored = getAtPath(config, path);

    if (isPresenceToggle(field)) {
      // The toggle reflects whether the object exists in the saved config at all.
      values[field.key] = !isEmpty(stored);
      continue;
    }

    if (stored === undefined || stored === null) continue;

    // A keyed group is stored as the map it renders as; an array group as its rows.
    if (field.control === 'group' && !isKeyedGroup(field) && !Array.isArray(stored)) {
      continue;
    }

    values[field.key] = stored;
  }

  return values;
}

/**
 * Index the schema by `payload_path` so a backend error — which addresses fields
 * by payload path, not by field key — can be routed to the input that owns it.
 */
export function indexFieldsByPayloadPath(
  schema: SearchFormSchema,
): Record<string, SearchField> {
  const index: Record<string, SearchField> = {};
  for (const field of schema.fields) {
    index[normalizePath(field.payload_path)] = field;
  }
  return index;
}
