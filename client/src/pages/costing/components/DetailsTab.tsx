import { useMemo, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { IconChevronRight, IconSortAsc, IconSortDesc, IconSortNeutral } from "@/lib/icons";
import {
  DIM_LABEL, dimValueLabel, fmtDateRange, fmtNum, isEmptyValue,
} from "../lib/format";
import { useKindGrouped, type GroupedRow, type Kind } from "../lib/api";
import { sortRows, type Sort, type SortKey } from "../lib/sort";
import {
  DataCard, EmptyBlock, ErrorBlock, LoadingBlock, QtyLines, ViewToggle, seriesColor, type ViewMode,
} from "./shared";

// ─── Views and drill levels ──────────────────────────────────────────────────

type Axis = "connection" | "search" | "category";
type ConnBy = "connection_profile_name" | "connection_type" | "provider_name";

interface Level {
  label: string;
  dims: string[];
}

/** Which views each kind shows (COST-92). */
const AXES: Record<Kind, Array<{ id: Axis; label: string }>> = {
  pipeline: [
    { id: "connection", label: "By connection" },
    { id: "category", label: "By category" },
  ],
  search: [
    { id: "search", label: "By search" },
    { id: "category", label: "By category" },
  ],
};

const CONN_BY_LABEL: Record<ConnBy, string> = {
  connection_profile_name: "Name",
  connection_type: "Type",
  provider_name: "Provider",
};

function levelsFor(axis: Axis, kind: Kind, connBy: ConnBy): Level[] {
  switch (axis) {
    case "connection":
      return [
        { label: DIM_LABEL[connBy], dims: [connBy] },
        { label: "Pipeline · run type", dims: ["pipeline", "run_type"] },
        { label: "Run", dims: ["job_id"] },
        { label: "Step", dims: ["step_name"] },
      ];
    case "search": // COST-71
      return [
        { label: "Search API", dims: ["search_api"] },
        { label: "Caller", dims: ["principal", "principal_type"] },
        { label: "End user", dims: ["user_subject"] },
        { label: "Step", dims: ["step_name"] },
      ];
    case "category":
      return [
        { label: "Category", dims: ["charge_category"] },
        { label: "Provider · model", dims: ["provider_name", "model"] },
        kind === "pipeline"
          ? { label: "Pipeline", dims: ["pipeline"] }
          : { label: "Search API", dims: ["search_api"] },
      ];
  }
}

type Drill = Record<string, string | null>;

interface Crumb {
  label: string;
  drill: Drill;
}

const rowLabel = (r: GroupedRow, dims: string[]): string =>
  dims.map((d) => dimValueLabel(d, r[d])).join(" · ");

// ─── Sorting ─────────────────────────────────────────────────────────────────

// See ../lib/sort.ts (sortRows, Sort).

function SortHead({
  label, k, sort, onSort, align = "left",
}: {
  label: string;
  k: SortKey;
  sort: Sort;
  onSort: (k: SortKey) => void;
  align?: "left" | "right";
}) {
  const Icon = sort.key !== k ? IconSortNeutral : sort.dir === "asc" ? IconSortAsc : IconSortDesc;
  return (
    <TableHead className={cn(align === "right" && "text-right")} aria-sort={sort.key === k ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button
        type="button"
        onClick={() => onSort(k)}
        className={cn("inline-flex items-center gap-1 hover:text-foreground", align === "right" && "flex-row-reverse")}
      >
        {label}
        <Icon className={cn("h-3.5 w-3.5", sort.key !== k && "opacity-40")} />
      </button>
    </TableHead>
  );
}

// ─── Tab ─────────────────────────────────────────────────────────────────────

const MAX_CHART_ROWS = 15;

export function DetailsTab({ kind, params }: { kind: Kind; params: Record<string, string> }) {
  const [axis, setAxis] = useState<Axis>(AXES[kind][0].id);
  const [connBy, setConnBy] = useState<ConnBy>("connection_profile_name");
  const [drill, setDrill] = useState<Drill>({});
  const [crumbs, setCrumbs] = useState<Crumb[]>([]);
  const [view, setView] = useState<ViewMode>("list");
  const [sort, setSort] = useState<Sort>({ key: "events", dir: "desc" });

  const levels = useMemo(() => levelsFor(axis, kind, connBy), [axis, kind, connBy]);
  const level = Math.min(crumbs.length, levels.length - 1);
  const spec = levels[level];
  const canDrill = level < levels.length - 1;

  const q = useKindGrouped(spec.dims, params, kind, drill);
  const rows = useMemo(() => sortRows(q.rows ?? [], sort), [q.rows, sort]);

  const reset = () => {
    setDrill({});
    setCrumbs([]);
    setSort({ key: "events", dir: "desc" });
  };

  const drillInto = (r: GroupedRow) => {
    if (!canDrill) return;
    const next: Drill = { ...drill };
    // Empty values are kept as null so the next level narrows to that group too.
    spec.dims.forEach((d) => (next[d] = isEmptyValue(r[d]) ? null : String(r[d])));
    setCrumbs((prev) => [...prev, { label: rowLabel(r, spec.dims), drill }]);
    setDrill(next);
    setSort({ key: "events", dir: "desc" });
  };

  /** Go back to level `i` (0 = top). crumbs[i].drill is the scope that level was shown with. */
  const popTo = (i: number) => {
    if (i <= 0) return reset();
    if (i >= crumbs.length) return; // already there
    setDrill(crumbs[i].drill);
    setCrumbs(crumbs.slice(0, i));
  };

  const onSort = (k: SortKey) =>
    setSort((s) => (s.key === k ? { key: k, dir: s.dir === "asc" ? "desc" : "asc" } : { key: k, dir: k === "events" || k === "last_seen" ? "desc" : "asc" }));

  const hasVectors = rows.some((r) => (r.quantities?.vectors ?? 0) > 0);
  const rootLabel = AXES[kind].find((a) => a.id === axis)?.label.replace(/^By /, "") ?? "All";

  const chartData = rows.slice(0, MAX_CHART_ROWS).map((r) => ({ row: r, label: rowLabel(r, spec.dims), events: r.events }));

  return (
    <div className="space-y-3">
      {/* View picker (segmented control) + group-by */}
      <div className="flex flex-wrap items-center gap-3">
        <ToggleGroup
          type="single"
          value={axis}
          onValueChange={(v) => {
            if (!v) return;
            setAxis(v as Axis);
            reset();
          }}
          className="rounded-md border p-0.5"
          aria-label="Details view"
        >
          {AXES[kind].map((a) => (
            <ToggleGroupItem key={a.id} value={a.id} className="h-8 px-3 text-sm">
              {a.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {axis === "connection" && (
          <div className="flex items-center gap-2">
            <label htmlFor="cost-conn-by" className="text-xs font-medium text-muted-foreground">Group by</label>
            <Select
              value={connBy}
              onValueChange={(v) => {
                setConnBy(v as ConnBy);
                reset();
              }}
            >
              <SelectTrigger id="cost-conn-by" className="h-8 w-32 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(CONN_BY_LABEL) as ConnBy[]).map((k) => (
                  <SelectItem key={k} value={k}>{CONN_BY_LABEL[k]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {/* Drill path */}
      <nav aria-label="Drill path" className="flex flex-wrap items-center gap-1 text-sm">
        <button
          type="button"
          onClick={() => popTo(-1)}
          className={cn("rounded px-1.5 py-0.5 hover:bg-muted", crumbs.length ? "text-primary" : "font-semibold")}
        >
          All {rootLabel.toLowerCase()}
        </button>
        {crumbs.map((c, i) => (
          <span key={i} className="inline-flex min-w-0 items-center gap-1">
            <IconChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            <button
              type="button"
              onClick={() => popTo(i + 1)}
              className={cn(
                "max-w-[16rem] truncate rounded px-1.5 py-0.5 hover:bg-muted",
                i === crumbs.length - 1 ? "font-semibold" : "text-primary",
              )}
              title={c.label}
            >
              {c.label}
            </button>
          </span>
        ))}
      </nav>

      <DataCard
        title={spec.label}
        subtitle={canDrill ? "Select a row to see what it is made of" : "Lowest level"}
        actions={<ViewToggle value={view} onChange={setView} />}
        footer={
          <>
            <strong className="font-medium text-foreground">Usage only &mdash; no pricing.</strong>{" "}
            Figures are tokens, vectors and events recorded in the usage ledger.
            {hasVectors && (
              <>
                {" "}&ldquo;Vectors&rdquo; counts chunks <strong>newly embedded</strong> in a run &mdash; a re-run embeds only
                new chunks, so a smaller count on re-run is expected.
              </>
            )}
          </>
        }
      >
        {q.isLoading ? (
          <LoadingBlock rows={5} />
        ) : q.isError ? (
          <ErrorBlock error={q.error} what={spec.label.toLowerCase()} />
        ) : rows.length === 0 ? (
          <EmptyBlock />
        ) : view === "chart" ? (
          <div className="w-full" style={{ height: chartData.length * 34 + 24 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barCategoryGap={6}>
                <XAxis type="number" hide />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={170}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                  tickFormatter={(v: string) => (v.length > 26 ? `${v.slice(0, 25)}…` : v)}
                />
                <Tooltip
                  cursor={{ fill: "hsl(var(--muted))" }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload as (typeof chartData)[number];
                    return (
                      <div className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                        <p className="font-medium">{d.label}</p>
                        <p className="mt-1 tabular-nums">{fmtNum(d.events)} events</p>
                        <QtyLines q={d.row.quantities} className="mt-0.5" />
                        {canDrill && <p className="mt-1 text-muted-foreground">Click to drill in</p>}
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="events"
                  radius={[0, 4, 4, 0]}
                  fill={seriesColor(0)}
                  isAnimationActive={false}
                  className={cn(canDrill && "cursor-pointer")}
                  onClick={(d: { row?: GroupedRow }) => d?.row && drillInto(d.row)}
                />
              </BarChart>
            </ResponsiveContainer>
            {rows.length > MAX_CHART_ROWS && (
              <p className="mt-2 text-xs text-muted-foreground">
                Showing the top {MAX_CHART_ROWS} of {rows.length} &mdash; switch to List to see all.
              </p>
            )}
          </div>
        ) : (
          <div className="-mx-4 overflow-x-auto md:-mx-5">
            <Table>
              <TableHeader>
                <TableRow>
                  {spec.dims.map((d) => (
                    <SortHead key={d} label={DIM_LABEL[d] ?? d} k={d} sort={sort} onSort={onSort} />
                  ))}
                  <TableHead className="text-right">Usage</TableHead>
                  <SortHead label="Events" k="events" sort={sort} onSort={onSort} align="right" />
                  <SortHead label="Dates" k="last_seen" sort={sort} onSort={onSort} />
                  {canDrill && <TableHead className="w-8" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => (
                  <TableRow
                    key={i}
                    onClick={() => drillInto(r)}
                    onKeyDown={(e) => {
                      if (canDrill && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        drillInto(r);
                      }
                    }}
                    tabIndex={canDrill ? 0 : undefined}
                    className={cn(canDrill && "cursor-pointer hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none")}
                  >
                    {spec.dims.map((d) => (
                      <TableCell key={d} className="max-w-[18rem] font-medium">
                        <span className={cn("block truncate", isEmptyValue(r[d]) && "font-normal italic text-muted-foreground")} title={dimValueLabel(d, r[d])}>
                          {dimValueLabel(d, r[d])}
                        </span>
                      </TableCell>
                    ))}
                    <TableCell className="text-right">
                      <QtyLines q={r.quantities} className="items-end" />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {fmtNum(r.events)}
                      {r.estimated_events ? (
                        <span className="block text-[11px] text-muted-foreground">{fmtNum(r.estimated_events)} est.</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {fmtDateRange(r.first_seen, r.last_seen)}
                    </TableCell>
                    {canDrill && (
                      <TableCell className="text-muted-foreground">
                        <IconChevronRight className="h-4 w-4" />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </DataCard>
    </div>
  );
}
