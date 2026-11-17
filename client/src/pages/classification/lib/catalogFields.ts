/**
 * Readers over the catalog's `config_fields` (Q5: editors are catalog-driven).
 *
 * The catalog describes fields loosely — `"exact|fuzzy|regex"` is an enum,
 * `"float?"` an optional number, `shape: "per_label"` a rule list per taxonomy
 * label. These helpers turn that into what the editors render, so a new option
 * value (e.g. a fourth match mode) appears without a frontend change.
 */

import type { CatalogConfigField, CatalogStrategy, ClassificationCatalog } from './types';

export function findStrategy(
  catalog: ClassificationCatalog | undefined,
  type: string,
): CatalogStrategy | undefined {
  return catalog?.strategies.find((s) => s.type === type);
}

/** `"a|b|c"` → `["a","b","c"]`; anything else → `[]`. */
export function enumOptions(spec: string | undefined): string[] {
  if (!spec || !spec.includes('|')) return [];
  return spec
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The `item` of the strategy's per-label field (e.g. keyword `patterns`). */
export function perLabelItem(strategy: CatalogStrategy | undefined): Record<string, string> | undefined {
  return strategy?.config_fields?.find((f) => f.shape === 'per_label')?.item;
}

/** Plain typed fields (`bool` / `int` / `str`) — Template match's signals. */
export function scalarFields(strategy: CatalogStrategy | undefined): CatalogConfigField[] {
  return (strategy?.config_fields ?? []).filter(
    (f) => !f.shape && !f.source && (f.type === 'bool' || f.type === 'int' || f.type === 'float'),
  );
}

/** Connection categories, split on `|` (the catalog sends one string). */
export function connectionCategories(strategy: CatalogStrategy | undefined): string[] {
  return (strategy?.connection_category ?? '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Match modes for a per-label rule list, falling back to the POC's defaults. */
export function modeOptions(strategy: CatalogStrategy | undefined, fallback: string[]): string[] {
  const opts = enumOptions(perLabelItem(strategy)?.mode);
  return opts.length ? opts : fallback;
}

/** Metadata fields (`source_path|filename|extension`). */
export function metadataFieldOptions(strategy: CatalogStrategy | undefined): string[] {
  const opts = enumOptions(perLabelItem(strategy)?.field);
  return opts.length ? opts : ['source_path', 'filename', 'extension'];
}

/** True when the per-label item declares `fuzzy_threshold`. */
export function supportsFuzzyThreshold(strategy: CatalogStrategy | undefined): boolean {
  return Boolean(perLabelItem(strategy)?.fuzzy_threshold);
}

/**
 * `min_kv_pairs` is only meaningful when `has_kv_pairs` is on (CLF-52). The
 * catalog does not say so; the pairing is read from the names.
 */
export function gatingToggle(fieldName: string, fields: CatalogConfigField[]): string | undefined {
  if (!fieldName.startsWith('min_')) return undefined;
  const toggle = `has_${fieldName.slice(4)}`;
  return fields.some((f) => f.name === toggle && f.type === 'bool') ? toggle : undefined;
}

/** "min_kv_pairs" → "Min KV pairs". */
export function humanizeField(name: string): string {
  const words = name.split('_').map((w) => (w === 'kv' ? 'KV' : w));
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
