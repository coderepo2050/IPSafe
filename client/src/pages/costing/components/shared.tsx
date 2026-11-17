import type React from "react";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { IconChart, IconList, IconWarning } from "@/lib/icons";
import { fmtNum, qtyEntries, unitLabel, type Quantities } from "../lib/format";

export type ViewMode = "chart" | "list";

/** Chart / List switch used on every data card (COST-25, COST-36). */
export function ViewToggle({ value, onChange }: { value: ViewMode; onChange: (v: ViewMode) => void }) {
  return (
    <ToggleGroup
      type="single"
      size="sm"
      value={value}
      onValueChange={(v) => v && onChange(v as ViewMode)}
      className="rounded-md border p-0.5"
      aria-label="View"
    >
      <ToggleGroupItem value="chart" className="h-7 gap-1.5 px-2 text-xs" aria-label="Chart view">
        <IconChart className="h-3.5 w-3.5" /> Chart
      </ToggleGroupItem>
      <ToggleGroupItem value="list" className="h-7 gap-1.5 px-2 text-xs" aria-label="List view">
        <IconList className="h-3.5 w-3.5" /> List
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

export function DataCard({
  title, subtitle, actions, children, footer, className,
}: {
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("costing-viz flex min-w-0 flex-col overflow-hidden", className)}>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 space-y-0 border-b px-4 py-3 md:px-5">
        <div className="min-w-0">
          <CardTitle className="text-sm font-semibold">{title}</CardTitle>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </CardHeader>
      <CardContent className="flex-1 p-4 md:p-5">{children}</CardContent>
      {footer && <div className="border-t px-4 py-3 text-xs text-muted-foreground md:px-5">{footer}</div>}
    </Card>
  );
}

export function LoadingBlock({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-8 w-full" />
      ))}
    </div>
  );
}

export function ErrorBlock({ error, what }: { error: Error | null; what: string }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      <IconWarning className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        Could not load {what}
        {error?.message ? ` — ${error.message}` : "."}
      </span>
    </div>
  );
}

export function EmptyBlock({ children = "No usage in this scope." }: { children?: React.ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/** One line per unit — tokens and vectors are never added together (COST-65). */
export function QtyLines({ q, className }: { q?: Quantities | null; className?: string }) {
  const entries = qtyEntries(q);
  if (!entries.length) return <span className="text-xs text-muted-foreground">&mdash;</span>;
  return (
    <span className={cn("inline-flex flex-col text-xs tabular-nums", className)}>
      {entries.map(([k, v]) => (
        <span key={k}>
          {fmtNum(v)} <span className="text-muted-foreground">{unitLabel(k)}</span>
        </span>
      ))}
    </span>
  );
}

/** Categorical colour for slot i (fixed order; slot 6+ folds into "Other"). */
export const seriesColor = (i: number): string =>
  i >= 0 && i < 5 ? `var(--series-${i + 1})` : "hsl(var(--muted-foreground))";
