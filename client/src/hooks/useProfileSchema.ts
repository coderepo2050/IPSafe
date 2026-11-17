/**
 * Data hooks for headless profile forms (FE-2 / FE-3).
 *
 * Three concerns live here:
 *   1. `useCapabilitySchema` — the form definition for one capability variant.
 *   2. `useConnectionProfiles` / `useConnectionModels` — the dynamic dropdown
 *      sources, fetched ONCE per (category) / (connection) instead of being
 *      re-implemented inline on six different pages.
 *   3. `useProfileDryRun` — the FE-5 dry-run call, which routes its result
 *      through the same 422 error path as save.
 *
 * All of these are React Query hooks, per the frontend conventions.
 */

import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { API_CONFIG, buildApiUrl, handleApiResponse } from '@/config/api';
import {
  useCapabilities,
  mergedInputFields,
  capabilityKeyOf,
  type CapabilityType,
  type SystemCapability,
} from '@/contexts/CapabilitiesContext';
import type { ProfileInputFields } from '@/types/profileSchema';
import {
  isProfileValidationError,
  type ProfileFieldError,
} from '@/lib/profileErrors';
import { traceApi } from '@/lib/headlessTrace';

// ─────────────────────────────────────────────────────────────────────────────
// Form definition
// ─────────────────────────────────────────────────────────────────────────────

export interface CapabilitySchemaResult {
  /** The capability row for the selected variant, if it exists and is enabled. */
  capability: SystemCapability | undefined;
  /** The form definition: base fields unioned with every per-queue variant. */
  inputFields: ProfileInputFields;
  /** Only variants the deployment actually has a worker for. */
  enabledCapabilities: SystemCapability[];
  isLoading: boolean;
  error: string | null;
}

/**
 * Resolve the form definition for one capability variant.
 *
 * Reads from `CapabilitiesContext`, which is backed by
 * `GET /profiles/listcapability` today. When the backend ships the composed
 * `GET /profiles/form-schema` endpoint (their phase P4), only the context's
 * fetch URL changes — this hook and every consumer stay as they are.
 */
export function useCapabilitySchema(
  capabilityType: CapabilityType,
  capabilityKey: string | undefined,
): CapabilitySchemaResult {
  const { capabilitiesByType, isLoading, error } = useCapabilities();

  const all = capabilitiesByType(capabilityType);
  // Only enabled variants may be offered. This is what kills the "phantom
  // strategy silently hangs the pipeline" class of bug — an option the backend
  // has no worker for is simply never rendered.
  const enabledCapabilities = all.filter((c) => c.is_enabled);
  // Matched through `capabilityKeyOf` because the backend serves `queue_name`,
  // not `capability_key`. Comparison ignores case and separators so
  // `fixed_characters` still matches a caller passing `fixedcharacters`.
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
  const wanted = capabilityKey ? normalize(capabilityKey) : '';
  const capability = wanted
    ? enabledCapabilities.find((c) => normalize(capabilityKeyOf(c)) === wanted)
    : undefined;

  return {
    capability,
    inputFields: mergedInputFields(capability),
    enabledCapabilities,
    isLoading,
    error,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Connection profiles (the `connection_profile` field type)
// ─────────────────────────────────────────────────────────────────────────────

export interface ConnectionProfileOption {
  connection_id?: string;
  name: string;
  connection_type?: string;
  category?: string;
  metadata?: Record<string, unknown>;
  secret_set?: boolean;
}

/**
 * List connection profiles for one category.
 *
 * Replaces the six independent inline copies of this fetch (Export, Embedding,
 * Chunking, Parsers, ConfigPanel, NodePropertiesModal). Shared cache key means
 * a page showing two connection pickers of the same category fetches once.
 */
export function useConnectionProfiles(category: string | undefined) {
  return useQuery<ConnectionProfileOption[]>({
    queryKey: ['connection-profiles', category ?? ''],
    enabled: Boolean(category),
    staleTime: 60_000,
    queryFn: async () => {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.RBAC.LIST_CONNECTION_PROFILES}?category=${encodeURIComponent(category as string)}`,
      );
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      const data = await handleApiResponse(response);
      // The endpoint answers `{items: [...]}`; tolerate the two other shapes the
      // existing pages already defend against.
      const profiles = (
        Array.isArray(data) ? data : data?.items || data?.profiles || []
      ) as ConnectionProfileOption[];

      traceApi('connections', `Connection profiles (${category})`, url, {
        'query params': { category },
        'count': profiles.length,
        'names': profiles.map((p) => p.name),
        'types': profiles.map((p) => `${p.name}: ${p.connection_type ?? '—'}`),
        'RAW RESPONSE': data,
      });

      return profiles;
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Models for a connection (the `model` field type)
// ─────────────────────────────────────────────────────────────────────────────

export interface ConnectionModelOption {
  /** Value saved into the config. */
  value: string;
  /** Label shown in the dropdown. */
  label: string;
  /** Embedding dimension, when the backend reports one. */
  dimensions: number | null;
}

/** List the models a given connection profile exposes. */
export function useConnectionModels(connectionName: string | undefined) {
  return useQuery<ConnectionModelOption[]>({
    queryKey: ['connection-models', connectionName ?? ''],
    enabled: Boolean(connectionName),
    staleTime: 60_000,
    queryFn: async () => {
      const url = buildApiUrl(
        `${API_CONFIG.ENDPOINTS.RBAC.CONNECTION_PROFILE_MODELS}/${encodeURIComponent(connectionName as string)}/models`,
      );
      const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      const data = await handleApiResponse(response);
      const raw: any[] = Array.isArray(data) ? data : data?.models || [];
      const models = raw.map((m) => ({
        value: m.model_id || m.model_name || '',
        label: m.display_name || m.model_id || m.model_name || '',
        dimensions: m.dimension ?? m.dimensions ?? null,
      }));

      traceApi('models', `Models for connection "${connectionName}"`, url, {
        'path param': { profile_name: connectionName },
        'count': models.length,
        'models (value / dimensions)': models.map(
          (m) => `${m.value}: ${m.dimensions ?? 'no dimension reported'}`,
        ),
        'RAW RESPONSE': data,
      });

      return models;
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Dry-run validation (FE-5)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Ask the backend to validate a config without saving it.
 *
 * Returns the same field errors save would return, so the caller renders them
 * through the identical path. Until the backend ships `POST /profiles/validate`
 * (their phase P1) the endpoint answers 404/501 — that is NOT a validation
 * failure, so the hook returns `null` and the form behaves as if dry-run were
 * switched off. Save-time validation is unaffected either way.
 */
export function useProfileDryRun() {
  const queryClient = useQueryClient();

  const validate = useCallback(
    async (
      profileType: string,
      config: Record<string, unknown>,
    ): Promise<ProfileFieldError[] | null> => {
      try {
        const url = buildApiUrl(API_CONFIG.ENDPOINTS.PROFILE_VALIDATION.VALIDATE);
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ type: profileType, config }),
        });
        await handleApiResponse(response);
        return [];
      } catch (err) {
        if (isProfileValidationError(err)) {
          // Only a 422 is a validation verdict. Anything else (404 because the
          // endpoint is not deployed yet, 500, a network blip) means "no opinion".
          if (err.status === 422) return err.fieldErrors;
          return null;
        }
        return null;
      }
    },
    [],
  );

  /** Drop cached dropdown data after a save so fresh options are fetched. */
  const invalidateLookups = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['connection-profiles'] });
    queryClient.invalidateQueries({ queryKey: ['connection-models'] });
  }, [queryClient]);

  return { validate, invalidateLookups };
}
