/**
 * Data hooks for the Content Classification pages.
 *
 *   1. `useClassificationCatalog`  — backend-owned strategy list (never hard-coded).
 *   2. Profiles — list / load / save / delete over the generic `/profiles/*`
 *      routes with `type=classification`.
 *   3. `useClassificationTask` — dispatch + poll for the runtime test (text).
 *
 * Requirements: FixSummary/requirements/classification/CONTENT_CLASSIFICATION_V1_REQUIREMENTS.md
 */

import { useCallback, useMemo, useState } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { API_CONFIG, buildApiUrl, handleApiResponse } from '@/config/api';
import { traceApi } from '@/lib/headlessTrace';
import type {
  ClassificationCatalog,
  ClassificationConfig,
  ClassificationProfileRow,
  ClassificationStatusResponse,
  SubmitResponse,
} from '@/pages/classification/lib/types';
import {
  extensionOf,
  extractClassificationResult,
  failureText,
  isTaskFailed,
  isTaskPending,
  POLL_INTERVAL_MS,
  POLL_LIMIT,
} from '@/pages/classification/lib/task';

export { extractClassificationResult, isTaskFailed, isTaskPending, POLL_INTERVAL_MS, POLL_LIMIT };

export const CLASSIFICATION_PROFILE_TYPE = 'classification';


async function getJson(url: string): Promise<any> {
  const response = await fetch(url, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
  });
  return handleApiResponse(response);
}

async function sendJson(url: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<any> {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return handleApiResponse(response);
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Strategy catalog
// ─────────────────────────────────────────────────────────────────────────────

export function useClassificationCatalog() {
  return useQuery<ClassificationCatalog>({
    queryKey: ['classification', 'strategy-catalog'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.CLASSIFICATION.STRATEGY_CATALOG);
      const data = (await getJson(url)) as ClassificationCatalog;
      traceApi('classification', 'Strategy catalog', url, {
        strategies: (data?.strategies || []).map((s) => s.type),
        default_cascade: data?.default_cascade,
        'RAW RESPONSE': data,
      });
      return { ...data, strategies: Array.isArray(data?.strategies) ? data.strategies : [] };
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Profiles
// ─────────────────────────────────────────────────────────────────────────────

const PROFILES_KEY = ['classification', 'profiles'] as const;
const CONFIG_KEY = ['classification', 'profile-config'] as const;

export function useClassificationProfiles() {
  return useQuery<ClassificationProfileRow[]>({
    queryKey: PROFILES_KEY,
    queryFn: async () => {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.CLASSIFICATION_PROFILES.LIST);
      const data = await getJson(url);
      const rows = (Array.isArray(data) ? data : data?.profiles || data?.data || []) as ClassificationProfileRow[];
      traceApi('classification', 'Profiles', url, { count: rows.length, 'RAW RESPONSE': data });
      // The list answers "Classification" (capital C) — keep only this type.
      return rows.filter((r) => !r.type || r.type.toLowerCase() === CLASSIFICATION_PROFILE_TYPE);
    },
  });
}

async function fetchProfileConfig(name: string): Promise<ClassificationConfig> {
  const url = buildApiUrl(
    `${API_CONFIG.ENDPOINTS.CLASSIFICATION_PROFILES.GET_CONFIG}?name=${encodeURIComponent(name)}`,
  );
  const data = await getJson(url);
  // `getconfig` returns `{status, config}` with the config unwrapped.
  return (data?.config ?? data?.data ?? data ?? {}) as ClassificationConfig;
}

export function useClassificationProfileConfig(name: string | undefined) {
  return useQuery<ClassificationConfig>({
    queryKey: [...CONFIG_KEY, name ?? ''],
    enabled: Boolean(name),
    queryFn: () => fetchProfileConfig(name as string),
  });
}

/**
 * Configs for every listed profile (CLF-10: Strategy + Labels columns). The list
 * endpoint carries neither, so each row's config is loaded and cached (B5 asks
 * the backend to add them to the list).
 */
export function useClassificationProfileConfigs(names: string[]) {
  return useQueries({
    queries: names.map((name) => ({
      queryKey: [...CONFIG_KEY, name],
      queryFn: () => fetchProfileConfig(name),
      staleTime: 60_000,
    })),
    // React Query memoises `combine`, so the map stays stable between renders.
    combine: (results) => {
      const byName: Record<string, { config?: ClassificationConfig; isLoading: boolean; isError: boolean }> = {};
      names.forEach((name, i) => {
        const r = results[i];
        byName[name] = { config: r?.data, isLoading: Boolean(r?.isLoading), isError: Boolean(r?.isError) };
      });
      return byName;
    },
  });
}

/**
 * CLF-30. Note the backend soft-deletes, so a deleted profile's name still
 * answers `true` and can never be reused.
 */
export async function classificationProfileExists(name: string): Promise<boolean> {
  const url = buildApiUrl(
    `${API_CONFIG.ENDPOINTS.CLASSIFICATION_PROFILES.EXISTS}?name=${encodeURIComponent(name)}`,
  );
  const data = await getJson(url);
  if (typeof data === 'boolean') return data;
  if (typeof data === 'string') return data.trim().toLowerCase() === 'true';
  return Boolean(data?.exists ?? data?.data);
}

export interface SaveClassificationProfileInput {
  name: string;
  config: ClassificationConfig;
  description?: string;
  isEdit?: boolean;
}

export function useSaveClassificationProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, config, description, isEdit }: SaveClassificationProfileInput) => {
      const endpoint = isEdit
        ? API_CONFIG.ENDPOINTS.CLASSIFICATION_PROFILES.UPDATE
        : API_CONFIG.ENDPOINTS.CLASSIFICATION_PROFILES.ADD;
      const payload = { name, config, description: description ?? '' };
      const url = buildApiUrl(endpoint);
      traceApi('classification', `Profile ${isEdit ? 'update' : 'add'}`, url, { 'REQUEST BODY': payload });
      return sendJson(url, isEdit ? 'PUT' : 'POST', payload);
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: PROFILES_KEY });
      queryClient.invalidateQueries({ queryKey: [...CONFIG_KEY, variables.name] });
    },
  });
}

export function useDeleteClassificationProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.CLASSIFICATION_PROFILES.DELETE}?name=${encodeURIComponent(name)}`,
      );
      return sendJson(url, 'DELETE');
    },
    onSuccess: (_data, name) => {
      queryClient.invalidateQueries({ queryKey: PROFILES_KEY });
      queryClient.removeQueries({ queryKey: [...CONFIG_KEY, name] });
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Dispatch + poll (runtime test)
// ─────────────────────────────────────────────────────────────────────────────

/** A saved profile by name, or an unsaved config — never both (CLF-71). */
export type ProfileSelector = { profileName: string } | { config: ClassificationConfig };

// Text only: the backend removed runtime-classify-file (Document mode) and
// classify / status (Pipeline document mode) on 2026-10-07.
export type ClassificationTaskInput = { kind: 'text'; sampleText: string; filename?: string; sourcePath?: string } & ProfileSelector;

async function submitTask(input: ClassificationTaskInput): Promise<SubmitResponse> {
  const payload: Record<string, unknown> = { sample_text: input.sampleText };
  if ('profileName' in input) payload.profile_name = input.profileName;
  else payload.classification_config = input.config;
  const filename = input.filename?.trim();
  const sourcePath = input.sourcePath?.trim();
  // CLF-74: the filename (and source path) drive metadata_rules.
  const metadata: Record<string, string> = {};
  if (filename) Object.assign(metadata, { filename, extension: extensionOf(filename) });
  if (sourcePath) metadata.source_path = sourcePath;
  if (Object.keys(metadata).length) payload.sample_metadata = metadata;
  const url = buildApiUrl(API_CONFIG.ENDPOINTS.CLASSIFICATION.RUNTIME_CLASSIFY);
  traceApi('classification', 'Runtime classify (text) dispatch', url, { 'REQUEST BODY': payload });
  return sendJson(url, 'POST', payload);
}

/**
 * Dispatch one runtime test and poll `/classification/runtime_status` to a
 * terminal status. An HTTP error from the poll (404 unknown test, 422, 500)
 * ends polling at once; POLL_LIMIT only covers a worker that never reports.
 */
export function useClassificationTask() {
  const [taskId, setTaskId] = useState<string | null>(null);
  // Polls made for the current task — the query result does not expose a count.
  const [polls, setPolls] = useState(0);

  const dispatch = useMutation({
    mutationFn: submitTask,
    onSuccess: (data) => {
      setPolls(0);
      setTaskId(data?.task_id ?? null);
    },
  });

  const status = useQuery<ClassificationStatusResponse>({
    queryKey: ['classification', 'task-status', taskId ?? ''],
    enabled: Boolean(taskId),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchInterval: (query) =>
      !query.state.error &&
      isTaskPending(query.state.data?.status ?? 'pending') &&
      query.state.dataUpdateCount < POLL_LIMIT
        ? POLL_INTERVAL_MS
        : false,
    queryFn: async () => {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.CLASSIFICATION.RUNTIME_STATUS}/${encodeURIComponent(taskId as string)}`,
      );
      const data = (await getJson(url)) as ClassificationStatusResponse;
      setPolls((n) => n + 1);
      return data;
    },
  });

  const reset = useCallback(() => {
    setTaskId(null);
    setPolls(0);
    dispatch.reset();
  }, [dispatch]);

  const state = status.data?.status;
  const pending = Boolean(taskId) && !status.error && (status.data === undefined || isTaskPending(state));
  const timedOut = pending && polls >= POLL_LIMIT;
  const result = useMemo(() => extractClassificationResult(status.data), [status.data]);
  const failed = isTaskFailed(state);

  return {
    run: dispatch.mutate,
    reset,
    taskId,
    /** True from dispatch until a terminal status, a poll error or the timeout. */
    isRunning: dispatch.isPending || (pending && !timedOut),
    timedOut,
    isFailed: failed,
    /** Worker-reported failure text (`error_message`). */
    failureMessage: failed ? failureText(status.data) : undefined,
    /** Submit rejected (4xx/5xx) — distinct from a worker failure. */
    dispatchError: dispatch.error,
    /** Poll answered 404 / 422 / 500 — polling has stopped. */
    pollError: status.error,
    status: state,
    statusPayload: status.data,
    result: state && !isTaskPending(state) && !failed ? result : undefined,
  };
}
