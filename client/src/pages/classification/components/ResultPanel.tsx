import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatQuantity } from '../lib/task';
import type { ClassificationResult } from '../lib/types';

function ConfidenceBar({ value }: { value: number | undefined }) {
  if (typeof value !== 'number') return <span className="text-muted-foreground">—</span>;
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div className="flex items-center gap-2">
      <div
        className="h-1.5 w-16 overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={value}
        aria-label="Confidence"
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      <span className="tabular-nums">{value.toFixed(2)}</span>
    </div>
  );
}

function Flag({ on, label, tone }: { on?: boolean; label: string; tone: 'amber' | 'slate' }) {
  if (!on) return null;
  return (
    <Badge
      variant="outline"
      className={
        tone === 'amber'
          ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400'
          : 'bg-muted text-muted-foreground'
      }
    >
      {label}
    </Badge>
  );
}


function Summary({ result }: { result: ClassificationResult }) {
  const item = (label: string, value: React.ReactNode) => (
    <div className="rounded-lg border bg-background px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold">{value}</dd>
    </div>
  );
  const num = (v: number | undefined) => (typeof v === 'number' ? v.toFixed(2) : '—');
  return (
    <dl className="grid grid-cols-2 gap-2 md:grid-cols-5">
      {item('Primary label', result.primary_label ?? '—')}
      {item('Primary confidence', num(result.primary_confidence))}
      {item('Overall confidence', num(result.overall_confidence))}
      {item('Requires review', result.requires_review ? 'Yes' : 'No')}
      {item('Fallback used', result.fallback_used ? 'Yes' : 'No')}
    </dl>
  );
}

function SingleResult({ result, costNote }: { result: ClassificationResult; costNote: string }) {
  const dims = Object.entries(result.dimensions ?? {});
  const usage = result.usage ?? [];
  return (
    <div className="space-y-4">
      <Summary result={result} />

      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Dimension</TableHead>
              <TableHead>Label</TableHead>
              <TableHead>Confidence</TableHead>
              <TableHead>Strategy</TableHead>
              <TableHead>Flags</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {dims.map(([dim, d]) => (
              <TableRow key={dim}>
                <TableCell className="font-mono text-xs">{dim}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="secondary">{d.label ?? '—'}</Badge>
                    {(d.multi_label?.length ?? 0) > 1 && (
                      <span className="text-xs text-muted-foreground" title={d.multi_label?.join(', ')}>
                        +{(d.multi_label?.length ?? 1) - 1} more
                      </span>
                    )}
                  </div>
                  {/* CLF-84 */}
                  {d.fallback_reason && (
                    <p className="mt-1 text-xs text-muted-foreground">Fallback: {d.fallback_reason}</p>
                  )}
                </TableCell>
                <TableCell>
                  <ConfidenceBar value={d.confidence} />
                </TableCell>
                <TableCell>
                  <code className="text-xs">{d.strategy_used ?? '—'}</code>
                  {/* zero_shot_llm:guardrail_blocked — the guardrail stopped the text before the model. */}
                  {d.strategy_used?.endsWith(':guardrail_blocked') && (
                    <p className="mt-1 text-xs text-muted-foreground">Blocked by the guardrail profile</p>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    <Flag on={d.requires_review} label="review" tone="amber" />
                    <Flag on={d.fallback_used} label="fallback" tone="slate" />
                    {!d.requires_review && !d.fallback_used && <span className="text-xs text-muted-foreground">—</span>}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {dims.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-sm text-muted-foreground">
                  The worker returned no dimensions.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* CLF-82 — hidden when nothing was metered */}
      {usage.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-semibold">
            Cost <span className="font-normal text-muted-foreground">— {costNote}</span>
          </h4>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Category</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead>Quantity</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {usage.map((u, i) => (
                  <TableRow key={`${u.charge_category}-${u.model}-${i}`}>
                    <TableCell>{u.charge_category ?? '—'}</TableCell>
                    <TableCell>{u.provider_name ?? '—'}</TableCell>
                    <TableCell>{u.model ?? '—'}</TableCell>
                    <TableCell className="text-xs">{formatQuantity(u.quantity)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}

interface ResultPanelProps {
  result: ClassificationResult;
  /** Where the cost was recorded, e.g. "recorded as runtime_test". */
  costNote: string;
}

/** CLF-80 … CLF-84, and one block per folder for pipeline results (CLF-99). */
export function ResultPanel({ result, costNote }: ResultPanelProps) {
  const folders = Array.isArray(result.folders) ? result.folders.filter(Boolean) : [];
  if (folders.length > 0 && !result.dimensions) {
    return (
      <div className="space-y-6">
        {folders.map((f, i) => (
          <section key={String(f.folder_id ?? i)} className="space-y-2">
            <h4 className="font-mono text-xs text-muted-foreground">folder {String(f.folder_id ?? i + 1)}</h4>
            <SingleResult result={f} costNote={costNote} />
          </section>
        ))}
      </div>
    );
  }
  return <SingleResult result={result} costNote={costNote} />;
}
