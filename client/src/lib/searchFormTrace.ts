/**
 * Console tracing for the headless Search API form.
 *
 * WHY THIS EXISTS
 * The form is now built from data the backend sends rather than from field lists
 * written in this codebase. That is the point of the rework — but it means that
 * when something on the page looks wrong, the first question is always the same:
 * *"did the API send that, or did we do it?"*
 *
 * These traces answer it from the **API response itself**. Every entry records
 * which call the data came from, what it contained, and what the form did with it:
 *
 *   [search-form] schema loaded          what the backend defined, field by field
 *   [search-form] gated options          which choices are disabled, and the reason
 *   [search-form] hydrated               which payload_path filled which field
 *   [search-form] payload assembled      what will be sent, and what was skipped
 *   [search-form] validation             what the backend rejected, and where it landed
 *
 * So a report can say "the backend served `retrieval_mode` with three options and
 * the form rendered all three" instead of "the dropdown looks wrong".
 *
 * HOW TO READ IT
 * Open the console and filter on `[Headless][search-form]`. Entries are collapsed
 * groups — click one to expand. `console.table` is used where a row-per-field view
 * is easier to scan than nested objects.
 *
 * HOW TO TURN IT OFF
 * `localStorage.setItem('headlessTrace','off')` and reload, or set
 * `VITE_HEADLESS_TRACE=off`. On by default, so traces are available in a published
 * build without a rebuild.
 */

import { TRACE_PREFIX, isTraceEnabled } from '@/lib/headlessTrace';
import { getAtPath, normalizePath } from '@/lib/payloadPath';
import type { SearchErrors } from '@/lib/searchFormErrors';
import {
  evaluateVisibleWhen,
  orphanSectionKeys,
  type SearchFormSchema,
  type SearchFormValues,
} from '@/types/searchFormSchema';

const LABEL = `${TRACE_PREFIX}[search-form]`;

/** Never let a trace break the page. */
function group(title: string, body: () => void): void {
  if (!isTraceEnabled()) return;
  try {
    /* eslint-disable no-console */
    console.groupCollapsed(title);
    body();
    console.groupEnd();
    /* eslint-enable no-console */
  } catch {
    /* ignore */
  }
}

/** Where a field's choices came from — the question dropdowns always raise. */
function optionSourceOf(field: SearchFormSchema['fields'][number]): string {
  if (field.options_source) return `fetch ${field.options_source.endpoint}`;
  if (field.options?.length) return `schema (${field.options.length})`;
  if (field.bounds) {
    const step = field.bounds.step ? ` step ${field.bounds.step}` : '';
    return `bounds ${field.bounds.min}–${field.bounds.max}${step}`;
  }
  return '—';
}

/**
 * What the form-schema response actually defined.
 *
 * This is the trace to read FIRST for any "wrong field" question — every other
 * behaviour on the page derives from this response.
 */
export function traceSchemaLoaded(
  schema: SearchFormSchema,
  pipelineName: string,
  extra?: { droppedOnPipelineChange?: string[] },
): void {
  group(
    `${LABEL} schema loaded for "${pipelineName}" — ${schema.fields.length} fields, ${schema.sections.length} sections`,
    () => {
      /* eslint-disable no-console */
      console.log('API:', `/search-api/form-schema?pipeline_name=${pipelineName}`);
      console.log('schema_version:', schema.schema_version);
      console.log('pipeline (read-only context from the response):', schema.pipeline);

      console.log(
        'index_facts (what the collection was built with):',
        schema.pipeline.index_facts ?? '(not reported by this backend)',
      );

      console.log(
        'sections (sort_order from the response):',
        [...schema.sections]
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((s) => `${s.sort_order}. ${s.key} — ${s.label}`),
      );

      // A field pointing at an undeclared section would vanish from a renderer
      // that trusts `sections[]` alone. We render it anyway — and say so loudly,
      // because it means the backend registry is incomplete.
      const orphans = orphanSectionKeys(schema);
      if (orphans.length > 0) {
        console.warn(
          `${orphans.length} section(s) referenced by fields but MISSING from sections[]:`,
          orphans,
          '→ rendered in a synthesized section so the fields stay reachable. Report to the backend team.',
        );
        console.warn(
          'affected fields:',
          schema.fields.filter((f) => orphans.includes(f.section)).map((f) => f.key),
        );
      }

      console.table(
        schema.fields.map((field) => ({
          key: field.key,
          section: field.section,
          control: field.control,
          payload_path: field.payload_path,
          required: field.required ? 'yes' : '',
          default: field.default === null ? '' : JSON.stringify(field.default),
          options_from: optionSourceOf(field),
          visible_when: field.visible_when ? JSON.stringify(field.visible_when) : 'always',
          gated: field.enabled === false ? `NO — ${field.note ?? 'no reason given'}` : '',
        })),
      );

      console.log(
        'scope_fields (pipeline-declared, feeds the scope group):',
        schema.scope_fields?.map(
          (f) => `${f.name} [${f.built_in ? 'built-in' : 'custom'}] ${f.data_type} · ${f.source}`,
        ) ?? [],
      );

      if (extra?.droppedOnPipelineChange?.length) {
        console.warn(
          'values dropped because the new schema does not declare them:',
          extra.droppedOnPipelineChange,
        );
      }

      console.log('RAW SCHEMA RESPONSE:', schema);
      /* eslint-enable no-console */
    },
  );

  traceGatedOptions(schema);
}

/**
 * Every choice the backend disabled, with its reason.
 *
 * These are the options users can see but not pick. When someone asks "why can't I
 * select Agentic ReAct?", this trace has the backend's own answer — the frontend
 * does not decide it and no longer hardcodes it.
 */
export function traceGatedOptions(schema: SearchFormSchema): void {
  const rows: Array<Record<string, unknown>> = [];

  for (const field of schema.fields) {
    for (const option of field.options ?? []) {
      if (option.enabled === false) {
        rows.push({
          field: field.key,
          option: option.value,
          label: option.label ?? '',
          reason: option.disabled_reason ?? '(none given)',
        });
      }
    }
    if (field.enabled === false) {
      rows.push({
        field: field.key,
        option: '(whole field)',
        label: field.label ?? '',
        reason: field.note ?? '(none given)',
      });
    }
  }

  if (rows.length === 0) return;

  group(`${LABEL} gated options — ${rows.length} disabled by the backend`, () => {
    /* eslint-disable no-console */
    console.log('Rendered greyed with the reason, never hidden. Source: form-schema response.');
    console.table(rows);
    /* eslint-enable no-console */
  });
}

/**
 * Edit mode: which `payload_path` in the saved config filled which field.
 *
 * Answers "why is this field empty when the API clearly has a value?" — an empty
 * row here means the stored config had nothing at that path.
 */
export function traceHydration(
  schema: SearchFormSchema,
  apiName: string,
  config: unknown,
  values: SearchFormValues,
): void {
  group(
    `${LABEL} hydrated "${apiName}" — ${Object.keys(values).length} of ${schema.fields.length} fields filled`,
    () => {
      /* eslint-disable no-console */
      console.log('API:', `/search-api/${apiName}`);
      console.table(
        schema.fields.map((field) => ({
          key: field.key,
          read_from: normalizePath(field.payload_path),
          value:
            values[field.key] === undefined ? '(not in saved config)' : JSON.stringify(values[field.key]),
        })),
      );
      console.log('RAW SAVED CONFIG:', config);
      /* eslint-enable no-console */
    },
  );
}

/**
 * What is about to be sent, and — just as useful — what was left out and why.
 *
 * "Hidden" means `visible_when` was not satisfied; "not set" means the user never
 * gave it a value. Neither is an error: the contract is to submit only what the
 * user actually set.
 */
export function tracePayloadAssembled(
  schema: SearchFormSchema,
  values: SearchFormValues,
  payload: Record<string, unknown>,
  action: 'validate' | 'create' | 'update',
): void {
  group(`${LABEL} payload assembled for ${action} — ${Object.keys(payload).length} top-level keys`, () => {
    const skipped = schema.fields
      .map((field) => {
        const visible = evaluateVisibleWhen(field.visible_when, values);
        const value = values[field.key];
        const unset = value === undefined || value === null || value === '';
        if (visible && !unset) return null;
        return {
          key: field.key,
          payload_path: field.payload_path,
          reason: !visible ? 'hidden by visible_when' : 'not set by the user',
        };
      })
      .filter(Boolean);

    /* eslint-disable no-console */
    console.log('PAYLOAD (exactly what goes on the wire):', payload);
    console.log(`omitted ${skipped.length} field(s):`);
    console.table(skipped);
    /* eslint-enable no-console */
  });
}

/**
 * What the backend said about the current config, and which input each message
 * landed on.
 *
 * A message listed as `form-level` means its `field` matched no rendered field —
 * schema drift between backend and form worth reporting.
 */
export function traceValidation(
  errors: SearchErrors,
  source: 'dry-run' | 'save',
): void {
  if (errors.isEmpty) {
    group(`${LABEL} validation (${source}) — no errors`, () => {
      // eslint-disable-next-line no-console
      console.log('API:', '/search-api/validate', '→ status ok');
    });
    return;
  }

  const rows = [
    ...Object.entries(errors.byFieldKey).flatMap(([fieldKey, list]) =>
      list.map((error) => ({
        backend_field: error.field,
        shown_on: fieldKey,
        code: error.code ?? '',
        message: error.message,
        allowed: error.allowed ? JSON.stringify(error.allowed) : '',
      })),
    ),
    ...errors.formLevel.map((error) => ({
      backend_field: error.field ?? '(none)',
      shown_on: 'FORM-LEVEL (no matching field — possible schema drift)',
      code: error.code ?? '',
      message: error.message,
      allowed: error.allowed ? JSON.stringify(error.allowed) : '',
    })),
  ];

  group(`${LABEL} validation (${source}) — ${rows.length} error(s) from the backend`, () => {
    /* eslint-disable no-console */
    console.log('Messages are the backend’s own wording, rendered verbatim.');
    console.table(rows);
    /* eslint-enable no-console */
  });
}

/** Every leaf path in an object, e.g. `agent_config.llm.llm_model`. */
function leafPaths(value: unknown, prefix = ''): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return prefix ? [prefix] : [];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    leafPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

/**
 * The create/update response — endpoint, version, and what the backend actually kept.
 *
 * When the sent payload is supplied, every value that did NOT come back in
 * `resolved_config` is reported. That matters because **a save can succeed while the
 * backend silently discards part of the payload**: the user sees "created", reopens
 * the form, and their setting is gone with nothing having reported an error.
 *
 * A path listed here is not automatically a bug — the backend canonicalises aliases,
 * so a value may legitimately be stored under a different key. It is a starting
 * point for "why did my setting not stick?".
 */
export function traceSaveResult(
  action: 'create' | 'update',
  raw: unknown,
  sentPayload?: Record<string, unknown>,
): void {
  const response = (raw ?? {}) as Record<string, unknown>;
  const resolved = response.resolved_config;

  group(`${LABEL} ${action} succeeded — ${String(response.name ?? '')}`, () => {
    /* eslint-disable no-console */
    console.log('status:', response.status);
    console.log('endpoint:', response.endpoint);
    console.log('version_number:', response.version_number);

    if (sentPayload && resolved && typeof resolved === 'object') {
      const dropped = leafPaths(sentPayload).filter(
        (path) => getAtPath(resolved, path) === undefined,
      );
      if (dropped.length > 0) {
        console.warn(
          'sent but NOT reflected in resolved_config — these may not have been persisted:',
          dropped,
        );
      } else {
        console.log('every value sent is reflected in resolved_config.');
      }
    }

    console.log('RESOLVED CONFIG (what the backend actually stored):', resolved);
    console.log('RAW RESPONSE:', response);
    /* eslint-enable no-console */
  });
}
