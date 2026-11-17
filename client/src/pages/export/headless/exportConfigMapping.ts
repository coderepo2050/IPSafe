/**
 * Export profile — config read/write mapping.
 *
 * WHY THIS FILE EXISTS
 * `ExportPage.tsx` is already long, and its config handling was spread across the
 * load path and the save path. Worse, the load path read every field twice under
 * two different spellings (`vectordatabasetable` OR `vectorDatabaseTable`) — the
 * "alias soup" the headless requirements call out. Scattered aliases can never be
 * removed safely because nobody can find them all.
 *
 * Everything to do with the shape of an Export config now lives here:
 *   - `readExportConfig`  — saved config  -> form values
 *   - `buildExportConfig` — form values   -> saved config
 *   - `LEGACY_KEY_ALIASES` — the one list of alias spellings, ready to delete
 *
 * When the backend finishes normalising its field names, delete
 * `LEGACY_KEY_ALIASES` and the `readAliased` helper. Nothing else changes.
 *
 * See: FixSummary/requirements/profile pages/VALIDATION-TRACKING.md
 */

import { useMemo } from 'react';
import type { PresentationOverlay } from '@/components/profile-form';
import { useCapabilities, mergedInputFields } from '@/contexts/CapabilitiesContext';

// ─────────────────────────────────────────────────────────────────────────────
// Form value shape
// ─────────────────────────────────────────────────────────────────────────────

export interface ExportScopeField {
  name: string;
  source: 'document metadata' | 'chunk metadata';
  /**
   * Saved as `data_type`. No longer editable on the form — every stored row on
   * the dev backend is `string` — but kept in the model so a row loaded from a
   * profile round-trips its stored value instead of being downgraded on save.
   */
  type: 'string' | 'number' | 'boolean';
}

export interface ExportFormValues {
  name: string;
  description: string;
  vectorDatabaseConnectionProfile: string;
  vectorDatabaseType: string;
  vectorDatabaseTable: string;
  useDifferentDatabase: boolean;
  chunkDatabaseConnectionProfile: string;
  chunkDatabaseType: string;
  chunkDatabaseTable: string;
}

/**
 * Fields the backend serves through the capability schema rather than through
 * the hand-built form above — currently just `SearchType`, which the page was
 * missing entirely. Kept as a loose map so a field the backend adds flows
 * through without a type change here.
 */
export type ExportSchemaValues = Record<string, unknown>;

export const EMPTY_EXPORT_FORM: ExportFormValues = {
  name: '',
  description: '',
  vectorDatabaseConnectionProfile: '',
  vectorDatabaseType: '',
  vectorDatabaseTable: '',
  useDifferentDatabase: false,
  chunkDatabaseConnectionProfile: '',
  chunkDatabaseType: '',
  chunkDatabaseTable: '',
};

// ─────────────────────────────────────────────────────────────────────────────
// Legacy key aliases — the single place they are allowed to exist
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Older saved profiles stored these fields under a camelCase spelling. The
 * canonical (backend) spelling is the map key; the array lists the older
 * spellings we still accept when READING.
 *
 * We only ever WRITE the canonical spelling — see `buildExportConfig` — so every
 * profile re-saved through this page stops needing the aliases.
 *
 * DELETE THIS whole map once the backend confirms no stored profile uses the old
 * spellings. Tracked in VALIDATION-TRACKING.md.
 */
const LEGACY_KEY_ALIASES: Record<string, string[]> = {
  vectordatabase_connectionname: ['vectorDatabaseConnectionProfile'],
  vectordatabase: ['vectorDatabaseType'],
  vectordatabasetable: ['vectorDatabaseTable'],
  usedifferentdatabase: ['useDifferentDatabase'],
  chunkdatabase_connectionname: ['chunkDatabaseConnectionProfile'],
  chunkdatabase: ['chunkDatabaseType'],
  chunkdatabasetable: ['chunkDatabaseTable'],
};

/** Read a config value by its canonical key, falling back to legacy spellings. */
function readAliased(config: Record<string, any> | undefined, canonicalKey: string): unknown {
  if (!config) return undefined;
  if (config[canonicalKey] !== undefined) return config[canonicalKey];
  for (const alias of LEGACY_KEY_ALIASES[canonicalKey] || []) {
    if (config[alias] !== undefined) return config[alias];
  }
  return undefined;
}

const asString = (value: unknown): string => (value == null ? '' : String(value));

// ─────────────────────────────────────────────────────────────────────────────
// Read: saved config -> form values
// ─────────────────────────────────────────────────────────────────────────────

export interface ReadExportConfigResult {
  values: ExportFormValues;
  scopeFields: ExportScopeField[];
  /**
   * Every saved key the hand-built form does not model — schema-served fields
   * such as `SearchType` AND anything else the backend stores.
   *
   * One bucket on purpose: `<ExportSchemaFields>` renders the subset the export
   * schema declares, and the rest simply rides along and is written back
   * untouched. That way opening and re-saving a profile can never silently drop
   * configuration this page has not been taught about.
   */
  extraConfig: ExportSchemaValues;
}

/** Keys this page models itself; everything else round-trips via `passthrough`. */
const MODELLED_KEYS = new Set([
  ...Object.keys(LEGACY_KEY_ALIASES),
  ...Object.values(LEGACY_KEY_ALIASES).flat(),
  'filterable_fields',
  'description',
]);

export function readExportConfig(
  profileName: string,
  profileDescription: string,
  rawConfig: Record<string, any> | undefined,
): ReadExportConfigResult {
  const config = rawConfig || {};

  const values: ExportFormValues = {
    name: profileName,
    description: asString(config.description || profileDescription),
    vectorDatabaseConnectionProfile: asString(readAliased(config, 'vectordatabase_connectionname')),
    vectorDatabaseType: asString(readAliased(config, 'vectordatabase')),
    vectorDatabaseTable: asString(readAliased(config, 'vectordatabasetable')),
    useDifferentDatabase: Boolean(readAliased(config, 'usedifferentdatabase') ?? false),
    chunkDatabaseConnectionProfile: asString(readAliased(config, 'chunkdatabase_connectionname')),
    chunkDatabaseType: asString(readAliased(config, 'chunkdatabase')),
    chunkDatabaseTable: asString(readAliased(config, 'chunkdatabasetable')),
  };

  const scopeFields: ExportScopeField[] = Array.isArray(config.filterable_fields)
    ? config.filterable_fields.map((field: any) => ({
        name: asString(field?.name),
        source:
          field?.source === 'document_metadata_json' ? 'document metadata' : 'chunk metadata',
        type: (field?.data_type || 'string') as ExportScopeField['type'],
      }))
    : [];

  const extraConfig: ExportSchemaValues = {};
  for (const [key, value] of Object.entries(config)) {
    if (MODELLED_KEYS.has(key)) continue;
    extraConfig[key] = value;
  }

  return { values, scopeFields, extraConfig };
}

// ─────────────────────────────────────────────────────────────────────────────
// Write: form values -> saved config
// ─────────────────────────────────────────────────────────────────────────────

export function buildExportConfig(
  values: ExportFormValues,
  scopeFields: ExportScopeField[],
  extraConfig: ExportSchemaValues,
): Record<string, unknown> {
  // Only ever the canonical spelling — never a legacy alias.
  const config: Record<string, unknown> = {
    ...extraConfig,
    description: values.description,
    vectordatabase_connectionname: values.vectorDatabaseConnectionProfile,
    vectordatabase: values.vectorDatabaseType,
    vectordatabasetable: values.vectorDatabaseTable,
    usedifferentdatabase: values.useDifferentDatabase,
    filterable_fields: scopeFields
      .filter((field) => field.name.trim() !== '')
      .map((field) => ({
        name: field.name.trim(),
        source:
          field.source === 'document metadata' ? 'document_metadata_json' : 'chunk_metadata_json',
        data_type: field.type,
      })),
  };

  // Chunk-store keys only when the separate chunk store is switched on, so a
  // profile that turns it off does not keep stale values in its stored config.
  if (values.useDifferentDatabase) {
    config.chunkdatabase_connectionname = values.chunkDatabaseConnectionProfile;
    config.chunkdatabase = values.chunkDatabaseType;
    config.chunkdatabasetable = values.chunkDatabaseTable;
  }

  return config;
}

// ─────────────────────────────────────────────────────────────────────────────
// Presentation overlay (temporary — see presentationOverlay.ts)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Presentation hints for the Export fields this page renders generically.
 *
 * These fields all describe how the vector collection is BUILT, and they render
 * inline with the vector-database fields. So the overlay supplies only display
 * order — no `group`, because a sub-heading in the middle of that block read as a
 * separate, unrelated section (which is exactly how the old standalone card read).
 *
 * No `options` here, and none needed: the backend declares each field's legal
 * values in `allowed`, and the renderer turns any scalar-with-an-enum into a
 * dropdown (see `effectiveFieldType`). Listing them here would risk inventing a
 * vocabulary that drifts from what the backend accepts.
 *
 * No `help` here either — the backend serves a `description` for all three, and it
 * wins. The previous entry described `SearchType` as "how the generated Search API
 * queries this export"; the backend's own answer is "Vector distance metric"
 * (values `cosine | dot | euclid`), which is what users now see.
 */
export const EXPORT_PRESENTATION_OVERLAY: PresentationOverlay = {
  // Order runs coarse → fine: index structure, then storage, then the metric.
  IndexType: { label: 'Index Type', order: 10 },
  Compression: { label: 'Compression', order: 20 },
  SearchType: { label: 'Search Type', order: 30 },
};

/**
 * Config keys the hand-built part of the form already owns. Anything else the
 * export schema declares is rendered generically by `<ExportSchemaFields>`, so a
 * field the backend adds appears with no change to `ExportPage.tsx`.
 */
export const HAND_BUILT_EXPORT_KEYS: ReadonlySet<string> = new Set([
  ...Object.keys(LEGACY_KEY_ALIASES),
  ...Object.values(LEGACY_KEY_ALIASES).flat(),
  'filterable_fields',
  'description',
  'name',
]);

// ─────────────────────────────────────────────────────────────────────────────
// Schema presence — the single source of truth for WHICH fields exist
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The field keys the backend's export capabilities currently declare.
 *
 * Used to filter the saved config, so a key the backend withdraws stops being
 * written instead of lingering in every profile. The Import page learned this
 * the hard way: `input_adapter` and `adapter_config` were withdrawn on
 * 2026-09-18 and the hand-built form kept rendering and saving both.
 *
 * An empty set means capabilities have not loaded (or the fetch failed) — not
 * that the backend declares nothing — so callers must treat empty as
 * "allow everything" rather than saving an empty config.
 */
export function useExportSchemaKeys(): ReadonlySet<string> {
  const { exportCapabilities } = useCapabilities();

  return useMemo(() => {
    const keys = new Set<string>();
    for (const capability of exportCapabilities.filter((c) => c.is_enabled)) {
      for (const key of Object.keys(mergedInputFields(capability))) {
        keys.add(key);
      }
    }
    return keys;
  }, [exportCapabilities]);
}

/**
 * Drop config keys the export schema no longer declares.
 *
 * `name` is never a config key and is left alone. With an empty key set (see
 * above) the config passes through untouched.
 */
export function filterToSchema(
  config: Record<string, unknown>,
  schemaKeys: ReadonlySet<string>,
): Record<string, unknown> {
  if (schemaKeys.size === 0) return config;
  const filtered: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(config)) {
    if (schemaKeys.has(key)) filtered[key] = value;
  }
  return filtered;
}


/**
 * The scope-field rows a NEW export profile starts with.
 *
 * Read from the export schema's own `filterable_fields.default`. The backend
 * declares that field as `{type: "array", required: "optional"}` with NO
 * default, so today this is correctly EMPTY — a new profile opens with a blank
 * grid and the admin declares what they need.
 *
 * It used to open with two invented rows (`department`, `claim_id`) that no
 * endpoint ever declared, so every new profile silently shipped two scope
 * fields nobody asked for.
 */
export function useDefaultScopeFields(): ExportScopeField[] {
  const { exportCapabilities } = useCapabilities();

  return useMemo(() => {
    for (const capability of exportCapabilities.filter((c) => c.is_enabled)) {
      const spec = mergedInputFields(capability)['filterable_fields'];
      const declared = spec?.default;
      if (!Array.isArray(declared)) continue;
      return declared
        .filter((row): row is Record<string, unknown> => !!row && typeof row === 'object')
        .map((row) => ({
          name: String(row.name ?? ''),
          source: (row.source === 'document_metadata_json'
            ? 'document metadata'
            : 'chunk metadata') as ExportScopeField['source'],
          type: (row.data_type || 'string') as ExportScopeField['type'],
        }))
        .filter((row) => row.name !== '');
    }
    return [];
  }, [exportCapabilities]);
}
