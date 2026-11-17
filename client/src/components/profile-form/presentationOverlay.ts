/**
 * Presentation overlay — a TEMPORARY bridge, and the only reason the profile
 * pages can move onto `<ProfileFormRenderer>` before the backend finishes
 * enriching its schema.
 *
 * ── Why this exists ─────────────────────────────────────────────────────────
 * The backend already serves `capability_schema.input_fields`, but today each
 * field carries only `{type, required, options?, description}`. The render hints
 * the requirements describe — `label`, `help`, `group`, `order`, and the
 * `connection_profile` / `model` / `db_identifier` field types — arrive in the
 * backend's phases P2/P3. Rendering the pages from the thin schema alone would
 * drop every label, section and dropdown and degrade the forms to bare text
 * boxes, i.e. a visible regression.
 *
 * An overlay supplies ONLY those missing presentation hints, per domain. The
 * backend's schema wins on every key it declares, so the moment P2 lands for a
 * field, that field's overlay entry stops having any effect and can be deleted.
 *
 * ── The hard rule ───────────────────────────────────────────────────────────
 * An overlay may carry PRESENTATION keys only:
 *
 *     type · label · help · group · order · placeholder ·
 *     connection_category · connection_field · options_source · item_schema ·
 *     properties · options
 *
 * It may NEVER carry `validation`, and it may NEVER change `required`. Those are
 * business rules; they belong to the backend and reach the user as a 422. This
 * module strips them defensively so an overlay cannot reintroduce client-side
 * validation by accident.
 *
 * ── Removing it ─────────────────────────────────────────────────────────────
 * Overlays are dead weight once the backend enriches a domain. To retire one:
 * delete the field entries whose hints the backend now serves; when a domain's
 * overlay is empty, delete the file and its registry entry. Nothing else changes
 * — consumers call `withPresentationOverlay()` either way.
 */

import type { ProfileFieldSpec, ProfileInputFields } from '@/types/profileSchema';

/**
 * The subset of `ProfileFieldSpec` an overlay is allowed to set.
 *
 * All keys are optional — an overlay supplies only the hints the backend has not
 * served yet, so most entries set two or three keys and nothing else. (`type` is
 * required on `ProfileFieldSpec` itself, hence the `Partial`.)
 */
export type PresentationHints = Partial<
  Pick<
    ProfileFieldSpec,
    | 'type'
    | 'label'
    | 'help'
    | 'group'
    | 'order'
    | 'placeholder'
    | 'connection_category'
    | 'connection_field'
    | 'connection_value'
    | 'options_source'
    | 'options_from'
    | 'item_schema'
    | 'properties'
    | 'options'
  >
>;

/** Presentation hints for one domain, keyed by schema field key. */
export type PresentationOverlay = Record<string, PresentationHints>;

/** Keys an overlay is permitted to contribute. Anything else is dropped. */
const ALLOWED_KEYS: ReadonlyArray<keyof PresentationHints> = [
  'type',
  'label',
  'help',
  'group',
  'order',
  'placeholder',
  'connection_category',
  'connection_field',
  'connection_value',
  'options_source',
  'options_from',
  'item_schema',
  'properties',
  'options',
];

/** Strip anything that is not a presentation hint. */
function sanitize(hints: PresentationHints): PresentationHints {
  const clean: Record<string, unknown> = {};
  for (const key of ALLOWED_KEYS) {
    const value = hints[key];
    if (value !== undefined) clean[key] = value;
  }
  return clean as PresentationHints;
}

/**
 * Does the backend already declare a real hint for this key?
 *
 * `type` needs care: the backend always sends one, but a thin schema sends the
 * generic storage type (`string`) where the enriched schema will send the widget
 * type (`connection_profile`). So an overlay `type` is allowed to win over the
 * generic scalar types only — never over a widget type the backend chose.
 */
const GENERIC_TYPES = new Set(['string', 'any', 'json', '']);

function backendDeclares(spec: ProfileFieldSpec, key: keyof PresentationHints): boolean {
  // `help` has two spellings: the enriched schema sends `help`, today's schemas
  // send `description`, and `fieldHelp()` reads either. So an overlay must stand
  // down as soon as EITHER is present — otherwise stale overlay copy keeps
  // overriding help text the backend is already serving. (This is what made the
  // Export profile's Search Type field describe itself wrongly: the backend says
  // "Vector distance metric", the overlay said something else.)
  if (key === 'help') {
    const text = spec.help ?? spec.description;
    return typeof text === 'string' && text.trim() !== '';
  }

  const value = spec[key];
  if (value === undefined || value === null) return false;
  if (key === 'type') return !GENERIC_TYPES.has(String(value));
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  return true;
}

/**
 * Merge presentation hints beneath a backend form definition.
 *
 * Backend-declared keys always win. Overlay entries for fields the backend does
 * not serve are ignored — the schema, not the overlay, decides which fields
 * exist, so a stale overlay can never resurrect a field the backend removed.
 * That is what keeps the "phantom option" class of bug from coming back.
 */
export function withPresentationOverlay(
  inputFields: ProfileInputFields | undefined,
  overlay: PresentationOverlay | undefined,
): ProfileInputFields {
  if (!inputFields) return {};
  if (!overlay) return inputFields;

  const merged: ProfileInputFields = {};

  for (const [key, spec] of Object.entries(inputFields)) {
    const hints = overlay[key];
    if (!hints) {
      merged[key] = spec;
      continue;
    }

    const applied = { ...spec } as unknown as Record<string, unknown>;
    for (const [hintKey, hintValue] of Object.entries(sanitize(hints))) {
      const typedKey = hintKey as keyof PresentationHints;
      if (!backendDeclares(spec, typedKey)) {
        applied[hintKey] = hintValue;
      }
    }
    merged[key] = applied as unknown as ProfileFieldSpec;
  }

  return merged;
}

/**
 * Report which overlay entries are now redundant because the backend serves the
 * same hints. Call this from a dev console to know what to delete as the backend
 * enriches a domain; it has no effect on rendering.
 */
export function redundantOverlayKeys(
  inputFields: ProfileInputFields | undefined,
  overlay: PresentationOverlay | undefined,
): string[] {
  if (!inputFields || !overlay) return [];
  return Object.entries(overlay)
    .filter(([key, hints]) => {
      const spec = inputFields[key];
      if (!spec) return false;
      const keys = Object.keys(sanitize(hints)) as Array<keyof PresentationHints>;
      return keys.length > 0 && keys.every((k) => backendDeclares(spec, k));
    })
    .map(([key]) => key);
}
