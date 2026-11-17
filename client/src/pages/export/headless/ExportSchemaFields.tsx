/**
 * Export profile — the schema-driven part of the form.
 *
 * WHY THIS FILE EXISTS
 * `ExportPage.tsx` is already long, so the headless portion lives here instead of
 * growing it further. This component renders every field the backend's export
 * capability schema declares that the hand-built form does not already own —
 * today `SearchType` (the vector distance metric), `Compression` and `IndexType`.
 * None of them is hardcoded: they appear because the backend serves them, and a
 * field the backend adds tomorrow appears here too with no change to this file.
 *
 * WHERE IT RENDERS
 * Inline, directly beneath the vector-database fields it belongs with — these are
 * all choices about how the vector collection gets built, so splitting them into a
 * separate card lower down the page made them read as unrelated settings. This
 * component therefore renders bare fields, and the page owns the surrounding
 * layout.
 *
 * If the backend serves nothing beyond the hand-built fields, this renders nothing
 * at all and the page looks exactly as it did before.
 */

import { useEffect, useMemo } from 'react';
import { ProfileFormRenderer, withPresentationOverlay } from '@/components/profile-form';
import { useCapabilities, mergedInputFields } from '@/contexts/CapabilitiesContext';
import type { ProfileInputFields } from '@/types/profileSchema';
import type { DistributedErrors } from '@/lib/profileErrors';
import { traceDerived, summarizeFields } from '@/lib/headlessTrace';
import {
  EXPORT_PRESENTATION_OVERLAY,
  HAND_BUILT_EXPORT_KEYS,
  type ExportSchemaValues,
} from './exportConfigMapping';

export interface ExportSchemaFieldsProps {
  values: ExportSchemaValues;
  onChange: (values: ExportSchemaValues) => void;
  errors: DistributedErrors;
  disabled?: boolean;
}

/**
 * Read the export form definition from the capabilities the backend serves.
 *
 * Every enabled export variant is unioned so a field that only one variant
 * declares still appears. Fields the hand-built form already renders are
 * removed, so nothing is drawn twice.
 */
function useExportSchemaFields(): ProfileInputFields {
  const { exportCapabilities } = useCapabilities();

  return useMemo(() => {
    const merged: ProfileInputFields = {};

    for (const capability of exportCapabilities.filter((c) => c.is_enabled)) {
      for (const [key, spec] of Object.entries(mergedInputFields(capability))) {
        if (HAND_BUILT_EXPORT_KEYS.has(key)) continue;
        merged[key] = spec;
      }
    }

    const withOverlay = withPresentationOverlay(merged, EXPORT_PRESENTATION_OVERLAY);

    traceDerived('schema', 'Export schema-driven fields resolved', {
      'source': '/profiles/listcapability?capability_type=Export -> capability_schema.input_fields',
      'rendered generically': summarizeFields(withOverlay),
      'excluded (hand-built by ExportPage)': Array.from(HAND_BUILT_EXPORT_KEYS),
      'note': Object.keys(withOverlay).length === 0
        ? 'Backend served nothing beyond the hand-built fields — nothing is rendered.'
        : 'These fields appear because the backend serves them, not because they are coded here.',
    });

    return withOverlay;
  }, [exportCapabilities]);
}

export function ExportSchemaFields({
  values,
  onChange,
  errors,
  disabled,
}: ExportSchemaFieldsProps) {
  const inputFields = useExportSchemaFields();

  /**
   * Seed the schema's own defaults for fields the saved config does not carry.
   *
   * Profiles created before a field existed simply have no value for it — verified
   * against the live API: `dataprivacy_explort_profile1` and `aml_ls` both store
   * `vectordatabase`, `vectordatabasetable`, … and no `IndexType` / `Compression` /
   * `SearchType` at all. Rendering that as an empty "Select an option" is
   * misleading: the backend applies its declared default (`graph`, `balanced`,
   * `cosine`) whether or not the value is stored, so the box says "unset" while the
   * export is in fact configured.
   *
   * Showing the default makes the form agree with what will actually happen. It is
   * driven entirely by the schema — a field with no `default` stays blank.
   */
  useEffect(() => {
    const seeded: ExportSchemaValues = {};
    for (const [key, spec] of Object.entries(inputFields)) {
      if (spec.default === undefined) continue;
      if (values[key] !== undefined) continue;
      seeded[key] = spec.default;
    }
    // No-op once every default is present, so this settles after one pass.
    if (Object.keys(seeded).length > 0) onChange({ ...values, ...seeded });
  }, [inputFields, values, onChange]);

  // Nothing served beyond the hand-built fields — render nothing at all, so the
  // page is unchanged until the backend has something to say.
  if (Object.keys(inputFields).length === 0) return null;

  return (
    <ProfileFormRenderer
      inputFields={inputFields}
      values={values}
      onChange={onChange}
      errors={errors}
      disabled={disabled}
    />
  );
}
