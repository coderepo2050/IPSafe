/**
 * Import profile — the schema-driven part of the form.
 *
 * WHAT IT RENDERS
 * Every field the ingest capability schema declares that the hand-built form in
 * `ImportConnectorsPage.tsx` does not already own (see `HAND_BUILT_IMPORT_KEYS`).
 * Nothing here is hardcoded: a field appears because the backend serves it.
 *
 * Today the backend declares nothing beyond the hand-built set, so this renders
 * `null` and the page looks exactly as it did. That is the intended steady
 * state — this component exists so that the NEXT field the backend adds is
 * surfaced automatically instead of being discovered by reading Swagger.
 *
 * Mirrors `pages/export/headless/ExportSchemaFields.tsx`, which does the same
 * job for the Export profile.
 */

import { useEffect, useMemo } from 'react';
import { ProfileFormRenderer, withPresentationOverlay } from '@/components/profile-form';
import { useCapabilities, mergedInputFields } from '@/contexts/CapabilitiesContext';
import type { ProfileInputFields } from '@/types/profileSchema';
import type { DistributedErrors } from '@/lib/profileErrors';
import { traceDerived, summarizeFields } from '@/lib/headlessTrace';
import {
  HAND_BUILT_IMPORT_KEYS,
  IMPORT_PRESENTATION_OVERLAY,
  type ImportSchemaValues,
} from './importConfigMapping';

export interface ImportSchemaFieldsProps {
  values: ImportSchemaValues;
  onChange: (values: ImportSchemaValues) => void;
  errors: DistributedErrors;
  disabled?: boolean;
}

/**
 * Read the import form definition from the capabilities the backend serves.
 *
 * Every enabled ingest variant is unioned, so a field only one variant declares
 * still appears. Fields the hand-built form already renders are removed, so
 * nothing is drawn twice.
 */
function useImportSchemaFields(): ProfileInputFields {
  const { ingestCapabilities } = useCapabilities();

  return useMemo(() => {
    const merged: ProfileInputFields = {};

    for (const capability of ingestCapabilities.filter((c) => c.is_enabled)) {
      for (const [key, spec] of Object.entries(mergedInputFields(capability))) {
        if (HAND_BUILT_IMPORT_KEYS.has(key)) continue;
        merged[key] = spec;
      }
    }

    const withOverlay = withPresentationOverlay(merged, IMPORT_PRESENTATION_OVERLAY);

    traceDerived('schema', 'Import schema-driven fields resolved', {
      'source': '/profiles/listcapability?capability_type=Ingest -> capability_schema.input_fields',
      'rendered generically': summarizeFields(withOverlay),
      'excluded (hand-built by ImportConnectorsPage)': Array.from(HAND_BUILT_IMPORT_KEYS),
      'note': Object.keys(withOverlay).length === 0
        ? 'Backend served nothing beyond the hand-built fields — nothing is rendered.'
        : 'These fields appear because the backend serves them, not because they are coded here.',
    });

    return withOverlay;
  }, [ingestCapabilities]);
}

export function ImportSchemaFields({
  values,
  onChange,
  errors,
  disabled,
}: ImportSchemaFieldsProps) {
  const inputFields = useImportSchemaFields();

  /**
   * Seed the schema's own defaults for fields the saved config does not carry,
   * so the form agrees with what the worker will actually do. A field with no
   * declared `default` stays blank.
   */
  useEffect(() => {
    const seeded: ImportSchemaValues = {};
    for (const [key, spec] of Object.entries(inputFields)) {
      if (spec.default === undefined) continue;
      if (values[key] !== undefined) continue;
      seeded[key] = spec.default;
    }
    // No-op once every default is present, so this settles after one pass.
    if (Object.keys(seeded).length > 0) onChange({ ...values, ...seeded });
  }, [inputFields, values, onChange]);

  // Nothing served beyond the hand-built fields — render nothing, so the page is
  // unchanged until the backend has something new to say.
  if (Object.keys(inputFields).length === 0) return null;

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-medium">Additional connector settings</p>
        <p className="text-xs text-muted-foreground">
          Declared by the ingest capability schema.
        </p>
      </div>
      <ProfileFormRenderer
        inputFields={inputFields}
        values={values}
        onChange={onChange}
        errors={errors}
        disabled={disabled}
      />
    </div>
  );
}
