/**
 * CostingPage — FinOps usage view (Costing V1).
 *
 * Usage only: the backend retired pricing, so there is no money on this page.
 * Two tabs (Overview, Details) and a page-level Pipeline / Search switch; the
 * tab and the switch live in the URL (`?tab=details&kind=search`).
 *
 * Requirements: FixSummary/requirements/costing/COSTING_V1_REQUIREMENTS.md and
 * COSTING_V1_HANDOVER_DELTA.md (COST-xx ids in comments refer to those).
 * BFF API base: /api/cost (proxied by frontend/server/routes.ts).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useQueryClient, useIsFetching } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { IconCosting, IconPipeline, IconRefresh, IconSearch } from "@/lib/icons";
import {
  EMPTY_FILTERS, filterParams, filtersForKind, type FilterKey, type Filters, type Kind,
} from "./lib/api";
import { useFilterOptions } from "./lib/options";
import { TABS, patchSearch, readUrlState } from "./lib/urlState";
import { FilterBar } from "./components/FilterBar";
import { OverviewTab } from "./components/OverviewTab";
import { DetailsTab } from "./components/DetailsTab";


export default function CostingPage() {
  const search = useSearch();
  const [location, navigate] = useLocation();
  const queryClient = useQueryClient();
  const fetching = useIsFetching({ queryKey: ["cost"] });

  const { tab, kind } = useMemo(() => readUrlState(search), [search]);

  const setUrl = useCallback(
    (patch: Record<string, string | null>) => {
      navigate(`${location}${patchSearch(search, patch)}`, { replace: true });
    },
    [search, location, navigate],
  );

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);

  // COST-93: filters that do not apply to the chosen kind are dropped.
  useEffect(() => {
    setFilters((f) => filtersForKind(f, kind));
  }, [kind]);

  const onFilter = useCallback((k: FilterKey, v: string) => setFilters((f) => ({ ...f, [k]: v })), []);
  const params = useMemo(() => filterParams(filters, kind), [filters, kind]);
  const options = useFilterOptions(kind);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border bg-card shadow-sm">
        {/* Title + kind switch */}
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between md:p-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <IconCosting className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-tight md:text-2xl">Token Usage</h1>
              <p className="text-sm text-muted-foreground">
                Usage recorded by pipelines and searches &mdash; tokens, vectors and events
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ToggleGroup
              type="single"
              value={kind}
              onValueChange={(v) => v && setUrl({ kind: v === "pipeline" ? null : v })}
              className="rounded-lg border p-0.5"
              aria-label="Usage kind"
            >
              <ToggleGroupItem value="pipeline" className="h-8 gap-1.5 px-3 text-sm">
                <IconPipeline className="h-4 w-4" /> Pipeline
              </ToggleGroupItem>
              <ToggleGroupItem value="search" className="h-8 gap-1.5 px-3 text-sm">
                <IconSearch className="h-4 w-4" /> Search
              </ToggleGroupItem>
            </ToggleGroup>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9"
              aria-label="Refresh"
              title="Refresh"
              onClick={() => queryClient.invalidateQueries({ queryKey: ["cost"] })}
            >
              <IconRefresh className={cn("h-4 w-4", fetching > 0 && "animate-spin")} />
            </Button>
          </div>
        </div>

        {/* Tabs — underline style */}
        <nav className="flex overflow-x-auto border-t" role="tablist" aria-label="Costing sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setUrl({ tab: t.id === "overview" ? null : t.id })}
              className={cn(
                "whitespace-nowrap border-b-2 px-5 py-2.5 text-sm font-medium transition-colors",
                tab === t.id
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {/* Filters — shared by both tabs */}
        <div className="border-t bg-muted/30 px-4 py-3 md:px-5">
          <FilterBar
            filters={filters}
            kind={kind}
            options={options}
            onChange={onFilter}
            onClear={() => setFilters(EMPTY_FILTERS)}
          />
        </div>
      </div>

      {tab === "overview" ? (
        <OverviewTab kind={kind} params={params} categoryOrder={options.categories} callerTypes={options.callerTypesReady ? options.callerTypes : null} />
      ) : (
        // Keyed by kind so the drill path resets when the switch flips.
        <DetailsTab key={kind} kind={kind} params={params} />
      )}
    </div>
  );
}
