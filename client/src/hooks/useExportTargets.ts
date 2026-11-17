/**
 * Data hooks for the Export page's target selector (EXP-AC-1, ADR-0011).
 *
 * `GET /export/kinds` is the backend-owned registry of everywhere a pipeline can
 * export to. The page renders its selector from this and hardcodes no store or
 * family, so adding a target — a new store, or a whole new family — is a
 * backend-only change.
 *
 * `GET /kg-export/strategy-catalog` is the graph target's field descriptor. It
 * uses the same `config_fields` shape as `/entity-extraction/strategy-catalog`,
 * so `lib/strategyCatalog.ts` reads both.
 */

import { useQuery } from '@tanstack/react-query';
import { API_CONFIG, buildApiUrl, handleApiResponse } from '@/config/api';
import { traceApi } from '@/lib/headlessTrace';
import type { StrategyCatalogField } from '@/lib/strategyCatalog';

/**
 * One export target.
 *
 * `profile_type` is the string the profile is saved under — `export` for the
 * vector family, `kg_export` for graph. `connection_category` is what the
 * target's connection picker filters by.
 */
export interface ExportKind {
  family: string;
  family_label: string;
  store: string;
  store_label: string;
  profile_type: string;
  connection_category?: string;
}

/** Targets grouped for a family-grouped picker, in the order served. */
export interface ExportKindGroup {
  family: string;
  family_label: string;
  kinds: ExportKind[];
}

export function useExportKinds() {
  return useQuery<ExportKind[]>({
    queryKey: ['export', 'kinds'],
    // A deployment descriptor, not per-user state.
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.EXPORT_TARGETS.KINDS);
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      const data = await handleApiResponse(response);
      const kinds = (Array.isArray(data) ? data : data?.kinds || []) as ExportKind[];

      traceApi('export', 'Export kinds', url, {
        count: kinds.length,
        targets: kinds.map((k) => `${k.family_label} -> ${k.store_label} (${k.profile_type})`),
        'RAW RESPONSE': data,
      });

      return kinds;
    },
  });
}

/** Group targets by family, preserving the backend's ordering. */
export function groupExportKinds(kinds: ExportKind[]): ExportKindGroup[] {
  const groups: ExportKindGroup[] = [];
  const index = new Map<string, ExportKindGroup>();

  for (const kind of kinds) {
    let group = index.get(kind.family);
    if (!group) {
      group = { family: kind.family, family_label: kind.family_label, kinds: [] };
      index.set(kind.family, group);
      groups.push(group);
    }
    group.kinds.push(kind);
  }

  return groups;
}

export interface KgExportCatalog {
  config_fields?: StrategyCatalogField[];
}

export function useKgExportCatalog(enabled = true) {
  return useQuery<KgExportCatalog>({
    queryKey: ['export', 'kg-strategy-catalog'],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.EXPORT_TARGETS.KG_STRATEGY_CATALOG);
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      const data = (await handleApiResponse(response)) as KgExportCatalog;

      traceApi('export', 'Graph export catalog', url, {
        'config fields': (data?.config_fields || []).map((f) => `${f.name}: ${f.type}`),
        'RAW RESPONSE': data,
      });

      return data || {};
    },
  });
}
