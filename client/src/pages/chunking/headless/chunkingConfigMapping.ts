/**
 * Chunking profile — reading values out of a saved config.
 *
 * WHY THIS FILE EXISTS
 * A saved chunking config can spell the same field several ways
 * (`ChunkSize` / `chunksize`) and can nest the values one level deeper
 * (`ChunkingConfig: { … }`). `ChunkingPage.tsx` handled that inline in two
 * different places, each with its own slightly different fallback chain — which
 * is exactly why nobody could safely remove the aliases.
 *
 * All of that knowledge now lives here, once. When the backend finishes
 * normalising its field names, delete the alias arrays below and nothing else
 * changes.
 *
 * See: FixSummary/requirements/profile pages/VALIDATION-TRACKING.md
 */

/**
 * Alias spellings still accepted when READING a saved config.
 * The canonical (backend) spelling is the map key.
 *
 * We only ever WRITE the canonical spelling, so every profile re-saved through
 * the page stops depending on these.
 *
 * DELETE THIS MAP once the backend confirms no stored profile uses the old
 * spellings.
 */
const LEGACY_KEY_ALIASES: Record<string, string[]> = {
  ChunkSize: ['chunksize'],
  ChunkOverlap: ['chunkoverlap'],
  ChunkingStrategy: ['chunkingstrategy', 'ChunkType', 'chunktype'],
  ConnectionProfileName: ['ConnectionProfile'],
  EmbeddingProvider: ['embeddingprovider'],
  EmbeddingModel: ['embeddingmodel'],
};

/**
 * A chunking config may store its values at the top level or nested under a
 * `ChunkingConfig` object. Return the object the values actually live in.
 */
export function unwrapChunkingConfig(config: Record<string, any> | undefined): Record<string, any> {
  if (!config) return {};
  return (config.ChunkingConfig || config.chunkingconfig || config) as Record<string, any>;
}

/** Read one value by its canonical key, falling back to the legacy spellings. */
export function readChunkingValue(
  config: Record<string, any> | undefined,
  canonicalKey: string,
): unknown {
  if (!config) return undefined;
  if (config[canonicalKey] !== undefined && config[canonicalKey] !== null) {
    return config[canonicalKey];
  }
  for (const alias of LEGACY_KEY_ALIASES[canonicalKey] || []) {
    if (config[alias] !== undefined && config[alias] !== null) return config[alias];
  }
  return undefined;
}

/**
 * Read a numeric field, keeping the supplied fallback when the stored value is
 * absent or not a number.
 *
 * Note this is a READ convenience, not validation: whether a chunk size is
 * sensible (and whether overlap is smaller than size) is decided by the backend
 * and comes back as a 422.
 */
export function readChunkingNumber(
  config: Record<string, any> | undefined,
  canonicalKey: string,
  fallback: number,
): number {
  const raw = readChunkingValue(config, canonicalKey);
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Read a string field. */
export function readChunkingString(
  config: Record<string, any> | undefined,
  canonicalKey: string,
  fallback = '',
): string {
  const raw = readChunkingValue(config, canonicalKey);
  return raw === undefined || raw === null ? fallback : String(raw);
}
