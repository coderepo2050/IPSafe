/**
 * Resolves a schema field's `options_source` into a live dropdown list.
 *
 * The schema does not ship option VALUES for dynamic vocabularies — it ships an
 * instruction for fetching them:
 *
 *   {"endpoint": "/rbac/connection-profiles/{agent.llm_connection_profile}/models",
 *    "value_key": "model_id", "label_key": "display_name"}
 *
 * So the URL, the query parameters, and which properties become value and label
 * are all backend-owned. The frontend contributes only the fetch.
 *
 * ── Endpoint mapping ────────────────────────────────────────────────────────
 * The schema names BACKEND paths (`/guardrails/list`). The browser must go through
 * the Express BFF, which mounts every one of them at the same path under `/api`.
 * That single prefix is the whole mapping — deliberately not a lookup table, so a
 * new backend options endpoint needs no frontend change.
 *
 * ── Tolerance layer (and why it exists) ─────────────────────────────────────
 * Probing the live backend on 2026-08-04 showed three `options_source` entries whose
 * metadata does not match what the endpoint actually returns:
 *
 *   field(s)                    schema says            endpoint really returns
 *   ─────────────────────────── ────────────────────── ──────────────────────────
 *   agent.llm_connection_profile  no items_path,        {"items":[{name,…}]}
 *                                 keys "profile_name"
 *   guardrails.* (4 fields)       no items_path,        {"profiles":[{name,…}]}
 *                                 keys "profile_name"
 *   agent.llm_model               no items_path         {"models":[{model_id,…}]}
 *
 * Implemented literally, six of the eight dropdowns would render empty. So when the
 * declared `items_path` / `value_key` misses, we fall back to discovery: the first
 * array-valued property of the response, and a short list of conventional id/name
 * keys. Every fallback is traced to the console as `options-source-fallback`.
 *
 * This is a BRIDGE, not a design. When the backend corrects those three entries the
 * fallbacks simply stop firing, and `STRICT_OPTIONS_SOURCE` can be flipped to drop
 * this code entirely. Tracked in the implementation log as defect BE-1/BE-2/BE-3.
 */

import { useQuery } from '@tanstack/react-query';
import { buildApiUrl } from '@/config/api';
import { traceApi } from '@/lib/headlessTrace';
import type {
  SearchFormValues,
  SearchOption,
  SearchOptionsSource,
} from '@/types/searchFormSchema';

/**
 * Flip to `true` once the backend's `options_source` metadata matches its own
 * endpoints. Nothing else needs to change — the fallbacks are already isolated.
 */
const STRICT_OPTIONS_SOURCE = false;

/** Property names that conventionally hold an option's value, best first. */
const VALUE_KEY_CANDIDATES = ['value', 'name', 'id', 'key', 'profile_name', 'model_id'];
/** Property names that conventionally hold a human label. */
const LABEL_KEY_CANDIDATES = ['label', 'display_name', 'title', 'name', 'profile_name'];

/** Turn a backend path into the BFF path the browser can reach. */
export function toBffPath(endpoint: string): string {
  if (/^https?:\/\//.test(endpoint)) return endpoint;
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return path.startsWith('/api/') ? path : `/api${path}`;
}

/**
 * Substitute `{field.key}` placeholders from the current form values.
 * Returns `null` when a placeholder has no value yet — the caller then skips the
 * fetch instead of requesting a URL with a literal `{…}` in it.
 */
export function interpolateEndpoint(
  endpoint: string,
  values: SearchFormValues,
): string | null {
  let missing = false;

  const resolved = endpoint.replace(/\{([^}]+)\}/g, (_match, key: string) => {
    const value = values[key];
    if (value === undefined || value === null || value === '') {
      missing = true;
      return '';
    }
    return encodeURIComponent(String(value));
  });

  return missing ? null : resolved;
}

/** Build the full request URL, including `params`. */
export function buildOptionsUrl(
  source: SearchOptionsSource,
  values: SearchFormValues,
): string | null {
  const interpolated = interpolateEndpoint(source.endpoint, values);
  if (interpolated === null) return null;

  const url = buildApiUrl(toBffPath(interpolated));
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(source.params ?? {})) {
    params.set(key, String(value));
  }

  const query = params.toString();
  return query ? `${url}${url.includes('?') ? '&' : '?'}${query}` : url;
}

/** Pull the option array out of a response body. */
function extractItems(
  body: unknown,
  source: SearchOptionsSource,
  fieldKey: string,
): unknown[] {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== 'object') return [];

  const obj = body as Record<string, unknown>;

  // Declared location wins.
  if (source.items_path) {
    const declared = obj[source.items_path];
    if (Array.isArray(declared)) return declared;
  }

  if (STRICT_OPTIONS_SOURCE) return [];

  // Fallback: the first array-valued property (see the tolerance note above).
  for (const [key, value] of Object.entries(obj)) {
    if (Array.isArray(value)) {
      traceApi(
        'options-source-fallback',
        `${fieldKey}: items found under "${key}"`,
        source.endpoint,
        { declared_items_path: source.items_path ?? null, actual_key: key },
      );
      return value;
    }
  }

  return [];
}

/** Read one property, tolerating the declared key being absent. */
function pick(
  item: Record<string, unknown>,
  declaredKey: string | undefined,
  candidates: string[],
): unknown {
  if (declaredKey && item[declaredKey] !== undefined) return item[declaredKey];
  if (STRICT_OPTIONS_SOURCE) return undefined;
  for (const candidate of candidates) {
    if (item[candidate] !== undefined) return item[candidate];
  }
  return undefined;
}

/** Map raw response items into renderable options. */
export function mapItemsToOptions(
  items: unknown[],
  source: SearchOptionsSource,
  fieldKey: string,
): SearchOption[] {
  let usedFallback = false;

  const options = items.flatMap<SearchOption>((item) => {
    // A plain string list (`/search-api/exported-pipelines` → `pipelines`).
    if (typeof item === 'string' || typeof item === 'number') {
      return [{ value: item, label: String(item) }];
    }
    if (!item || typeof item !== 'object') return [];

    const record = item as Record<string, unknown>;
    const rawValue = pick(record, source.value_key, VALUE_KEY_CANDIDATES);
    if (rawValue === undefined || rawValue === null) return [];
    if (source.value_key && record[source.value_key] === undefined) usedFallback = true;

    const rawLabel = pick(record, source.label_key, LABEL_KEY_CANDIDATES);

    return [
      {
        value: rawValue as string | number,
        label: rawLabel != null ? String(rawLabel) : String(rawValue),
      },
    ];
  });

  if (usedFallback) {
    traceApi(
      'options-source-fallback',
      `${fieldKey}: declared value_key missing on items`,
      source.endpoint,
      {
        declared_value_key: source.value_key,
        declared_label_key: source.label_key,
        sample_item: items[0],
      },
    );
  }

  return options;
}

export interface UseOptionsSourceResult {
  options: SearchOption[];
  isLoading: boolean;
  error: string | null;
  /** True when a `{placeholder}` is still unresolved — the field is waiting on another. */
  isWaiting: boolean;
}

/**
 * Fetch and map a field's dynamic options.
 *
 * @param source     the field's `options_source` (null ⇒ nothing to fetch)
 * @param values     current form values, for `{placeholder}` interpolation
 * @param fieldKey   used for tracing only
 * @param currentName the form's `name`, for `exclude_self`
 */
export function useOptionsSource(
  source: SearchOptionsSource | null | undefined,
  values: SearchFormValues,
  fieldKey: string,
  currentName?: string,
): UseOptionsSourceResult {
  const url = source ? buildOptionsUrl(source, values) : null;
  const isWaiting = !!source && url === null;

  const query = useQuery({
    queryKey: ['search-options', fieldKey, url],
    enabled: !!url,
    staleTime: 60_000,
    queryFn: async (): Promise<SearchOption[]> => {
      const response = await fetch(url as string, { credentials: 'include' });
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      const body = await response.json();
      const items = extractItems(body, source as SearchOptionsSource, fieldKey);
      const options = mapItemsToOptions(items, source as SearchOptionsSource, fieldKey);

      traceApi('options', `${fieldKey} → ${options.length} option(s)`, url as string, {
        declared_endpoint: source?.endpoint,
        items_path: source?.items_path ?? null,
        value_key: source?.value_key ?? null,
        values: options.map((o) => o.value),
      });

      return options;
    },
  });

  // `exclude_self` is the renderer's job: drop the row whose value is this very
  // API. The backend's self-loop rejection remains the real enforcement.
  const options = (query.data ?? []).filter((option) => {
    if (!source?.exclude_self || !currentName) return true;
    return String(option.value) !== currentName;
  });

  return {
    options,
    isLoading: query.isLoading,
    error: query.error ? (query.error as Error).message : null,
    isWaiting,
  };
}
