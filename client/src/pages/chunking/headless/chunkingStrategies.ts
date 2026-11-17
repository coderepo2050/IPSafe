/**
 * Chunking profile — which strategies may be offered.
 *
 * WHY THIS FILE EXISTS
 * `ChunkingPage.tsx` is 5,500 lines, so the headless work lives here instead of
 * growing it further.
 *
 * THE BUG THIS FIXES
 * The strategy picker listed every option `GET /profiles/create-options` returned,
 * with no check that a worker for it actually exists in this deployment. Two of
 * them — `hierarchical` and `recursive_chunking` — have no worker at all. Picking
 * one saved happily and then made the pipeline hang silently at run time, with no
 * error anywhere. That is the single worst failure mode in the profile pages.
 *
 * THE FIX
 * An option is only offered when a matching **enabled** capability exists. The
 * backend already reports which variants are enabled; we simply stop ignoring it.
 * Nothing is hardcoded here — if the deployment later installs a hierarchical
 * chunking worker, the option reappears on its own. Equally, if a worker is
 * removed, its option disappears without a frontend change.
 *
 * See: FixSummary/requirements/profile pages/headless-profile-FRONTEND-only.md §4A.4
 */

import { useMemo } from 'react';
import { capabilityKeyOf, type SystemCapability } from '@/contexts/CapabilitiesContext';
import { traceDerived } from '@/lib/headlessTrace';

/**
 * Compare strategy names written in different styles.
 * `semantic_chunking`, `Semantic Chunking` and `semanticchunking` all collapse to
 * the same key, so a spelling difference between the two endpoints cannot cause a
 * real strategy to be hidden.
 */
export function normalizeStrategyKey(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** The minimum shape this module needs from a create-option row. */
export interface ChunkingOptionLike {
  value: string;
  label?: string;
}

export interface EnabledChunkingOptions<T extends ChunkingOptionLike> {
  /** The options that are safe to offer. */
  options: T[];
  /**
   * Options withheld because no enabled worker backs them. Surfaced so the page
   * can explain a shrunken list rather than silently dropping entries.
   */
  withheld: T[];
  /**
   * True when the capability list could not be read (backend down, or the
   * deployment does not report chunking capabilities). In that case we do NOT
   * filter — hiding every strategy would be a worse failure than showing one too
   * many, and the backend's own save-time check is the real guard.
   */
  unfiltered: boolean;
}

/**
 * Keep only the chunking options backed by an enabled capability.
 *
 * Deliberately fails open: with no capability information we return every option
 * untouched. Filtering to an empty list would make the page look broken whenever
 * the capabilities call fails.
 */
export function filterToEnabledStrategies<T extends ChunkingOptionLike>(
  options: T[],
  capabilities: SystemCapability[],
): EnabledChunkingOptions<T> {
  // `capabilityKeyOf` reads `queue_name`, which is what the backend actually
  // serves. Reading `capability_key` directly yields undefined for every row and
  // would filter EVERY strategy away, leaving an empty picker.
  const enabledKeys = new Set(
    capabilities
      .filter((capability) => capability.is_enabled)
      .map((capability) => normalizeStrategyKey(capabilityKeyOf(capability)))
      .filter((key) => key !== ''),
  );

  if (enabledKeys.size === 0) {
    traceDerived('options', 'Chunking strategies — NOT filtered (no capability data)', {
      'why': 'listcapability returned no enabled chunking variants. Showing all create-options.',
      'from /profiles/create-options': options.map((o) => o.value),
    });
    return { options, withheld: [], unfiltered: true };
  }

  const allowed: T[] = [];
  const withheld: T[] = [];

  for (const option of options) {
    if (enabledKeys.has(normalizeStrategyKey(option.value))) {
      allowed.push(option);
    } else {
      withheld.push(option);
    }
  }

  // Last-resort guard: if the intersection is empty the two sides are naming
  // things differently, which is a data problem, not a signal that the user
  // should be offered nothing. Show everything rather than an empty picker —
  // the backend's save-time check remains the real guard.
  if (allowed.length === 0) {
    traceDerived('options', 'Chunking strategies — NOT filtered (no key overlap)', {
      'why': 'No create-option value matched any enabled capability queue_name. Showing all options rather than an empty picker.',
      'from /profiles/create-options': options.map((o) => o.value),
      'from /profiles/listcapability (enabled)': Array.from(enabledKeys),
    });
    return { options, withheld: [], unfiltered: true };
  }

  traceDerived('options', 'Chunking strategies resolved', {
    'from /profiles/create-options': options.map((o) => o.value),
    'from /profiles/listcapability (enabled queue_name)': Array.from(enabledKeys),
    'OFFERED': allowed.map((o) => o.value),
    'WITHHELD (no installed worker)': withheld.map((o) => o.value),
  });

  return { options: allowed, withheld, unfiltered: false };
}

/** React hook wrapper so the page can use this without its own `useMemo`. */
export function useEnabledChunkingStrategies<T extends ChunkingOptionLike>(
  options: T[],
  capabilities: SystemCapability[],
): EnabledChunkingOptions<T> {
  return useMemo(
    () => filterToEnabledStrategies(options, capabilities),
    [options, capabilities],
  );
}
