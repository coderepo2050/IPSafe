import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { safeHref } from "@/lib/safeHref";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
  DrawerFooter,
  DrawerClose,
} from "@/components/ui/drawer";
import {
  IconRefresh,
  IconReport,
  IconWarning,
  IconFilter,
  IconClose,
  IconExternalLink,
} from "@/lib/icons";
import type { GuardrailEvent, GuardrailCatalog, EventsFacets, ObservabilityConfig } from "./types";
import { guardrailsLog, listGuardrailEvents, fetchEventsFacets, fetchObservabilityConfig } from "./guardrailsApi";
import { isValidRegex } from "./guardrailsValidation";
import { checkMeta } from "./checkMeta";
import { useGuardrails } from "./GuardrailsContext";
import {
  FEED_COLUMNS,
  FEED_MIN_WIDTH,
  GUARDRAILS_PAGE_SIZE,
  DEFAULT_ACTION_FILTERS,
  actionTone,
  activeFilterCount,
  buildEventsQuery,
  humanize,
  readEventsPage,
  summarizeDetails,
  type FeedColumn,
} from "./guardrailsTable";
import { GuardrailsPager } from "./components/GuardrailsPager";
import { SectionHeader } from "./components/SectionHeader";

interface AuditEventsPageProps {
  serviceHealthy: boolean;
  catalog: GuardrailCatalog | null;
}

/** Text filters wait for typing to pause before re-querying. */
const FILTER_DEBOUNCE_MS = 350;

function formatTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export function AuditEventsPage(_props: AuditEventsPageProps) {
  const { refreshHealth } = useGuardrails();
  const [rows, setRows] = useState<GuardrailEvent[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(GUARDRAILS_PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [live, setLive] = useState(false);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<GuardrailEvent | null>(null);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [showFilters, setShowFilters] = useState(true);
  const [facets, setFacets] = useState<EventsFacets>({
    actions: [],
    enforcement_points: [],
    check_types: [],
    profile_names: [],
  });
  const [observability, setObservability] = useState<ObservabilityConfig>({ available: false });

  const pointRegexInvalid = Boolean(
    filters.enforcement_point && !isValidRegex(filters.enforcement_point),
  );
  const filterCount = activeFilterCount(filters);

  // Latest query inputs in a ref so the live-tail interval always reads current values.
  const queryRef = useRef({ filters, page, pageSize });
  queryRef.current = { filters, page, pageSize };

  useEffect(() => {
    fetchEventsFacets().then(setFacets).catch(() => {});
    fetchObservabilityConfig().then(setObservability).catch(() => {});
  }, []);

  const load = useCallback(async (silent = false) => {
    const q = queryRef.current;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await listGuardrailEvents(buildEventsQuery(q.filters, q.page, q.pageSize));
      const pageData = readEventsPage(res, q.pageSize);
      guardrailsLog("events", `page ${q.page}: ${pageData.rows.length} event(s)`, {
        total: pageData.total,
        hasNext: pageData.hasNext,
      });
      setRows(pageData.rows);
      setTotal(pageData.total);
      setHasNext(pageData.hasNext);
      setLastFetched(new Date());
    } catch (e: any) {
      guardrailsLog("events", `failed to load events: ${e.message}`);
      setError(e.message || "Failed to load guardrail events");
    } finally {
      setLoading(false);
    }
  }, []);

  // Re-query on page / page-size change immediately; on filter change after a pause.
  useEffect(() => {
    load();
  }, [page, pageSize, load]);

  const filtersMounted = useRef(false);
  useEffect(() => {
    if (!filtersMounted.current) {
      filtersMounted.current = true; // the page effect already did the first load
      return;
    }
    const id = setTimeout(() => {
      if (queryRef.current.page !== 1) setPage(1); // page effect reloads
      else load();
    }, FILTER_DEBOUNCE_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  // Live tail: poll the current page every 5s while enabled.
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => load(true), 5000);
    return () => clearInterval(id);
  }, [live, load]);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([load(), refreshHealth()]);
    setRefreshing(false);
  };

  const updateFilter = (key: string, value: string) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  };

  const changePageSize = (size: number) => {
    setPageSize(size);
    setPage(1);
  };

  const actionOptions = facets.actions.length > 0 ? facets.actions : DEFAULT_ACTION_FILTERS;
  const summary =
    total !== null ? `${total} event${total === 1 ? "" : "s"}` : rows.length > 0 ? "Latest events" : "No events";

  return (
    <div className="space-y-4">
      <SectionHeader
        icon={IconReport}
        title="Guardrail Feed"
        description={
          <>
            Every block or redaction made by a guardrail policy. {loading ? "Loading…" : summary}
            {lastFetched && ` · updated ${lastFetched.toLocaleTimeString()}`}
          </>
        }
        actions={
          <>
            <label className="flex h-9 items-center gap-2 rounded-md border px-3 text-sm">
              <Switch id="live" checked={live} onCheckedChange={setLive} aria-label="Live updates" />
              {live ? (
                <span className="flex items-center gap-1.5 font-medium text-emerald-600">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                  Live · 5s
                </span>
              ) : (
                <span className="text-muted-foreground">Live</span>
              )}
            </label>
            <Button variant="outline" size="sm" className="h-9" onClick={() => setShowFilters((v) => !v)}>
              <IconFilter className="mr-2 h-4 w-4" />
              Filters{filterCount > 0 ? ` (${filterCount})` : ""}
            </Button>
            <Button variant="outline" size="sm" className="h-9" onClick={refresh} disabled={refreshing || loading}>
              <IconRefresh className={cn("mr-2 h-4 w-4", refreshing && "animate-spin")} />
              Refresh
            </Button>
          </>
        }
      />

      {/* Filters */}
      {showFilters && (
        <Card>
          <CardContent className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <FilterSelect
                label="Policy"
                value={filters.profile_name}
                allLabel="All policies"
                options={facets.profile_names}
                onChange={(v) => updateFilter("profile_name", v)}
              />
              <FilterSelect
                label="Check"
                value={filters.check_type}
                allLabel="All checks"
                options={facets.check_types}
                onChange={(v) => updateFilter("check_type", v)}
              />
              <FilterSelect
                label="Action"
                value={filters.action}
                allLabel="All actions"
                options={actionOptions}
                format={humanize}
                onChange={(v) => updateFilter("action", v)}
              />
              <div className="space-y-1.5">
                <Label htmlFor="f-point" className="text-xs font-medium text-muted-foreground">
                  Enforcement point (regex)
                </Label>
                <Input
                  id="f-point"
                  placeholder="e.g. search.*"
                  value={filters.enforcement_point || ""}
                  onChange={(e) => updateFilter("enforcement_point", e.target.value)}
                  className={cn(
                    "h-9 font-mono text-sm",
                    pointRegexInvalid && "border-destructive focus-visible:ring-destructive",
                  )}
                  aria-invalid={pointRegexInvalid}
                />
                {pointRegexInvalid && (
                  <p className="text-xs text-destructive">Not a valid regular expression.</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="f-run" className="text-xs font-medium text-muted-foreground">
                  Run ID
                </Label>
                <Input
                  id="f-run"
                  placeholder="run_id"
                  value={filters.run_id || ""}
                  onChange={(e) => updateFilter("run_id", e.target.value)}
                  className="h-9 font-mono text-sm"
                />
              </div>
            </div>
            {filterCount > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t pt-3">
                <span className="text-xs text-muted-foreground">Active:</span>
                {Object.entries(filters).map(([k, v]) => (
                  <Badge key={k} variant="secondary" className="gap-1 pr-1 text-xs font-normal">
                    {k.replace(/_/g, " ")}: <span className="font-medium">{v}</span>
                    <button
                      type="button"
                      className="ml-0.5 rounded p-0.5 hover:bg-muted-foreground/20"
                      onClick={() => updateFilter(k, "")}
                      aria-label={`Remove ${k} filter`}
                    >
                      <IconClose className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
                <Button variant="link" size="sm" className="h-6 px-1 text-xs" onClick={() => setFilters({})}>
                  Clear all
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          <IconWarning className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {!loading && rows.length === 0 && page === 1 ? (
        <EmptyState
          icon={IconReport}
          title={filterCount > 0 ? "No events match these filters" : "No guardrail events yet"}
          description={
            filterCount > 0
              ? "Try removing a filter or widening the enforcement-point pattern."
              : "Rows appear when guarded Search / classification / vectorize runs block or redact content. Dry-runs from the Test Policy page do not persist here."
          }
          action={
            filterCount > 0 ? (
              <Button variant="outline" onClick={() => setFilters({})}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table
              className="w-full table-fixed border-collapse text-sm"
              style={{ minWidth: FEED_MIN_WIDTH }}
              aria-busy={loading}
            >
              <colgroup>
                {FEED_COLUMNS.map((c) => (
                  <col key={c.key} style={{ width: c.width }} />
                ))}
              </colgroup>
              <thead className="bg-muted/60">
                <tr>
                  {FEED_COLUMNS.map((c) => (
                    <th
                      key={c.key}
                      scope="col"
                      className={cn(
                        "border-b border-r px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-blue-700 last:border-r-0",
                        c.align === "right" && "text-right",
                        c.align === "center" && "text-center",
                      )}
                    >
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading
                  ? Array.from({ length: Math.min(pageSize, 8) }).map((_, i) => (
                      <tr key={`sk-${i}`}>
                        {FEED_COLUMNS.map((c) => (
                          <td key={c.key} className="border-b border-r px-3 py-3 last:border-r-0">
                            <Skeleton className="h-4 w-full" />
                          </td>
                        ))}
                      </tr>
                    ))
                  : rows.map((event, index) => (
                      <tr
                        key={event.id ?? index}
                        tabIndex={0}
                        className="cursor-pointer align-middle transition-colors odd:bg-background even:bg-muted/20 hover:bg-primary/5 focus-visible:bg-primary/5 focus-visible:outline-none"
                        onClick={() => setSelectedEvent(event)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedEvent(event);
                          }
                        }}
                      >
                        {FEED_COLUMNS.map((c) => (
                          <td
                            key={c.key}
                            className={cn(
                              "border-b border-r px-3 py-2.5 last:border-r-0",
                              c.align === "right" && "text-right",
                              c.align === "center" && "text-center",
                            )}
                          >
                            <FeedCell column={c} event={event} observability={observability} />
                          </td>
                        ))}
                      </tr>
                    ))}
                {!loading && rows.length === 0 && (
                  <tr>
                    <td colSpan={FEED_COLUMNS.length} className="px-3 py-8 text-center text-sm text-muted-foreground">
                      No more events on this page.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <GuardrailsPager
            page={page}
            pageSize={pageSize}
            rowsOnPage={rows.length}
            total={total}
            hasNext={hasNext}
            onPageChange={setPage}
            onPageSizeChange={changePageSize}
            disabled={loading}
          />
        </Card>
      )}

      <Drawer open={!!selectedEvent} onOpenChange={(o) => !o && setSelectedEvent(null)}>
        <DrawerContent>
          <div className="mx-auto w-full max-w-4xl">
            <DrawerHeader>
              <DrawerTitle className="flex items-center gap-2">
                Event #{selectedEvent?.id}
                {selectedEvent?.action && (
                  <Badge variant="outline" className={cn("text-xs", actionTone(selectedEvent.action))}>
                    {humanize(selectedEvent.action)}
                  </Badge>
                )}
              </DrawerTitle>
              <DrawerDescription>{formatTime(selectedEvent?.occurred_at)}</DrawerDescription>
            </DrawerHeader>
            <div className="space-y-4 px-4">
              <div className="grid grid-cols-2 gap-3 rounded-lg border p-3 text-sm sm:grid-cols-3">
                <Field label="Policy" value={selectedEvent?.profile_name} />
                <Field label="Check" value={selectedEvent?.check_type} />
                <Field label="Direction" value={selectedEvent?.direction} />
                <Field label="Enforcement point" value={selectedEvent?.enforcement_point} mono />
                <Field label="Caller" value={selectedEvent?.caller} />
                <Field
                  label="Score"
                  value={typeof selectedEvent?.score === "number" ? selectedEvent.score.toFixed(2) : undefined}
                />
                <Field
                  label="Run ID"
                  value={selectedEvent?.run_id}
                  mono
                  link={obsLink(observability.logs_url_template, "{run_id}", selectedEvent?.run_id, observability.available)}
                />
                <Field
                  label="Trace ID"
                  value={selectedEvent?.trace_id}
                  mono
                  link={obsLink(observability.trace_url_template, "{trace_id}", selectedEvent?.trace_id, observability.available)}
                />
              </div>
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">
                  Details — entity types, counts and scores only. Raw matched text is never stored.
                </p>
                <div className="max-h-72 overflow-auto rounded-md bg-muted p-3">
                  <pre className="whitespace-pre-wrap break-words font-mono text-xs">
                    {JSON.stringify(selectedEvent?.details ?? {}, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
            <DrawerFooter>
              <DrawerClose asChild>
                <Button variant="outline">Close</Button>
              </DrawerClose>
            </DrawerFooter>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}

function obsLink(
  template: string | undefined,
  token: string,
  value: string | null | undefined,
  available: boolean,
): string | undefined {
  return available && template && value ? template.replace(token, value) : undefined;
}

/** One grid cell. Long values truncate with the full value on hover. */
function FeedCell({
  column,
  event,
  observability,
}: {
  column: FeedColumn;
  event: GuardrailEvent;
  observability: ObservabilityConfig;
}) {
  const text = (value: string | null | undefined, mono = false) => (
    <span className={cn("block truncate text-xs", mono && "font-mono")} title={value || undefined}>
      {value || "—"}
    </span>
  );

  switch (column.key) {
    case "time":
      return <span className="block whitespace-nowrap font-mono text-xs">{formatTime(event.occurred_at)}</span>;
    case "profile":
      return text(event.profile_name);
    case "check": {
      if (!event.check_type) return text(null);
      const m = checkMeta(event.check_type);
      const Icon = m.icon;
      return (
        <span className="flex min-w-0 items-center gap-1.5 text-xs" title={event.check_type}>
          <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded", m.bg)}>
            <Icon className={cn("h-3 w-3", m.text)} />
          </span>
          <span className="truncate">{event.check_type}</span>
        </span>
      );
    }
    case "direction":
      return text(event.direction ? humanize(event.direction) : null);
    case "action":
      return event.action ? (
        <Badge
          variant="outline"
          className={cn("max-w-full truncate text-xs font-medium", actionTone(event.action))}
          title={event.action}
        >
          {humanize(event.action)}
        </Badge>
      ) : (
        text(null)
      );
    case "score":
      return (
        <span className="font-mono text-xs">
          {typeof event.score === "number" ? event.score.toFixed(2) : "—"}
        </span>
      );
    case "point":
      return text(event.enforcement_point, true);
    case "caller":
      return text(event.caller);
    case "run":
    case "trace": {
      const isRun = column.key === "run";
      const value = isRun ? event.run_id : event.trace_id;
      const link = obsLink(
        isRun ? observability.logs_url_template : observability.trace_url_template,
        isRun ? "{run_id}" : "{trace_id}",
        value,
        observability.available,
      );
      if (!value) return text(null);
      return link ? (
        <a
          href={safeHref(link)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1 font-mono text-xs text-primary underline-offset-2 hover:underline"
          title={value}
        >
          <span className="truncate">{value}</span>
          <IconExternalLink className="h-3 w-3 shrink-0" />
        </a>
      ) : (
        text(value, true)
      );
    }
    case "details":
      return (
        <span
          className="block truncate font-mono text-xs text-muted-foreground"
          title={event.details ? JSON.stringify(event.details, null, 2) : undefined}
        >
          {summarizeDetails(event.details)}
        </span>
      );
  }
}

function FilterSelect({
  label,
  value,
  allLabel,
  options,
  onChange,
  format,
}: {
  label: string;
  value?: string;
  allLabel: string;
  options: string[];
  onChange: (value: string) => void;
  format?: (value: string) => string;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      <Select value={value || "__all__"} onValueChange={(v) => onChange(v === "__all__" ? "" : v)}>
        <SelectTrigger className="h-9">
          <SelectValue placeholder={allLabel} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__all__">{allLabel}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o} value={o}>
              {format ? format(o) : o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Field({
  label,
  value,
  mono,
  link,
}: {
  label: string;
  value?: string | null;
  mono?: boolean;
  link?: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      {link ? (
        <a
          href={safeHref(link)}
          target="_blank"
          rel="noopener noreferrer"
          className={cn("block truncate text-primary underline-offset-2 hover:underline", mono && "font-mono text-xs")}
          title={value || undefined}
        >
          {value || "—"}
        </a>
      ) : (
        <p className={cn("truncate", mono && "font-mono text-xs")} title={value || undefined}>
          {value || "—"}
        </p>
      )}
    </div>
  );
}

export default AuditEventsPage;
