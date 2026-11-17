import { useMemo, useState } from "react";
import type React from "react";
import {
  Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip as UiTooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  IconActivity, IconDatabase, IconDocument, IconInfo, IconMetrics, IconSearch,
} from "@/lib/icons";
import {
  categoryLabel, fmtCompact, fmtNum, fmtRatio, perUnitView, qtyEntries, unitLabel, type Quantities,
} from "../lib/format";
import {
  useKindGrouped, useSummary, useUnitEconomics, type GroupedRow, type Kind,
} from "../lib/api";
import {
  DataCard, EmptyBlock, ErrorBlock, LoadingBlock, QtyLines, ViewToggle, seriesColor, type ViewMode,
} from "./shared";
import { TrendCard } from "./TrendCard";

// ─── KPI tiles ───────────────────────────────────────────────────────────────

function Kpi({
  label, icon: Icon, loading, children, sub,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  loading?: boolean;
  children: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <Card className="min-w-0">
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          {loading ? (
            <Skeleton className="mt-2 h-7 w-24" />
          ) : (
            <>
              <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{children}</div>
              {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
            </>
          )}
        </div>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-[18px] w-[18px]" />
        </div>
      </CardContent>
    </Card>
  );
}

/** Per-unit figures: one line per unit; `{}` means nothing to divide by → "n/a" (COST-64). */
function PerUnit({ q }: { q?: Quantities }) {
  const entries = perUnitView(q);
  if (entries === "none") return <span className="text-muted-foreground">&mdash;</span>;
  if (entries === "na") {
    return (
      <span className="text-muted-foreground" title="Nothing to divide by in this scope">n/a</span>
    );
  }
  return (
    <span className="flex flex-col gap-0.5 text-sm font-medium">
      {entries.map(([k, v]) => (
        <span key={k}>
          {fmtRatio(v)} <span className="font-normal text-muted-foreground">{unitLabel(k)}</span>
        </span>
      ))}
    </span>
  );
}

function Hint({ text }: { text: string }) {
  return (
    <TooltipProvider>
      <UiTooltip>
        <TooltipTrigger asChild>
          <button type="button" className="ml-1 inline-flex align-middle text-muted-foreground" aria-label={text}>
            <IconInfo className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs text-xs">{text}</TooltipContent>
      </UiTooltip>
    </TooltipProvider>
  );
}

function KpiRow({ kind, params }: { kind: Kind; params: Record<string, string> }) {
  const totals = useKindGrouped([], params, kind);
  const summary = useSummary(params);
  const ue = useUnitEconomics(params);

  const t = totals.rows?.[0];
  const events = t?.events ?? 0;
  const [first, ...rest] = qtyEntries(t?.quantities);

  const unitCount = kind === "pipeline" ? summary.data?.documents : ue.data?.queries;
  const perUnit = kind === "pipeline" ? ue.data?.quantities_per_document : ue.data?.quantities_per_query;

  return (
    <div className="space-y-3">
    {!totals.split && (
      <p className="flex items-start gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <IconInfo className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        The backend did not return caller types, so these totals include both pipeline and search usage.
      </p>
    )}
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {kind === "pipeline" ? (
        <Kpi label="Documents" icon={IconDatabase} loading={summary.isLoading}>
          {summary.isError ? (
            <span className="text-base text-muted-foreground">unavailable</span>
          ) : unitCount === 0 && events > 0 ? (
            <span>
              &mdash;
              <Hint text="Documents are counted on embedding events only, so this scope has none to count." />
            </span>
          ) : (
            fmtNum(unitCount)
          )}
        </Kpi>
      ) : (
        <Kpi label="Searches" icon={IconSearch} loading={ue.isLoading} sub="distinct searches, not events">
          {ue.isError ? <span className="text-base text-muted-foreground">unavailable</span> : fmtNum(unitCount)}
        </Kpi>
      )}

      <Kpi
        label="Usage"
        icon={IconActivity}
        loading={totals.isLoading}
        sub={rest.length ? rest.map(([k, v]) => `${fmtCompact(v)} ${unitLabel(k)}`).join(" · ") : undefined}
      >
        {totals.isError ? (
          <span className="text-base text-muted-foreground">unavailable</span>
        ) : first ? (
          <span title={`${fmtNum(first[1])} ${unitLabel(first[0])}`}>
            {fmtCompact(first[1])} <span className="text-sm font-normal text-muted-foreground">{unitLabel(first[0])}</span>
          </span>
        ) : (
          <span className="text-muted-foreground">&mdash;</span>
        )}
      </Kpi>

      <Kpi
        label="Events"
        icon={IconMetrics}
        loading={totals.isLoading}
        sub={t?.estimated_events ? `${fmtNum(t.estimated_events)} estimated` : undefined}
      >
        {totals.isError ? <span className="text-base text-muted-foreground">unavailable</span> : fmtNum(events)}
      </Kpi>

      <Kpi label={kind === "pipeline" ? "Per document" : "Per search"} icon={IconDocument} loading={ue.isLoading}>
        {ue.isError ? <span className="text-base text-muted-foreground">unavailable</span> : <PerUnit q={perUnit} />}
      </Kpi>
    </div>
    </div>
  );
}

// ─── Usage list (List view shared by both cards) ─────────────────────────────

interface UsageItem {
  key: string;
  label: string;
  sub?: string;
  events: number;
  quantities: Quantities;
  color?: string;
  /** Axis tick text for the bar chart. */
  axis?: string;
}

function UsageList({ items }: { items: UsageItem[] }) {
  const max = Math.max(1, ...items.map((i) => i.events));
  return (
    <ul className="space-y-4">
      {items.map((it) => (
        <li key={it.key}>
          <div className="flex items-start justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
              {it.color && <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: it.color }} />}
              <span className="min-w-0 truncate" title={it.sub ? `${it.label} · ${it.sub}` : it.label}>
                {it.label}
                {it.sub && <span className="ml-1 font-normal text-muted-foreground">&middot; {it.sub}</span>}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-0.5">
              <QtyLines q={it.quantities} className="items-end" />
              <span className="text-[11px] text-muted-foreground tabular-nums">{fmtNum(it.events)} events</span>
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full"
              style={{ width: `${(it.events / max) * 100}%`, background: it.color ?? seriesColor(0) }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: UsageItem }> }) {
  if (!active || !payload?.length) return null;
  const it = payload[0].payload;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">
        {it.label}
        {it.sub && <span className="font-normal text-muted-foreground"> &middot; {it.sub}</span>}
      </p>
      <p className="mt-1 tabular-nums">{fmtNum(it.events)} events</p>
      <QtyLines q={it.quantities} className="mt-0.5" />
    </div>
  );
}

// ─── Usage by charge category (donut) ────────────────────────────────────────

function CategoryCard({
  kind, params, colorOrder,
}: {
  kind: Kind;
  params: Record<string, string>;
  colorOrder: string[];
}) {
  const [view, setView] = useState<ViewMode>("chart");
  const q = useKindGrouped(["charge_category"], params, kind);

  const items: UsageItem[] = useMemo(() => {
    const rows = q.rows ?? [];
    const top = rows.slice(0, 5);
    const other = rows.slice(5);
    const out: UsageItem[] = top.map((r) => {
      const c = String(r.charge_category ?? "");
      const slot = colorOrder.indexOf(c);
      return {
        key: c || "\u0000",
        label: c ? categoryLabel(c) : "Unattributed",
        events: r.events,
        quantities: r.quantities,
        color: seriesColor(slot >= 0 ? slot : 5),
      };
    });
    if (other.length) out.push(foldOther(other, "Other categories"));
    return out;
  }, [q.rows, colorOrder]);

  const total = items.reduce((s, i) => s + i.events, 0);

  return (
    <DataCard
      title="Usage by charge category"
      subtitle="share of events"
      actions={<ViewToggle value={view} onChange={setView} />}
    >
      {q.isLoading ? (
        <LoadingBlock />
      ) : q.isError ? (
        <ErrorBlock error={q.error} what="usage by category" />
      ) : items.length === 0 ? (
        <EmptyBlock />
      ) : view === "list" ? (
        <UsageList items={items} />
      ) : (
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="h-48 w-48 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={items}
                  dataKey="events"
                  nameKey="label"
                  innerRadius="62%"
                  outerRadius="100%"
                  paddingAngle={items.length > 1 ? 1.5 : 0}
                  stroke="hsl(var(--card))"
                  strokeWidth={2}
                  isAnimationActive={false}
                >
                  {items.map((it) => (
                    <Cell key={it.key} fill={it.color} />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          {/* Legend doubles as direct labels: identity never relies on colour alone. */}
          <ul className="w-full min-w-0 space-y-2">
            {items.map((it) => (
              <li key={it.key} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: it.color }} />
                  <span className="truncate font-medium">{it.label}</span>
                </span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {fmtNum(it.events)} <span className="text-xs">({total ? Math.round((it.events / total) * 100) : 0}%)</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </DataCard>
  );
}

// ─── Usage by provider / model (horizontal bars) ─────────────────────────────

const MAX_BARS = 10;

function foldOther(rows: GroupedRow[], label: string): UsageItem {
  const quantities: Quantities = {};
  rows.forEach((r) =>
    Object.entries(r.quantities ?? {}).forEach(([k, v]) => (quantities[k] = (quantities[k] ?? 0) + v)),
  );
  return {
    key: "__other__",
    label: `${label} (${rows.length})`,
    events: rows.reduce((s, r) => s + r.events, 0),
    quantities,
    color: seriesColor(5),
    axis: `${label} (${rows.length})`,
  };
}

function ProviderCard({ kind, params }: { kind: Kind; params: Record<string, string> }) {
  const [view, setView] = useState<ViewMode>("chart");
  const q = useKindGrouped(["provider_name", "model"], params, kind);

  const items: UsageItem[] = useMemo(() => {
    const rows = q.rows ?? [];
    const out: UsageItem[] = rows.slice(0, MAX_BARS).map((r) => ({
      key: `${r.provider_name ?? ""}|${r.model ?? ""}`,
      label: r.provider_name ? String(r.provider_name) : "Unattributed",
      sub: r.model ? String(r.model) : undefined,
      events: r.events,
      quantities: r.quantities,
      axis: r.model ? String(r.model) : r.provider_name ? String(r.provider_name) : "Unattributed",
    }));
    if (rows.length > MAX_BARS) out.push(foldOther(rows.slice(MAX_BARS), "Other models"));
    return out;
  }, [q.rows]);

  return (
    <DataCard
      title="Usage by provider / model"
      subtitle="by events, largest first"
      actions={<ViewToggle value={view} onChange={setView} />}
    >
      {q.isLoading ? (
        <LoadingBlock />
      ) : q.isError ? (
        <ErrorBlock error={q.error} what="usage by provider" />
      ) : items.length === 0 ? (
        <EmptyBlock />
      ) : view === "list" ? (
        <UsageList items={items} />
      ) : (
        <div style={{ height: items.length * 36 + 24 }} className="w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={items} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={6}>
              <XAxis type="number" hide />
              <YAxis
                type="category"
                dataKey="axis"
                width={150}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                tickFormatter={(v: string) => shorten(v ?? "")}
              />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--muted))" }} />
              <Bar dataKey="events" radius={[0, 4, 4, 0]} fill={seriesColor(0)} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </DataCard>
  );
}

const shorten = (s: string, n = 22): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ─── Tab ─────────────────────────────────────────────────────────────────────

export function OverviewTab({
  kind, params, categoryOrder, callerTypes,
}: {
  kind: Kind;
  params: Record<string, string>;
  categoryOrder: string[];
  callerTypes: string[] | null;
}) {
  return (
    <div className="space-y-4">
      <KpiRow kind={kind} params={params} />
      <TrendCard kind={kind} params={params} callerTypes={callerTypes} />
      <div className={cn("grid grid-cols-1 gap-4 lg:grid-cols-2")}>
        <CategoryCard kind={kind} params={params} colorOrder={categoryOrder} />
        <ProviderCard kind={kind} params={params} />
      </div>
    </div>
  );
}
