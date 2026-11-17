/**
 * Costing — filter dropdown options (COST-17, COST-75).
 *
 * Lists come from the data, loaded once WITHOUT filters, so picking one value
 * never removes the others from its own dropdown.
 */

import { useMemo } from "react";
import { isEmptyValue } from "./format";
import { useGroupedRaw, useSummary, type Kind } from "./api";

const NO_PARAMS: Record<string, string> = {};

/** Fallback when `group_by=principal_type` fails: the backend contract's fixed list. */
const PRINCIPAL_TYPES = ["session", "consumer", "service", "bundle", "unknown"];

/** Distinct non-empty values of `dim`, sorted — dropdown options come from data (COST-17). */
export const distinct = (rows: ReadonlyArray<object> | undefined, dim: string): string[] =>
  Array.from(
    new Set(
      (rows ?? [])
        .map((r) => (r as Record<string, unknown>)[dim])
        .filter((v) => !isEmptyValue(v))
        .map(String),
    ),
  ).sort((a, b) => a.localeCompare(b));

export interface FilterOptions {
  providers: string[];
  modelsByProvider: Record<string, string[]>;
  allModels: string[];
  categories: string[];
  pipelines: string[];
  runNames: string[];
  searchApis: string[];
  callers: string[];
  callerTypes: string[];
  /** null while the caller-type list is still loading. */
  callerTypesReady: boolean;
  endUsers: string[];
  loading: boolean;
}

/** Provider → its models, both sorted; drives the Model dropdown (COST-11). */
export function providerModels(
  byProvider: ReadonlyArray<{ provider_name?: string | null; model?: string | null }>,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const p of byProvider) {
    if (!p.provider_name) continue;
    const list = (out[p.provider_name] ??= []);
    if (p.model && !list.includes(p.model)) list.push(p.model);
  }
  Object.values(out).forEach((l) => l.sort((a, b) => a.localeCompare(b)));
  return out;
}

export function useFilterOptions(kind: Kind): FilterOptions {
  const summary = useSummary(NO_PARAMS);
  const pipelines = useGroupedRaw(["pipeline"], NO_PARAMS);
  const runNames = useGroupedRaw(["process_name"], NO_PARAMS, kind === "pipeline");
  const searchApis = useGroupedRaw(["search_api"], NO_PARAMS, kind === "search");
  const callers = useGroupedRaw(["principal"], NO_PARAMS, kind === "search");
  // Always loaded: the trend chart splits daily figures by caller type in both kinds.
  const callerTypes = useGroupedRaw(["principal_type"], NO_PARAMS);
  const endUsers = useGroupedRaw(["user_subject"], NO_PARAMS, kind === "search");

  return useMemo(() => {
    const byProvider = summary.data?.by_provider ?? [];
    const modelsByProvider = providerModels(byProvider);
    const types = distinct(callerTypes.data?.groups, "principal_type");

    return {
      providers: Object.keys(modelsByProvider).sort((a, b) => a.localeCompare(b)),
      modelsByProvider,
      allModels: distinct(byProvider, "model"),
      categories: distinct(summary.data?.by_charge_category, "charge_category"),
      pipelines: distinct(pipelines.data?.groups, "pipeline"),
      runNames: distinct(runNames.data?.groups, "process_name"),
      searchApis: distinct(searchApis.data?.groups, "search_api"),
      callers: distinct(callers.data?.groups, "principal"),
      callerTypes: types.length ? types : callerTypes.isError ? PRINCIPAL_TYPES : [],
      callerTypesReady: !callerTypes.isLoading,
      endUsers: distinct(endUsers.data?.groups, "user_subject"),
      loading: summary.isLoading || pipelines.isLoading,
    };
  }, [
    summary.data, summary.isLoading, pipelines.data, pipelines.isLoading, runNames.data,
    searchApis.data, callers.data, callerTypes.data, callerTypes.isError, callerTypes.isLoading, endUsers.data,
  ]);
}
