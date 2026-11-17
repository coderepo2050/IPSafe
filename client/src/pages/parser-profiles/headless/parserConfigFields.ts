/**
 * Parser profiles — deriving config fields from the REAL backend schema.
 *
 * WHY THIS FILE EXISTS
 * `ParsersPage.tsx` is 7,226 lines and `capabilityMapper.ts` invented the field
 * list for every parser by hand. The Docling fields it showed
 * (`extractionMode`, `preserveLayout`, `enableTables`, `enableImages`) do not
 * exist in the backend capability schema at all — they are fictional. This is
 * the single worst piece of drift in the profile pages: the form asked for
 * settings the worker has never heard of, and never asked for the ones it
 * actually needs.
 *
 * WHAT THIS DOES
 * Converts the backend's `capability_schema.input_fields` into the `ConfigField`
 * shape `ParsersPage` already renders. The page's UI does not change; only the
 * SOURCE of the field list does — from a hardcoded guess to the authority.
 *
 * The hardcoded list stays as a fallback for now, used only when a capability
 * carries no schema. That keeps the page working against any deployment whose
 * backend has not been re-seeded yet. Once every parser capability serves a
 * schema, the fallback in `capabilityMapper.ts` can be deleted outright (FE-7).
 *
 * See: FixSummary/requirements/profile pages/headless-profile-FRONTEND-only.md §4A.2
 */

import type { SystemCapability } from '@/contexts/CapabilitiesContext';
import { mergedInputFields } from '@/contexts/CapabilitiesContext';
import {
  fieldHelp,
  fieldLabel,
  fieldRequired,
  isHiddenField,
  type ProfileFieldSpec,
} from '@/types/profileSchema';
import { traceDerived } from '@/lib/headlessTrace';

/**
 * The widget vocabulary `ParsersPage` renders. The first seven are the page's
 * original set; `connection_profile` and `model` are added so a connection field
 * becomes a real picker instead of a free-text box the user has to type a name
 * into from memory.
 */
export type ParserConfigFieldType =
  | 'text'
  | 'password'
  | 'number'
  | 'textarea'
  | 'select'
  | 'switch'
  | 'slider'
  | 'connection_profile'
  | 'model';

export interface ParserConfigField {
  name: string;
  label: string;
  type: ParserConfigFieldType;
  required?: boolean;
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  default?: any;
  /** Helper text, when the backend supplies one. */
  description?: string;
  /** For `connection_profile` — which connection category to offer. */
  connectionCategory?: string;
  /** For `model` — the sibling field naming the chosen connection. */
  connectionField?: string;
  /**
   * Show this field only while a sibling holds a given value.
   *
   * This is what makes Docling's picture-description connection appear only when
   * its toggle is on, instead of always being visible.
   */
  when?: ProfileFieldSpec['when'];
}

/** Map a schema field type onto the widget the page renders. */
function toWidgetType(spec: ProfileFieldSpec): ParserConfigFieldType {
  switch (spec.type) {
    case 'boolean':
      return 'switch';
    case 'integer':
    case 'number':
      return 'number';
    case 'select':
    case 'secondary_option':
      return 'select';
    case 'text':
      return 'textarea';
    case 'connection_profile':
      return 'connection_profile';
    case 'model':
      return 'model';
    default:
      return 'text';
  }
}

/** Static dropdown choices, flattened to the string[] the page expects. */
function toOptions(spec: ProfileFieldSpec): string[] | undefined {
  if (!Array.isArray(spec.options) || spec.options.length === 0) return undefined;
  return spec.options.map((option) =>
    option !== null && typeof option === 'object' ? String(option.value) : String(option),
  );
}

/**
 * Build the config field list for one parser capability from its real schema.
 *
 * Returns `null` when the capability declares no schema, so the caller can fall
 * back to its previous behaviour rather than rendering an empty form.
 */
export function configFieldsFromSchema(
  capability: SystemCapability | undefined,
): ParserConfigField[] | null {
  const inputFields = mergedInputFields(capability);
  const entries = Object.entries(inputFields).filter(
    ([, spec]) => spec && typeof spec === 'object' && !isHiddenField(spec),
  );

  if (entries.length === 0) {
    traceDerived('schema', `Parser "${capability?.display_name ?? '?'}" — NO schema, using hardcoded fallback`, {
      'why': 'This capability served no capability_schema.input_fields, so the legacy hardcoded field list in capabilityMapper.ts is used. Those fields may not match the real worker.',
      'queue_name': capability?.queue_name,
    });
    return null;
  }

  const fields = entries
    .sort(([keyA, specA], [keyB, specB]) => {
      const orderA = specA.order ?? Number.MAX_SAFE_INTEGER;
      const orderB = specB.order ?? Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
      return fieldLabel(keyA, specA).localeCompare(fieldLabel(keyB, specB));
    })
    .map(([key, spec]) => {
      const field: ParserConfigField = {
        name: key,
        label: fieldLabel(key, spec),
        type: toWidgetType(spec),
        // `required` here only drives the visual asterisk. It never gates the
        // save — the backend decides that and answers with a 422.
        required: fieldRequired(spec) === 'always',
        description: fieldHelp(spec),
      };

      const options = toOptions(spec);
      if (options) field.options = options;
      if (spec.default !== undefined) field.default = spec.default;
      if (spec.connection_category) field.connectionCategory = spec.connection_category;
      if (spec.connection_field) field.connectionField = spec.connection_field;
      if (spec.when) field.when = spec.when;

      // Cosmetic bounds only, read from `validation`. Never enforced here.
      if (typeof spec.validation?.min === 'number') field.min = spec.validation.min;
      if (typeof spec.validation?.max === 'number') field.max = spec.validation.max;

      return field;
    });

  traceDerived('schema', `Parser "${capability?.display_name ?? '?'}" fields from backend schema`, {
    'source': '/profiles/listcapability?capability_type=Parser -> capability_schema.input_fields',
    'queue_name': capability?.queue_name,
    'field count': fields.length,
    'fields (name: widget)': Object.fromEntries(fields.map((f) => [f.name, f.type])),
    'conditional fields (when)': fields.filter((f) => f.when).map((f) => f.name),
  });

  return fields;
}
