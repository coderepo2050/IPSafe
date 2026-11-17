/**
 * The Evaluate tab's extraction result.
 *
 * ── What is drawn, and why that form ────────────────────────────────────────
 * Four different jobs, four different treatments — the form follows the job,
 * not the wish to look busy:
 *
 *   headline counts   -> a KPI row of stat tiles. Five numbers with no shared
 *                        scale; a bar chart of five unrelated quantities would
 *                        invite a comparison that means nothing.
 *   type breakdowns   -> ranked horizontal bars. This IS a magnitude
 *                        comparison over one scale, and long type names
 *                        ("Securities and Exchange Commission") need a
 *                        horizontal axis to stay readable.
 *   token split       -> one stacked bar per metered call. Part-to-whole,
 *                        two parts.
 *   the rows          -> tables, unchanged in substance. The charts summarise;
 *                        the tables remain the complete, copyable record.
 *
 * ── Colour ─────────────────────────────────────────────────────────────────
 * Two slots only, `--viz-1` / `--viz-2` (see index.css), both stepped for the
 * light and dark surfaces and validated for colour-vision deficiency. Bars
 * inside one chart share ONE colour: bar length already encodes the count, so
 * shading each bar by its own value would spend the colour channel restating
 * what length says. Entity types take slot 1, relation types slot 2, so the two
 * breakdowns never look like one series split in half.
 *
 * Values are direct-labelled at every bar tip, so no reading depends on hover,
 * and no text is ever painted in a series colour.
 */

import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type {
  ExtractedEntity,
  ExtractedRelation,
  RuntimeExtractResult,
  RuntimeUsageRow,
} from '@/hooks/useEntityExtraction';
import {
  compactNumber,
  entitySurface,
  entityType,
  foldTail,
  formatConfidence,
  pick,
  relationType,
  splitUsage,
  tallyBy,
  type Tally,
} from './runtimeResultFormat';

/** The two categorical slots, as declared in `index.css`. */
type Slot = 1 | 2;

const slotColor = (slot: Slot) => `rgb(var(--viz-${slot}))`;

// ─────────────────────────────────────────────────────────────────────────────
// Stat tile
// ─────────────────────────────────────────────────────────────────────────────

interface StatTileProps {
  label: string;
  value: string | number;
  /** A short muted line under the value — units, or why the value is absent. */
  hint?: string;
  /** Draws attention with an icon AND a word, never with colour alone. */
  alert?: boolean;
}

function StatTile({ label, value, hint, alert }: StatTileProps) {
  return (
    <div
      className={cn(
        'rounded-lg border bg-card px-3 py-2.5 transition-colors',
        alert && 'border-amber-500/40 bg-amber-50/50 dark:bg-amber-500/5',
      )}
    >
      <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      {/* Proportional figures: `tabular-nums` makes a big standalone number
          look loose. The tables below are where digits must align. */}
      <p className="mt-1 text-2xl font-semibold leading-none">{value}</p>
      {alert ? (
        <p className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 dark:text-amber-400">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          outside the pack
        </p>
      ) : (
        hint && <p className="mt-1.5 text-[10px] text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Ranked horizontal bars
// ─────────────────────────────────────────────────────────────────────────────

interface BreakdownProps {
  title: string;
  caption?: string;
  items: Tally[];
  slot: Slot;
}

function Breakdown({ title, caption, items, slot }: BreakdownProps) {
  const bars = foldTail(items);
  const max = Math.max(...bars.map((bar) => bar.value), 1);

  return (
    <section>
      <header className="mb-2.5 flex items-baseline justify-between gap-3">
        <h4 className="text-sm font-semibold">{title}</h4>
        {caption && (
          <span className="shrink-0 text-[11px] text-muted-foreground">{caption}</span>
        )}
      </header>

      <ul className="space-y-1.5">
        {bars.map((bar) => (
          <li
            key={bar.label}
            title={`${bar.label}: ${bar.value}`}
            className="grid grid-cols-[minmax(0,5.5rem)_1fr_1.75rem] items-center gap-2 sm:grid-cols-[minmax(0,9rem)_1fr_2rem]"
          >
            <span className="truncate text-xs text-muted-foreground">{bar.label}</span>
            {/* Recessive track, then the mark: 8px thick, square at the
                baseline, 4px rounded at the data end. */}
            <span className="block h-2 rounded-sm bg-muted">
              <span
                className="block h-2 rounded-r-[4px]"
                style={{
                  // A count of 1 beside a count of 40 must still be visible.
                  width: `max(3px, ${(bar.value / max) * 100}%)`,
                  backgroundColor: slotColor(slot),
                }}
              />
            </span>
            <span className="text-right text-xs font-medium tabular-nums">{bar.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Token usage — one stacked bar per metered call
// ─────────────────────────────────────────────────────────────────────────────

function LegendKey({ slot, children }: { slot: Slot; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: slotColor(slot) }}
      />
      {children}
    </span>
  );
}

function UsageBreakdown({ usage }: { usage: RuntimeUsageRow[] }) {
  const calls = usage.map(splitUsage);
  const anyCost = calls.some((call) => typeof call.cost === 'number');

  return (
    <section>
      <header className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h4 className="text-sm font-semibold">Usage</h4>
        {/* Two series, so a legend is not optional. */}
        <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
          <LegendKey slot={1}>Input</LegendKey>
          <LegendKey slot={2}>Output</LegendKey>
        </div>
      </header>

      <ul className="space-y-2">
        {calls.map((call, i) => {
          const total = Math.max(call.input + call.output, 1);
          const segments = [
            { slot: 1 as Slot, value: call.input },
            { slot: 2 as Slot, value: call.output },
          ].filter((segment) => segment.value > 0);

          return (
            <li key={`${call.model}-${i}`} className="rounded-lg border p-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate font-mono text-[11px]" title={call.model}>
                  {call.model}
                </span>
                <span className="shrink-0 text-xs font-medium tabular-nums">
                  {compactNumber(call.total)}
                  <span className="ml-1 font-normal text-muted-foreground">tokens</span>
                </span>
              </div>

              {/* The 2px gap is the surface separating the two fills — no
                  stroke is drawn around either segment. */}
              <div className="mt-2 flex h-2 gap-[2px]">
                {segments.map((segment, index) => (
                  <span
                    key={segment.slot}
                    className={cn(
                      'h-2',
                      index === segments.length - 1 && 'rounded-r-[4px]',
                    )}
                    style={{
                      width: `${(segment.value / total) * 100}%`,
                      backgroundColor: slotColor(segment.slot),
                    }}
                  />
                ))}
              </div>

              <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  Input {call.input.toLocaleString()} · Output {call.output.toLocaleString()}
                </span>
                {typeof call.cost === 'number' && (
                  <span className="tabular-nums">${call.cost.toFixed(4)}</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {!anyCost && (
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          The preview worker meters quantity only — it sends no price, so Cost reads “—”. The
          token counts above are the billable amount.
        </p>
      )}
    </section>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Tables — the complete record the charts summarise
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A scroll box whose header stays put.
 *
 * `bg-card` on the header is load-bearing, not decoration: a translucent header
 * lets the rows scrolling underneath show THROUGH the column names, which is
 * exactly the smear this replaces. Opaque fill plus `z-10` keeps the two apart.
 */
function ScrollTable({
  headers,
  maxHeight,
  children,
}: {
  headers: Array<{ label: string; align?: 'left' | 'right' }>;
  maxHeight: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('overflow-auto rounded-md border', maxHeight)}>
      <table className="w-full min-w-[26rem] text-xs">
        <thead className="sticky top-0 z-10 bg-card">
          <tr>
            {headers.map((header) => (
              <th
                key={header.label}
                className={cn(
                  'whitespace-nowrap border-b bg-muted p-2 font-medium',
                  header.align === 'right' ? 'text-right' : 'text-left',
                )}
              >
                {header.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">{children}</tbody>
      </table>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

export interface ExtractionResultPanelProps {
  result: RuntimeExtractResult;
  entities: ExtractedEntity[];
  relations: ExtractedRelation[];
  usage: RuntimeUsageRow[];
}

export function ExtractionResultPanel({
  result,
  entities,
  relations,
  usage,
}: ExtractionResultPanelProps) {
  const unmapped = result.unmapped_type_count ?? 0;
  const totalTokens = usage.reduce((sum, row) => sum + splitUsage(row).total, 0);

  const entityTypes = tallyBy(entities, entityType);
  const relationTypes = tallyBy(relations, relationType);

  return (
    <div className="space-y-5">
      {/* Headline counts. Two per row on a phone, four side by side on a wide
          screen — the tiles reflow rather than squeezing to illegibility.
          No cost tile: FinOps v1 is usage-only, the backend reports no money. */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatTile label="Entities" value={entities.length} />
        <StatTile label="Relations" value={relations.length} />
        <StatTile label="Unmapped" value={unmapped} alert={unmapped > 0} />
        <StatTile
          label="Tokens"
          value={totalTokens > 0 ? compactNumber(totalTokens) : '—'}
          hint={usage.length > 1 ? `${usage.length} model calls` : undefined}
        />
      </div>

      {/* Breakdowns, side by side once there is room for both. */}
      {(entityTypes.length > 0 || relationTypes.length > 0) && (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          {entityTypes.length > 0 && (
            <Breakdown
              title="Entity types"
              caption={`${entities.length} across ${entityTypes.length} types`}
              items={entityTypes}
              slot={1}
            />
          )}
          {relationTypes.length > 0 && (
            <Breakdown
              title="Relation types"
              caption={`${relations.length} across ${relationTypes.length} types`}
              items={relationTypes}
              slot={2}
            />
          )}
        </div>
      )}

      <section>
        <h4 className="mb-2.5 text-sm font-semibold">Entities</h4>
        {entities.length === 0 ? (
          <p className="text-xs italic text-muted-foreground">No entities extracted.</p>
        ) : (
          <ScrollTable
            maxHeight="max-h-64"
            headers={[
              { label: 'Surface' },
              { label: 'Type' },
              { label: 'Confidence', align: 'right' },
              { label: 'External ID' },
            ]}
          >
            {entities.map((entity, i) => (
              <tr key={`${entitySurface(entity)}-${i}`} className="hover:bg-muted/40">
                <td className="p-2">{entitySurface(entity) ?? '—'}</td>
                <td className="p-2">
                  <Badge variant="outline" className="whitespace-nowrap text-[10px]">
                    {entityType(entity) ?? '—'}
                  </Badge>
                </td>
                <td className="p-2 text-right tabular-nums">
                  {formatConfidence(pick(entity.confidence, entity.score))}
                </td>
                <td className="p-2 font-mono text-[10px] text-muted-foreground">
                  {entity.external_id || '—'}
                </td>
              </tr>
            ))}
          </ScrollTable>
        )}
      </section>

      <section>
        <h4 className="mb-2.5 text-sm font-semibold">Relations</h4>
        {relations.length === 0 ? (
          <p className="text-xs italic text-muted-foreground">No relations extracted.</p>
        ) : (
          <ScrollTable
            maxHeight="max-h-52"
            headers={[{ label: 'Type' }, { label: 'Source' }, { label: 'Target' }]}
          >
            {relations.map((relation, i) => (
              <tr key={`${relationType(relation)}-${i}`} className="hover:bg-muted/40">
                <td className="p-2">
                  <Badge variant="outline" className="whitespace-nowrap text-[10px]">
                    {relationType(relation) ?? '—'}
                  </Badge>
                </td>
                <td className="p-2">{pick(relation.src, relation.source) ?? '—'}</td>
                <td className="p-2">{pick(relation.dst, relation.target) ?? '—'}</td>
              </tr>
            ))}
          </ScrollTable>
        )}
      </section>

      {usage.length > 0 && <UsageBreakdown usage={usage} />}
    </div>
  );
}
