/**
 * Data hooks for the Entity-Extraction (Knowledge Graph) profile page.
 *
 * Four concerns:
 *   1. `useStrategyCatalog`  — the backend-owned vocabulary descriptor. Every
 *      dropdown on the form is populated from this; the UI hardcodes no engine,
 *      pack or gazetteer source.
 *   2. `useEntityExtractionProfiles` / `useEntityExtractionProfileConfig` —
 *      list + load, over the generic `/profiles/*` routes with
 *      `type=entity_extraction`.
 *   3. `useSaveEntityExtractionProfile` / `useDeleteEntityExtractionProfile` —
 *      create/update/delete. Save failures surface the backend's 422 verbatim.
 *   4. `useRuntimeExtract` — the store-only preview: dispatch, then poll until
 *      the worker answers. Touches no pipeline run.
 *
 * Division of responsibility is the same as every other profile page: this file
 * READS the backend's rules and never enforces them. No client-side validation
 * gates a save — the 422 does.
 */

import { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { API_CONFIG, buildApiUrl, handleApiResponse } from '@/config/api';
import { traceApi } from '@/lib/headlessTrace';

/** The profile `type` string, verified against GET /profiles/create-options. */
export const ENTITY_EXTRACTION_PROFILE_TYPE = 'entity_extraction';

// ─────────────────────────────────────────────────────────────────────────────
// 1. Strategy catalog
// ─────────────────────────────────────────────────────────────────────────────

/** One ontology pack and the entity types it can promote. */
export interface OntologyPack {
  name: string;
  promotable_types?: string[];
  version?: string;
  description?: string;
}

/**
 * One configurable field, as the catalog describes it.
 *
 * Note this is the catalog's OWN vocabulary (`enum` / `bool` / `int` /
 * `multiselect` / `connection`), not the `input_fields` widget vocabulary. The
 * adapter in `pages/entity-extraction/headless/` translates between them.
 */
export interface CatalogConfigField {
  name: string;
  type?: string;
  /** Inline choices, for an `enum` that does not point at a catalog list. */
  values?: Array<string | number>;
  /** Names a catalog list (`ontology_packs`) or a nested path
   *  (`ontology_pack.promotable_types`) to draw choices from. */
  source?: string;
  required?: boolean;
  /** A backend expression — today `engine == 'llm'` on `connection_id`.
   *  Read for display only — the backend is what enforces it. */
  required_when?: string;
  default?: unknown;
  min?: number;
  max?: number;
  connection_category?: string;
  description?: string;
  /** For `type: "profile"`: the saved-profile type to pick from (e.g. `kg_scope`). */
  profile_type?: string;
}

/**
 * The catalog as served today (verified live 2026-08-06).
 *
 * `relation_engines` was removed by the backend's evolve v5: `engine=llm` emits
 * entities AND relations in one schema-constrained pass, `engine=spacy` is
 * entity-only, so there is no relation mode left to choose. Nothing needs to be
 * re-added here when a pack or field appears — `config_fields` drives the form.
 */
export interface EntityExtractionCatalog {
  engines?: string[];
  gazetteer_sources?: string[];
  ontology_packs?: OntologyPack[];
  config_fields?: CatalogConfigField[];
  connection_requirements?: Array<{ connection_category?: string; when?: string }>;
}

/**
 * Fetch the backend-owned catalog.
 *
 * Cached for the session: it is a deployment descriptor, not per-user state, so
 * a new custom ontology pack shows up on the next load without a UI change.
 */
export function useStrategyCatalog() {
  return useQuery<EntityExtractionCatalog>({
    queryKey: ['entity-extraction', 'strategy-catalog'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.ENTITY_EXTRACTION.STRATEGY_CATALOG);
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      const data = (await handleApiResponse(response)) as EntityExtractionCatalog;

      traceApi('entity-extraction', 'Strategy catalog', url, {
        engines: data?.engines,
        'ontology packs': (data?.ontology_packs || []).map((p) => p.name),
        'gazetteer sources': data?.gazetteer_sources,
        'config fields': (data?.config_fields || []).map((f) => `${f.name}: ${f.type}`),
        'RAW RESPONSE': data,
      });

      return data || {};
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Profile list + load
// ─────────────────────────────────────────────────────────────────────────────

export interface EntityExtractionProfileRow {
  id: number;
  name: string;
  type?: string;
  queue_name?: string;
  description?: string;
  created_at?: string;
  updated_at?: string;
  created_by?: string | number | null;
  updated_by?: string | number | null;
  created_by_name?: string | null;
  updated_by_name?: string | null;
}

export function useEntityExtractionProfiles() {
  return useQuery<EntityExtractionProfileRow[]>({
    queryKey: ['entity-extraction', 'profiles'],
    queryFn: async () => {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.ENTITY_EXTRACTION_PROFILES.LIST}?type=${encodeURIComponent(ENTITY_EXTRACTION_PROFILE_TYPE)}`,
      );
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      const data = await handleApiResponse(response);

      // The endpoint answers `{profiles: [...]}`; tolerate a bare array too.
      const profiles = (Array.isArray(data) ? data : data?.profiles || []) as EntityExtractionProfileRow[];

      traceApi('entity-extraction', 'Profiles', url, {
        count: profiles.length,
        names: profiles.map((p) => p.name),
        'RAW RESPONSE': data,
      });

      return profiles;
    },
  });
}

/**
 * Load one profile's saved config.
 *
 * The stored config is the BARE inner object — `{engine, ontology_pack, …}`,
 * with no `entity_extraction_config` wrapper. Verified against the equivalent
 * Classification round-trip, whose schema keys are `classification_config.*`
 * but whose `getconfig` returns the unwrapped object.
 */
export function useEntityExtractionProfileConfig(name: string | undefined) {
  return useQuery<Record<string, unknown>>({
    queryKey: ['entity-extraction', 'profile-config', name ?? ''],
    enabled: Boolean(name),
    queryFn: async () => {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.ENTITY_EXTRACTION_PROFILES.GET_CONFIG}?name=${encodeURIComponent(name as string)}&type=${encodeURIComponent(ENTITY_EXTRACTION_PROFILE_TYPE)}`,
      );
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      const data = await handleApiResponse(response);
      const config = (data?.config ?? data ?? {}) as Record<string, unknown>;

      traceApi('entity-extraction', `Profile config (${name})`, url, {
        keys: Object.keys(config),
        'RAW RESPONSE': data,
      });

      return config;
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Save + delete
// ─────────────────────────────────────────────────────────────────────────────

export interface SaveEntityExtractionProfileInput {
  name: string;
  /** The bare config object — no `entity_extraction_config` wrapper. */
  config: Record<string, unknown>;
  description?: string;
  /** Update rather than create. */
  isEdit?: boolean;
}

/**
 * Create or update a profile.
 *
 * Errors are deliberately NOT swallowed: `handleApiResponse` throws a
 * `ProfileValidationError` carrying the backend's body, which the page hands to
 * `useProfileSaveErrors` so a 422 lands next to the field it names.
 */
export function useSaveEntityExtractionProfile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ name, config, description, isEdit }: SaveEntityExtractionProfileInput) => {
      const endpoint = isEdit
        ? API_CONFIG.ENDPOINTS.ENTITY_EXTRACTION_PROFILES.UPDATE
        : API_CONFIG.ENDPOINTS.ENTITY_EXTRACTION_PROFILES.ADD;

      const payload = {
        name,
        type: ENTITY_EXTRACTION_PROFILE_TYPE,
        config,
        ...(description ? { description } : {}),
      };

      const url = buildApiUrl(endpoint);
      const response = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      traceApi('entity-extraction', `Profile ${isEdit ? 'update' : 'add'}`, url, {
        'REQUEST BODY': payload,
      });

      return await handleApiResponse(response);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['entity-extraction', 'profiles'] });
      queryClient.invalidateQueries({ queryKey: ['entity-extraction', 'profile-config'] });
    },
  });
}

export function useDeleteEntityExtractionProfile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (name: string) => {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.ENTITY_EXTRACTION_PROFILES.DELETE}?name=${encodeURIComponent(name)}&type=${encodeURIComponent(ENTITY_EXTRACTION_PROFILE_TYPE)}`,
      );
      const response = await fetch(url, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      return await handleApiResponse(response);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['entity-extraction', 'profiles'] });
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Runtime preview (store-only)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One extracted mention.
 *
 * The CONFIRMED keys are listed first on each pair. The worker's real payload
 * was captured live on 2026-08-06 and is
 *
 *   {surface_form, entity_type, confidence, external_id, span_start, span_end}
 *
 * The older `surface` / `text` / `type` / `score` spellings were guesses made
 * before a worker was deployed. They are kept only so a differently-versioned
 * worker cannot blank the table, and can be deleted once every deployment is
 * known to be on the current worker.
 */
export interface ExtractedEntity {
  /** The matched text. This is the key the worker actually sends. */
  surface_form?: string;
  surface?: string;
  text?: string;
  entity_type?: string;
  type?: string;
  confidence?: number;
  score?: number;
  /** Present only when gazetteer linking resolved the mention (e.g. an LEI). */
  external_id?: string | null;
  /** Character offsets of the mention in the submitted text. */
  span_start?: number;
  span_end?: number;
  [key: string]: unknown;
}

export interface ExtractedRelation {
  type?: string;
  relation_type?: string;
  src?: string;
  source?: string;
  dst?: string;
  target?: string;
  confidence?: number;
  [key: string]: unknown;
}

/**
 * One metered LLM call, in the FinOps contract shape (KG-AC-49).
 *
 * Token counts nest under `quantity` — they are NOT top-level. Captured live
 * on 2026-08-06:
 *
 *   {model, quantity: {input_tokens, output_tokens}, connection_id,
 *    provider_name, charge_category, cache_read_tokens, cache_write_tokens}
 *
 * Note there is **no `cost` key** on this deployment: the worker meters
 * quantity and leaves pricing to FinOps. `cost` / `cost_usd` stay declared so
 * the Cost column lights up by itself if a priced row ever arrives, and render
 * an em-dash until then.
 */
export interface RuntimeUsageRow {
  model?: string;
  /** Token counts, per the FinOps contract. */
  quantity?: {
    input_tokens?: number;
    output_tokens?: number;
    [key: string]: unknown;
  };
  provider_name?: string;
  provider?: string;
  charge_category?: string;
  connection_id?: string;
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  /** Pre-KG-AC-49 flat spellings — see the note above. */
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
  cost?: number;
  cost_usd?: number;
  currency?: string;
  [key: string]: unknown;
}

/**
 * A usage row's billable token count.
 *
 * Reads the nested `quantity` first (the current contract) and falls back to
 * the flat pre-KG-AC-49 spellings, so a run metered by either worker version
 * shows a real number instead of a silent `0`.
 */
export function usageTokens(row: RuntimeUsageRow): number {
  const quantity = row.quantity;
  if (quantity && (quantity.input_tokens !== undefined || quantity.output_tokens !== undefined)) {
    return (quantity.input_tokens ?? 0) + (quantity.output_tokens ?? 0);
  }
  return row.total_tokens ?? (row.prompt_tokens ?? 0) + (row.completion_tokens ?? 0);
}

export interface RuntimeExtractResult {
  entities?: ExtractedEntity[];
  relations?: ExtractedRelation[];
  ontology_pack?: string;
  /** The pack version. `ontology_version` is what the worker sends. */
  ontology_version?: string;
  ontology_pack_version?: string;
  version?: string;
  unmapped_type_count?: number;
  usage?: RuntimeUsageRow[];
  [key: string]: unknown;
}

export interface RuntimeStatusResponse {
  task_id?: string;
  status?: string;
  result?: RuntimeExtractResult;
  error?: string;
  message?: string;
  [key: string]: unknown;
}

/** Statuses that mean "keep polling". */
const PENDING_STATUSES = new Set(['pending', 'submitted', 'running', 'started', 'retry', 'queued']);

export function isRuntimePending(status: string | undefined): boolean {
  return PENDING_STATUSES.has(String(status ?? '').toLowerCase());
}

export function isRuntimeFailed(status: string | undefined): boolean {
  const s = String(status ?? '').toLowerCase();
  return s === 'failed' || s === 'failure' || s === 'error';
}

/**
 * The result payload, wherever the worker put it.
 *
 * The runtime callback contract is not pinned down in OpenAPI (the 200 response
 * is untyped) and no worker was deployed at build time, so this probes the
 * plausible envelopes rather than assuming one.
 *
 * Confirmed live 2026-08-06: the worker answers `{task_id, status, result:{…}}`
 * — the FIRST candidate. The other two are now dead weight and can go once
 * every deployment is known to be on this worker.
 */
export function extractRuntimeResult(payload: RuntimeStatusResponse | undefined): RuntimeExtractResult | undefined {
  if (!payload) return undefined;
  const candidates = [payload.result, (payload as Record<string, unknown>).output, payload];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === 'object') {
      const c = candidate as RuntimeExtractResult;
      if (Array.isArray(c.entities) || Array.isArray(c.relations)) return c;
    }
  }
  return undefined;
}

export interface RuntimeExtractInput {
  /** Preview a saved profile by name… */
  profileName?: string;
  /** …or an unsaved config straight from the form. Exactly one of the two. */
  config?: Record<string, unknown>;
  sampleText: string;
}

/**
 * Dispatch a preview and poll it to completion.
 *
 * Polling stops on a terminal status and on unmount; there is no hand-rolled
 * `setTimeout` chain to leak. `reset()` clears the task so the Evaluate tab can
 * be re-run without stale results flashing up.
 */
export function useRuntimeExtract() {
  const [taskId, setTaskId] = useState<string | null>(null);

  const dispatch = useMutation({
    mutationFn: async ({ profileName, config, sampleText }: RuntimeExtractInput) => {
      const payload: Record<string, unknown> = { sample_text: sampleText };
      // The backend declares `additionalProperties: false` and expects ONE of
      // the two selectors — sending both is a 422.
      if (profileName) payload.profile_name = profileName;
      else payload.entity_extraction_config = config ?? {};

      const url = buildApiUrl(API_CONFIG.ENDPOINTS.ENTITY_EXTRACTION.RUNTIME_EXTRACT);
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      traceApi('entity-extraction', 'Runtime extract dispatch', url, {
        'REQUEST BODY': payload,
      });

      const data = (await handleApiResponse(response)) as { task_id?: string; status?: string };
      return data;
    },
    onSuccess: (data) => {
      setTaskId(data?.task_id ?? null);
    },
  });

  const status = useQuery<RuntimeStatusResponse>({
    queryKey: ['entity-extraction', 'runtime-status', taskId ?? ''],
    enabled: Boolean(taskId),
    // Never serve a cached status for a task we are actively watching.
    staleTime: 0,
    gcTime: 0,
    refetchInterval: (query) => (isRuntimePending(query.state.data?.status) ? 2000 : false),
    queryFn: async () => {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.ENTITY_EXTRACTION.RUNTIME_STATUS}/${encodeURIComponent(taskId as string)}`,
      );
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      return (await handleApiResponse(response)) as RuntimeStatusResponse;
    },
  });

  const reset = useCallback(() => {
    setTaskId(null);
    dispatch.reset();
  }, [dispatch]);

  const state = status.data?.status;
  const result = useMemo(() => extractRuntimeResult(status.data), [status.data]);

  return {
    run: dispatch.mutate,
    reset,
    taskId,
    /** True from dispatch until the worker reaches a terminal status. */
    isRunning: dispatch.isPending || (Boolean(taskId) && isRuntimePending(state)),
    isFailed: isRuntimeFailed(state),
    /** Dispatch failure (4xx/5xx) — distinct from a worker-reported failure. */
    dispatchError: dispatch.error,
    status: state,
    statusPayload: status.data,
    result,
  };
}
