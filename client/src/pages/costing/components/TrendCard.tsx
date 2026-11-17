import { useMemo, useState } from "react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { fmtCompact, fmtNum } from "../lib/format";
import { fillDays, useKindDays, type DayPoint, type Kind } from "../lib/api";
import { DataCard, EmptyBlock, ErrorBlock, LoadingBlock, ViewToggle, seriesColor, type ViewMode } from "./shared";

/** One measure at a time — tokens and vectors never share an axis (COST-82). */
const MEASURES = [
  { id: "events", label: "Events" },
  { id: "input_tokens", label: "Input tokens" },
  { id: "output_tokens", label: "Output tokens" },
  { id: "vectors", label: "Vectors" },
] as const;

type MeasureId = (typeof MEASURES)[number]["id"];

const valueOf = (p: DayPoint, m: MeasureId): number =>
  m === "events" ? p.events : p.quantities?.[m] ?? 0;

const fmtDay = (d: string): string =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

export function TrendCard({
  kind, params, callerTypes,
}: {
  kind: Kind;
  params: Record<string, string>;
  callerTypes: string[] | null;
}) {
  const [measure, setMeasure] = useState<MeasureId>("events");
  const [view, setView] = useState<ViewMode>("chart");
  const q = useKindDays(params, kind, callerTypes);

  const days = useMemo(
    () => (q.days ? fillDays(q.days, params.date_from, params.date_to) : null),
    [q.days, params.date_from, params.date_to],
  );

  const data = useMemo(
    () => (days ?? []).map((p) => ({ day: p.day, value: valueOf(p, measure) })),
    [days, measure],
  );
  const label = MEASURES.find((m) => m.id === measure)!.label;
  const total = data.reduce((s, d) => s + d.value, 0);

  return (
    <DataCard
      title="Usage over time"
      subtitle={
        <>
          {label.toLowerCase()} per day &middot; {kind === "search" ? "search" : "pipeline"} usage only
        </>
      }
      actions={
        <>
          <ToggleGroup
            type="single"
            size="sm"
            value={measure}
            onValueChange={(v) => v && setMeasure(v as MeasureId)}
            className="flex-wrap rounded-md border p-0.5"
            aria-label="Measure"
          >
            {MEASURES.map((m) => (
              <ToggleGroupItem key={m.id} value={m.id} className="h-7 px-2 text-xs">
                {m.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <ViewToggle value={view} onChange={setView} />
        </>
      }
    >
      {q.isLoading ? (
        <LoadingBlock rows={3} />
      ) : q.isError ? (
        <ErrorBlock error={q.error} what="daily usage" />
      ) : days === null ? (
        <EmptyBlock>Daily figures are not available from the backend yet.</EmptyBlock>
      ) : data.length === 0 || total === 0 ? (
        <EmptyBlock>No {label.toLowerCase()} in this scope.</EmptyBlock>
      ) : view === "list" ? (
        <div className="max-h-72 overflow-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Day</TableHead>
                <TableHead className="text-right">{label}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...data].reverse().map((d) => (
                <TableRow key={d.day}>
                  <TableCell>{fmtDay(d.day)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtNum(d.value)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="cost-trend-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={seriesColor(0)} stopOpacity={0.25} />
                  <stop offset="100%" stopColor={seriesColor(0)} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
              <XAxis
                dataKey="day"
                tickFormatter={fmtDay}
                tickLine={false}
                axisLine={false}
                minTickGap={24}
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              />
              <YAxis
                width={48}
                tickFormatter={(v: number) => fmtCompact(v)}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
                tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              />
              <Tooltip
                cursor={{ stroke: "hsl(var(--muted-foreground))", strokeDasharray: "3 3" }}
                content={({ active, payload }) =>
                  active && payload?.length ? (
                    <div className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                      <p className="font-medium">{fmtDay(String(payload[0].payload.day))}</p>
                      <p className="mt-0.5 tabular-nums">
                        {fmtNum(Number(payload[0].value))} {label.toLowerCase()}
                      </p>
                    </div>
                  ) : null
                }
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke={seriesColor(0)}
                strokeWidth={2}
                fill="url(#cost-trend-fill)"
                activeDot={{ r: 4, strokeWidth: 2, stroke: "hsl(var(--card))" }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </DataCard>
  );
}
