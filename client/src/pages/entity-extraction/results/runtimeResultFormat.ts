/**
 * Formatting and aggregation for the Evaluate tab's extraction result.
 *
 * Kept out of the page file (and out of the panel component) because these are
 * pure functions over the worker's payload — no React, no styling — so they can
 * be read, reasoned about and reused on their own.
 *
 * Nothing here interprets the data. Counting entity types is arithmetic over
 * whatever the worker sent; the ontology decides what the types MEAN, and this
 * file never second-guesses it.
 */

import type {
  ExtractedEntity,
  ExtractedRelation,
  RuntimeExtractResult,
  RuntimeUsageRow,
} from '@/hooks/useEntityExtraction';
import { usageTokens } from '@/hooks/useEntityExtraction';

/** Read a value the worker may spell either of two ways. */
export function pick<T>(...candidates: Array<T | undefined | null>): T | undefined {
  for (const c of candidates) {
    if (c !== undefined && c !== null && c !== '') return c as T;
  }
  return undefined;
}

/** The ontology pack's version, under whichever key the worker used. */
export function packVersion(result: RuntimeExtractResult): string | undefined {
  const version = pick(result.ontology_version, result.ontology_pack_version, result.version);
  return version === undefined ? undefined : String(version);
}

export function formatConfidence(value: number | undefined): string {
  if (typeof value !== 'number' || Number.isNaN(value)) return '—';
  return value <= 1 ? `${(value * 100).toFixed(1)}%` : value.toFixed(2);
}

/** An entity's matched text, `surface_form` first — see the type's own note. */
export function entitySurface(entity: ExtractedEntity): string | undefined {
  return pick(entity.surface_form, entity.surface, entity.text);
}

export function entityType(entity: ExtractedEntity): string | undefined {
  return pick(entity.type, entity.entity_type);
}

export function relationType(relation: ExtractedRelation): string | undefined {
  return pick(relation.type, relation.relation_type);
}

/** One bar in a breakdown chart. */
export interface Tally {
  label: string;
  value: number;
}

/**
 * Count rows by a key, highest first.
 *
 * Ties keep the order the worker sent, so two types with the same count do not
 * swap places between two runs of the same text.
 */
export function tallyBy<T>(rows: T[], keyOf: (row: T) => string | undefined): Tally[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = keyOf(row) ?? 'Unknown';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts, ([label, value]) => ({ label, value })).sort(
    (a, b) => b.value - a.value,
  );
}

/**
 * Cap a breakdown at `limit` bars, gathering the rest into one "Other" row.
 *
 * Past roughly seven bars the eye stops comparing lengths and starts reading a
 * list — and the full table sits directly below, so nothing is hidden by this.
 */
export function foldTail(items: Tally[], limit = 7): Tally[] {
  if (items.length <= limit) return items;

  const head = items.slice(0, limit);
  const tail = items.slice(limit);
  const rest = tail.reduce((sum, item) => sum + item.value, 0);

  return [...head, { label: `Other (${tail.length} types)`, value: rest }];
}

/** One metered call, split into the two token kinds the FinOps contract meters. */
export interface UsageSplit {
  model: string;
  input: number;
  output: number;
  total: number;
  cost: number | undefined;
}

export function splitUsage(row: RuntimeUsageRow): UsageSplit {
  const input = row.quantity?.input_tokens ?? row.prompt_tokens ?? 0;
  const output = row.quantity?.output_tokens ?? row.completion_tokens ?? 0;

  return {
    model: pick(row.model, row.provider_name, row.provider) ?? '—',
    input,
    output,
    // `usageTokens` is the single reader for the total, so a row that carries
    // only a flat `total_tokens` still reports the right number here.
    total: usageTokens(row),
    cost: pick<number>(row.cost, row.cost_usd),
  };
}

/** `1546` -> `1,546`; `24500` -> `24.5K`. Keeps a stat tile one line wide. */
export function compactNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) < 10_000) return value.toLocaleString();
  if (Math.abs(value) < 1_000_000) return `${(value / 1_000).toFixed(1)}K`;
  return `${(value / 1_000_000).toFixed(1)}M`;
}
