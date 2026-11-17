/**
 * Console tracing for the headless profile pages.
 *
 * WHY THIS EXISTS
 * The profile forms are now driven by data the backend sends rather than by
 * field lists written in this codebase. That is the point of the rework — but it
 * means that when a field looks wrong, the first question is always the same:
 * *"where did that value come from?"*
 *
 * These helpers answer that in the browser console. Every trace records:
 *   - WHICH API the data came from (the exact path),
 *   - WHAT was asked for (the query parameters),
 *   - WHAT came back (the values actually used).
 *
 * So a report can say "the Chunking page offered these three strategies, from
 * /profiles/create-options filtered against /profiles/listcapability" instead of
 * "the dropdown looks wrong".
 *
 * HOW TO READ IT
 * Open the browser console and filter on `[Headless]`. Entries are collapsed
 * groups — click one to expand it.
 *
 * HOW TO TURN IT OFF
 * Set `VITE_HEADLESS_TRACE=off` in the environment, or run
 * `localStorage.setItem('headlessTrace', 'off')` in the console and reload.
 * It is ON by default so the traces are available in a published build without
 * needing a rebuild to diagnose an issue.
 */

const PREFIX = '[Headless]';

/** Trace categories, so console filtering can narrow further. */
export type TraceSource =
  | 'http'
  | 'capabilities'
  | 'schema'
  | 'connections'
  | 'models'
  | 'options'
  | 'save'
  | 'entity-extraction'
  /** Content Classification: catalog, profiles, runtime test, classify folder. */
  | 'classification'
  /** Export target selection: the kinds registry and per-target descriptors. */
  | 'export'
  /** The Search API creation form: schema fetch, payload assembly, hydration. */
  | 'search-form'
  /**
   * A dynamic option list that could not be read the way its `options_source`
   * declared, and was recovered by discovery instead. Every entry is a live
   * backend/schema mismatch worth reporting — see useOptionsSource.
   */
  | 'options-source-fallback';

/** The trace prefix, so sibling trace modules stay consistent with this one. */
export const TRACE_PREFIX = PREFIX;

/** Whether tracing is on. Exported so sibling trace modules share one switch. */
export function isTraceEnabled(): boolean {
  return isEnabled();
}

function isEnabled(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      const override = localStorage.getItem('headlessTrace');
      if (override === 'off') return false;
      if (override === 'on') return true;
    }
  } catch {
    // localStorage can throw in restricted contexts — fall through to the env.
  }
  // `import.meta.env` is injected by Vite; it is absent when this module is
  // loaded outside the bundler (a node script, SSR, a test runner), where reading
  // through it would throw.
  return import.meta.env?.VITE_HEADLESS_TRACE !== 'off';
}

/**
 * Log one API-sourced value set.
 *
 * @param source   Category, e.g. 'capabilities'
 * @param label    Human summary, e.g. 'Chunking capabilities loaded'
 * @param endpoint The exact API path the data came from
 * @param details  Query parameters and the resulting values
 */
export function traceApi(
  source: TraceSource,
  label: string,
  endpoint: string,
  details: Record<string, unknown>,
): void {
  if (!isEnabled()) return;
  try {
    /* eslint-disable no-console */
    console.groupCollapsed(`${PREFIX}[${source}] ${label}`);
    console.log('API:', endpoint);
    for (const [key, value] of Object.entries(details)) {
      console.log(`${key}:`, value);
    }
    console.groupEnd();
    /* eslint-enable no-console */
  } catch {
    // Tracing must never break a page.
  }
}

/** Split a URL into its path and its decoded query parameters. */
function splitUrl(url: string): { path: string; params: Record<string, string> } {
  try {
    const parsed = new URL(url, typeof window !== 'undefined' ? window.location.origin : 'http://local');
    const params: Record<string, string> = {};
    parsed.searchParams.forEach((value, key) => {
      params[key] = value;
    });
    return { path: parsed.pathname, params };
  } catch {
    return { path: url, params: {} };
  }
}

/**
 * Log a complete HTTP exchange: the request, the status, how long it took, and
 * the **raw response object** exactly as it came back.
 *
 * This is the trace to read when a value on a page looks wrong and you need to
 * see the untouched payload rather than a summary of it. The response object is
 * logged by reference so it is fully expandable in the console.
 */
export function traceHttp(details: {
  method: string;
  url: string;
  status: number;
  ok: boolean;
  durationMs?: number;
  /** The parsed response body, logged raw and expandable. */
  response?: unknown;
  /** Request body, for POST/PUT calls. */
  requestBody?: unknown;
}): void {
  if (!isEnabled()) return;
  try {
    const { path, params } = splitUrl(details.url);
    const status = `${details.status}${details.ok ? '' : ' FAILED'}`;
    const timing = details.durationMs !== undefined ? ` ${Math.round(details.durationMs)}ms` : '';

    /* eslint-disable no-console */
    console.groupCollapsed(
      `${PREFIX}[http] ${details.method} ${path} → ${status}${timing}`,
    );
    console.log('full URL:', details.url);
    if (Object.keys(params).length > 0) console.log('query params:', params);
    if (details.requestBody !== undefined) console.log('request body:', details.requestBody);
    console.log('status:', details.status, details.ok ? '(ok)' : '(failed)');
    if (details.durationMs !== undefined) console.log('duration (ms):', Math.round(details.durationMs));
    console.log('RESPONSE OBJECT:', details.response);
    console.groupEnd();
    /* eslint-enable no-console */
  } catch {
    // Tracing must never break a page.
  }
}

/**
 * Log a value the page DERIVED from API data — a filtered list, a merged field
 * set, a fallback that kicked in. Records both the inputs and the outcome so a
 * surprising result can be traced back to the data that produced it.
 */
export function traceDerived(
  source: TraceSource,
  label: string,
  details: Record<string, unknown>,
): void {
  if (!isEnabled()) return;
  try {
    /* eslint-disable no-console */
    console.groupCollapsed(`${PREFIX}[${source}] ${label}`);
    for (const [key, value] of Object.entries(details)) {
      console.log(`${key}:`, value);
    }
    console.groupEnd();
    /* eslint-enable no-console */
  } catch {
    // Tracing must never break a page.
  }
}

/**
 * Summarise a field-definition map for logging: the field names plus each one's
 * type and required-ness. Keeps the console readable instead of dumping the
 * whole schema object.
 */
export function summarizeFields(
  inputFields: Record<string, { type?: unknown; required?: unknown }> | undefined,
): Record<string, string> {
  if (!inputFields) return {};
  const out: Record<string, string> = {};
  for (const [key, spec] of Object.entries(inputFields)) {
    const type = String(spec?.type ?? 'unknown');
    const required = spec?.required === undefined ? '' : ` (${String(spec.required)})`;
    out[key] = `${type}${required}`;
  }
  return out;
}
