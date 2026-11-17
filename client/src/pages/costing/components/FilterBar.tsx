import type React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { IconClose, IconFilter } from "@/lib/icons";
import { DIM_LABEL, categoryLabel, dimValueLabel, isValidDay } from "../lib/format";
import { appliesTo, type FilterKey, type Filters, type Kind } from "../lib/api";
import type { FilterOptions } from "../lib/options";
import { SearchableSelect } from "./SearchableSelect";

const ANY = "__any__";

/** Filters that live in the "More filters" popover (COST-76), per kind. */
const MORE_KEYS: FilterKey[] = ["process_name", "search_api", "principal", "principal_type", "user_subject"];

const CHIP_LABEL: Partial<Record<FilterKey, string>> = { date_from: "From", date_to: "To" };

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={htmlFor} className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

function AnySelect({
  id, value, onChange, options, labelOf = (v) => v, disabled,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  labelOf?: (v: string) => string;
  disabled?: boolean;
}) {
  // A stale value (e.g. a model from another provider) still shows as selected.
  const list = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <Select value={value || ANY} onValueChange={(v) => onChange(v === ANY ? "" : v)} disabled={disabled}>
      <SelectTrigger id={id} className="h-9 w-full sm:w-40">
        <SelectValue placeholder="Any" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ANY}>Any</SelectItem>
        {list.map((o) => (
          <SelectItem key={o} value={o}>{labelOf(o)}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface FilterBarProps {
  filters: Filters;
  kind: Kind;
  options: FilterOptions;
  onChange: (k: FilterKey, v: string) => void;
  onClear: () => void;
}

export function FilterBar({ filters, kind, options, onChange, onClear }: FilterBarProps) {
  const set = (k: FilterKey) => (v: string) => onChange(k, v);

  const models = filters.provider_name
    ? options.modelsByProvider[filters.provider_name] ?? []
    : options.allModels;

  const moreKeys = MORE_KEYS.filter((k) => appliesTo(k, kind));
  const moreActive = moreKeys.filter((k) => filters[k]).length;
  const active = (Object.keys(filters) as FilterKey[]).filter((k) => filters[k] && appliesTo(k, kind));

  const toBeforeFrom =
    isValidDay(filters.date_from) && isValidDay(filters.date_to) && filters.date_to < filters.date_from;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end">
        <Field label="Provider" htmlFor="cost-f-provider">
          <AnySelect
            id="cost-f-provider"
            value={filters.provider_name}
            options={options.providers}
            onChange={(v) => {
              onChange("provider_name", v);
              // COST-11: a model from another provider no longer makes sense.
              if (v && filters.model && !(options.modelsByProvider[v] ?? []).includes(filters.model)) {
                onChange("model", "");
              }
            }}
          />
        </Field>
        <Field label="Model" htmlFor="cost-f-model">
          <SearchableSelect
            ariaLabel="Model"
            value={filters.model}
            onChange={set("model")}
            options={models}
            className="w-full sm:w-48"
          />
        </Field>
        <Field label="Category" htmlFor="cost-f-category">
          <AnySelect
            id="cost-f-category"
            value={filters.charge_category}
            options={options.categories}
            labelOf={categoryLabel}
            onChange={set("charge_category")}
          />
        </Field>
        <Field label="Pipeline">
          <SearchableSelect
            ariaLabel="Pipeline"
            value={filters.pipeline}
            onChange={set("pipeline")}
            options={options.pipelines}
            className="w-full sm:w-48"
          />
        </Field>
        <Field label="From" htmlFor="cost-f-from">
          <Input
            id="cost-f-from"
            type="date"
            value={filters.date_from}
            max={filters.date_to || undefined}
            onChange={(e) => onChange("date_from", e.target.value)}
            className="h-9 w-full sm:w-40"
          />
        </Field>
        <Field label="To" htmlFor="cost-f-to">
          <Input
            id="cost-f-to"
            type="date"
            value={filters.date_to}
            min={filters.date_from || undefined}
            onChange={(e) => onChange("date_to", e.target.value)}
            className="h-9 w-full sm:w-40"
            aria-invalid={toBeforeFrom}
          />
        </Field>

        <div className="col-span-2 flex items-end gap-2 sm:col-span-1">
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" className="h-9 gap-2">
                <IconFilter className="h-4 w-4" />
                More filters
                {moreActive > 0 && <Badge className="h-5 px-1.5 text-[11px]">{moreActive}</Badge>}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] space-y-3">
              <p className="text-xs text-muted-foreground">
                {kind === "search"
                  ? "Narrow search usage by API, caller or end user."
                  : "Narrow pipeline usage to one deployed run."}
              </p>
              {kind === "pipeline" && (
                <Field label="Run name">
                  <SearchableSelect
                    ariaLabel="Run name"
                    value={filters.process_name}
                    onChange={set("process_name")}
                    options={options.runNames}
                    className="w-full"
                  />
                </Field>
              )}
              {kind === "search" && (
                <>
                  <Field label="Search API">
                    <SearchableSelect ariaLabel="Search API" value={filters.search_api} onChange={set("search_api")} options={options.searchApis} className="w-full" />
                  </Field>
                  <Field label="Caller">
                    <SearchableSelect ariaLabel="Caller" value={filters.principal} onChange={set("principal")} options={options.callers} className="w-full" />
                  </Field>
                  <Field label="Caller type" htmlFor="cost-f-ptype">
                    <AnySelect
                      id="cost-f-ptype"
                      value={filters.principal_type}
                      options={options.callerTypes}
                      labelOf={(v) => dimValueLabel("principal_type", v)}
                      onChange={set("principal_type")}
                    />
                  </Field>
                  <Field label="End user">
                    <SearchableSelect
                      ariaLabel="End user"
                      value={filters.user_subject}
                      onChange={set("user_subject")}
                      options={options.endUsers}
                      searchPlaceholder="Search end users…"
                      className="w-full"
                    />
                  </Field>
                </>
              )}
            </PopoverContent>
          </Popover>
          {active.length > 0 && (
            <Button type="button" variant="ghost" className="h-9" onClick={onClear}>
              Clear
            </Button>
          )}
        </div>
      </div>

      {toBeforeFrom && (
        <p className="text-xs text-destructive">&ldquo;To&rdquo; is before &ldquo;From&rdquo; &mdash; the end date is ignored.</p>
      )}

      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Scope:</span>
          {active.map((k) => (
            <Badge key={k} variant="secondary" className="max-w-full gap-1 pr-1 text-xs font-normal">
              <span className="text-muted-foreground">{CHIP_LABEL[k] ?? DIM_LABEL[k] ?? k}:</span>
              <span className="truncate font-medium">{dimValueLabel(k, filters[k])}</span>
              <button
                type="button"
                aria-label={`Remove ${DIM_LABEL[k] ?? k} filter`}
                className="ml-0.5 rounded-sm p-0.5 hover:bg-muted"
                onClick={() => onChange(k, "")}
              >
                <IconClose className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
