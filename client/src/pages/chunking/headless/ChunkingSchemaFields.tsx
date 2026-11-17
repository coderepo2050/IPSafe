/**
 * Chunking profile — the schema-driven fields for the SELECTED strategy.
 *
 * WHY THIS FILE EXISTS
 * Each chunking strategy declares its own fields, and the page only hand-builds
 * the ones `fixed_characters` needs (ChunkSize / ChunkOverlap) plus the shared
 * embedding controls. Everything else a strategy declares was rendered nowhere,
 * so choosing a strategy appeared to "load no fields".
 *
 * Verified against the live backend on 2026-07-30:
 *
 *   fixed_characters   ChunkSize, ChunkOverlap            (hand-built already)
 *   sentence_chunking  SentencesPerChunk                  <- was MISSING
 *   semantic_chunking  ExcludeFurniture, Embedding*       <- ExcludeFurniture MISSING
 *   page_chunking      (no user-configurable fields)
 *
 * This component renders whatever the selected strategy declares that the page
 * does not already own — so a field the backend adds to any strategy appears
 * with no further code change.
 */

import { useMemo } from 'react';
import { ProfileFormRenderer } from '@/components/profile-form';
import {
  useCapabilities,
  mergedInputFields,
  capabilityKeyOf,
} from '@/contexts/CapabilitiesContext';
import type { ProfileInputFields } from '@/types/profileSchema';
import type { DistributedErrors } from '@/lib/profileErrors';
import { traceDerived, summarizeFields } from '@/lib/headlessTrace';
import { normalizeStrategyKey } from './chunkingStrategies';

/**
 * Config keys the Chunking page hand-builds itself, plus the dispatch/runtime
 * keys that are never user input. Anything else the schema declares is rendered
 * generically by this component.
 */
const HAND_BUILT_OR_RUNTIME = new Set([
  // Hand-built by ChunkingPage
  'ChunkSize',
  'ChunkOverlap',
  'ConnectionProfileName',
  'EmbeddingProvider',
  'EmbeddingModel',
  'description',
  'name',
  // Runtime / dispatch plumbing — supplied by the pipeline, not the user
  'folder_id',
  'ChunkingStrategy',
]);

export interface ChunkingSchemaFieldsProps {
  /** The selected strategy, as the picker's option value (e.g. `sentence_chunking`). */
  strategyValue: string;
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
  errors: DistributedErrors;
  disabled?: boolean;
}

/** Resolve the extra fields the selected strategy declares. */
function useStrategyExtraFields(strategyValue: string): ProfileInputFields {
  const { chunkingCapabilities } = useCapabilities();

  return useMemo(() => {
    const wanted = normalizeStrategyKey(strategyValue);
    if (!wanted) return {};

    const capability = chunkingCapabilities
      .filter((c) => c.is_enabled)
      .find((c) => normalizeStrategyKey(capabilityKeyOf(c)) === wanted);

    if (!capability) return {};

    const extra: ProfileInputFields = {};
    for (const [key, spec] of Object.entries(mergedInputFields(capability))) {
      if (HAND_BUILT_OR_RUNTIME.has(key)) continue;
      extra[key] = spec;
    }

    traceDerived('schema', `Chunking extra fields for "${strategyValue}"`, {
      'source': '/profiles/listcapability?capability_type=Chunking -> capability_schema.input_fields',
      'matched capability queue_name': capabilityKeyOf(capability),
      'rendered generically': summarizeFields(extra),
      'excluded (hand-built or runtime)': Array.from(HAND_BUILT_OR_RUNTIME),
    });

    return extra;
  }, [chunkingCapabilities, strategyValue]);
}

export function ChunkingSchemaFields({
  strategyValue,
  values,
  onChange,
  errors,
  disabled,
}: ChunkingSchemaFieldsProps) {
  const inputFields = useStrategyExtraFields(strategyValue);

  // Nothing extra for this strategy — render nothing rather than an empty block.
  if (Object.keys(inputFields).length === 0) return null;

  return (
    <div className="space-y-4">
      <hr className="border-border" />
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
