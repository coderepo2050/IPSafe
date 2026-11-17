/**
 * Import connectors — which connector types may be offered.
 *
 * WHY THIS FILE EXISTS
 * `ImportConnectorsPage.tsx` is 2,200 lines, so the headless work lives here
 * instead of growing it further.
 *
 * THE SITUATION
 * The page offers six connector types. Only the folder / file-share connector
 * maps to a real backend capability today. The other five (S3, Google Cloud
 * Storage, Azure Blob, Google Drive, File Upload) are DELIBERATE ROADMAP
 * PLACEHOLDERS: they are shown greyed out with a "(Coming Soon)" label so users
 * can see what is planned. That is intended product behaviour, not a bug, and
 * this module must preserve it.
 *
 * THE APPROACH
 * This module decides which connectors are SELECTABLE, never which are VISIBLE.
 * Every connector stays on screen exactly as before; only its enabled state is
 * computed:
 *   1. If the backend reports enabled ingest capabilities, a connector becomes
 *      selectable when a matching enabled capability exists.
 *   2. Otherwise fall back to the page's own `disabled` flag — i.e. exactly
 *      today's behaviour.
 *
 * The gain over a static flag: when a roadmap connector's worker is actually
 * installed, it stops being "Coming Soon" on its own, with no code change. The
 * loss of a worker likewise greys it out again rather than letting a user pick
 * something that would hang.
 *
 * See: FixSummary/requirements/profile pages/headless-profile-FRONTEND-only.md §4A.1
 */

import { useMemo } from 'react';
import { capabilityKeyOf, type SystemCapability } from '@/contexts/CapabilitiesContext';
import { traceDerived } from '@/lib/headlessTrace';

/** Compare connector ids and capability keys written in different styles. */
export function normalizeConnectorKey(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Alternative spellings a backend capability may use for the same connector.
 * Only used to MATCH an existing capability — never to invent one.
 */
const CONNECTOR_KEY_SYNONYMS: Record<string, string[]> = {
  fileshare: ['folder', 'fileshare', 'filesystem', 'localfolder', 'unc'],
  s3: ['s3', 'awss3', 'amazons3'],
  gcs: ['gcs', 'googlecloudstorage'],
  azureblob: ['azureblob', 'azure', 'blob'],
  googledrive: ['googledrive', 'gdrive', 'drive'],
  fileupload: ['fileupload', 'upload'],
};

/** The minimum shape this module needs from a connector-type row. */
export interface ConnectorTypeLike {
  id: string;
  type: string;
  name: string;
  disabled?: boolean;
}

export interface ConnectorAvailability<T extends ConnectorTypeLike> {
  /** Connector types a user may select right now. */
  selectable: T[];
  /**
   * Connector types shown but not selectable — the "(Coming Soon)" roadmap
   * entries. These are still RENDERED; only their click handling is off.
   */
  comingSoon: T[];
  /** Is this specific connector selectable? Use for the per-card disabled state. */
  isSelectable: (connectorId: string) => boolean;
  /** True when the state came from the page's flags, not from capabilities. */
  usedFallback: boolean;
}

function matchesCapability(connector: ConnectorTypeLike, enabledKeys: Set<string>): boolean {
  const candidates = new Set<string>([
    normalizeConnectorKey(connector.id),
    normalizeConnectorKey(connector.type),
  ]);

  for (const candidate of Array.from(candidates)) {
    for (const synonym of CONNECTOR_KEY_SYNONYMS[candidate] || []) {
      candidates.add(synonym);
    }
  }

  for (const candidate of Array.from(candidates)) {
    if (enabledKeys.has(candidate)) return true;
  }
  return false;
}

/**
 * Work out which connector types are selectable. Never hides anything.
 *
 * Fails safe in both directions:
 *   - No capability data -> fall back to the page's existing `disabled` flags,
 *     so behaviour is exactly what it is today.
 *   - Capability data present but matching nothing -> also fall back, because a
 *     naming mismatch must not grey out every connector including the real one.
 */
export function resolveConnectorAvailability<T extends ConnectorTypeLike>(
  connectorTypes: T[],
  ingestCapabilities: SystemCapability[],
): ConnectorAvailability<T> {
  // `capabilityKeyOf` reads `queue_name` — the identifier the backend actually
  // serves. `capability_key` does not exist on this payload.
  const enabledKeys = new Set(
    ingestCapabilities
      .filter((capability) => capability.is_enabled)
      .map((capability) => normalizeConnectorKey(capabilityKeyOf(capability)))
      .filter((key) => key !== ''),
  );

  let selectable: T[];
  let usedFallback: boolean;

  const byCapability = enabledKeys.size > 0
    ? connectorTypes.filter((c) => matchesCapability(c, enabledKeys))
    : [];

  if (byCapability.length > 0) {
    selectable = byCapability;
    usedFallback = false;
  } else {
    // The page's own flag: today this marks the five roadmap connectors disabled.
    selectable = connectorTypes.filter((c) => !c.disabled);
    usedFallback = true;
  }

  const selectableIds = new Set(selectable.map((c) => c.id));
  const comingSoon = connectorTypes.filter((c) => !selectableIds.has(c.id));

  traceDerived('options', 'Import connector selectability resolved', {
    'source': usedFallback
      ? "page 'disabled' flags (no usable ingest capability data)"
      : '/profiles/listcapability?capability_type=Ingest',
    'enabled ingest queue_name': Array.from(enabledKeys),
    'SELECTABLE': selectable.map((c) => c.id),
    'COMING SOON (shown, greyed out)': comingSoon.map((c) => c.id),
  });

  return {
    selectable,
    comingSoon,
    isSelectable: (connectorId: string) => selectableIds.has(connectorId),
    usedFallback,
  };
}

/** React hook wrapper so the page does not need its own `useMemo`. */
export function useConnectorAvailability<T extends ConnectorTypeLike>(
  connectorTypes: T[],
  ingestCapabilities: SystemCapability[],
): ConnectorAvailability<T> {
  return useMemo(
    () => resolveConnectorAvailability(connectorTypes, ingestCapabilities),
    [connectorTypes, ingestCapabilities],
  );
}
