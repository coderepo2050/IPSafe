import type {
  CheckMode,
  GuardrailCheck,
  GuardrailPolicy,
  CatalogEngine,
  GuardrailCatalog,
  SchemaField,
  PiiOperator,
  CheckType,
} from "./types";

/**
 * Returns the backend-provided catalog engines, sorted by display_order.
 * Headless: never substitutes static/bundled data. Returns [] when unavailable.
 */
export function mergeCatalog(server: GuardrailCatalog | null): CatalogEngine[] {
  if (!server?.enabled || !Array.isArray(server.engines)) {
    return [];
  }
  return [...server.engines].sort(
    (a, b) => (a.display_order ?? 999) - (b.display_order ?? 999),
  );
}

/**
 * Groups the engines from the catalog by their `group` field, following
 * the `groups` ordering array if provided by the backend.
 */
export function groupEngines(
  catalog: GuardrailCatalog | null,
): { label: string; engines: CatalogEngine[] }[] {
  const engines = mergeCatalog(catalog);
  if (engines.length === 0) return [];

  const orderMap = new Map<string, number>();
  (catalog?.groups ?? []).forEach((g, i) => orderMap.set(g, i));

  const byGroup = new Map<string, CatalogEngine[]>();
  for (const e of engines) {
    const g = e.group || "Other";
    if (!byGroup.has(g)) byGroup.set(g, []);
    byGroup.get(g)!.push(e);
  }

  return Array.from(byGroup.entries())
    .sort(([a], [b]) => {
      const oa = orderMap.has(a) ? orderMap.get(a)! : 999;
      const ob = orderMap.has(b) ? orderMap.get(b)! : 999;
      return oa - ob;
    })
    .map(([label, engines]) => ({ label, engines }));
}

/**
 * Creates a minimal blank check from a catalog engine.
 * Uses the engine's field defaults to seed config — no hardcoded per-type logic.
 */
export function defaultCheckFromEngine(engine: CatalogEngine): GuardrailCheck {
  const mode: CheckMode = engine.modes[0] || "block";
  const config: Record<string, unknown> = {};
  for (const field of engine.fields || []) {
    if (field.default !== undefined) {
      config[field.name] = field.default;
    }
  }
  return {
    check_type: engine.check_type,
    direction: engine.recommended_directions?.[0] || "input",
    mode,
    config,
  };
}

export function defaultPolicy(): GuardrailPolicy {
  return {
    name: "",
    description: "",
    config: {
      timeout_ms: 5000,
      checks: [],
    },
  };
}

/**
 * The body sent on save (and shown in the JSON preview). Builds `config` from
 * the known keys only, so legacy `fail_mode` / `fail_open_on_timeout` read from
 * an old policy are never sent back.
 */
export function toSavePayload(policy: GuardrailPolicy): GuardrailPolicy {
  return {
    name: (policy.name ?? "").trim(),
    description: policy.description?.trim(),
    config: {
      timeout_ms: policy.config.timeout_ms,
      checks: policy.config.checks.map((c) => ({
        check_type: c.check_type,
        direction: c.direction,
        mode: c.mode,
        config: c.config,
      })),
    },
  };
}

// ---------------------------------------------------------------------------
// Legacy policies (saved before the 2026-09-10 scope reduction)
// ---------------------------------------------------------------------------

/**
 * Why a saved check can't be saved again as-is:
 *  - `retired`: its check type is no longer offered by the catalog;
 *  - `mode`: its mode (typically the removed "flag") isn't one the check offers.
 */
export type LegacyIssue =
  | { kind: "retired"; checkType: string }
  | { kind: "mode"; mode: string; allowed: CheckMode[] };

/**
 * Find checks that need the user's attention before Save. Warn, don't auto-fix:
 * silently turning "flag" into redact/block would change what the policy does.
 *
 * Returns {} while the catalog is unavailable, so an outage never paints every
 * check as retired.
 */
export function findLegacyIssues(
  checks: GuardrailCheck[],
  engines: CatalogEngine[],
): Record<number, LegacyIssue> {
  if (engines.length === 0) return {};
  const byType = new Map(engines.map((e) => [e.check_type, e]));
  const issues: Record<number, LegacyIssue> = {};
  checks.forEach((check, i) => {
    const engine = byType.get(check.check_type);
    if (!engine) {
      issues[i] = { kind: "retired", checkType: check.check_type };
    } else if (!(engine.modes || []).includes(check.mode)) {
      issues[i] = { kind: "mode", mode: String(check.mode ?? ""), allowed: engine.modes || [] };
    }
  });
  return issues;
}

/**
 * A policy as read from `GET /guardrails/getconfig`, in the page's shape. The
 * backend may answer `{name, config: {...}}` or the bare config; legacy
 * `fail_mode` / `fail_open_on_timeout` are dropped here.
 */
export function normalizeLoadedPolicy(raw: unknown, fallbackName: string): GuardrailPolicy {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const cfg = (r.config && typeof r.config === "object" ? r.config : r) as Record<string, any>;
  return {
    name: typeof r.name === "string" && r.name ? r.name : fallbackName,
    description: typeof r.description === "string" ? r.description : "",
    config: {
      timeout_ms: typeof cfg.timeout_ms === "number" ? cfg.timeout_ms : defaultPolicy().config.timeout_ms,
      checks: Array.isArray(cfg.checks) ? cfg.checks : [],
    },
  };
}

// ---------------------------------------------------------------------------
// Policies list + Test Policy
// ---------------------------------------------------------------------------

/**
 * Stat-card counts. A check set to "both" screens requests *and* responses, so
 * it counts once in each (it used to count in neither, showing "Input Checks 0").
 */
export function policyStats(policies: (GuardrailPolicy | undefined)[]): {
  total: number;
  inputChecks: number;
  outputChecks: number;
} {
  let inputChecks = 0;
  let outputChecks = 0;
  for (const p of policies) {
    for (const c of p?.config?.checks || []) {
      if (c.direction === "input" || c.direction === "both") inputChecks++;
      if (c.direction === "output" || c.direction === "both") outputChecks++;
    }
  }
  return { total: policies.length, inputChecks, outputChecks };
}

/** Distinct directions a policy screens, in a stable order. */
export function policyDirections(policy?: GuardrailPolicy): ("input" | "output")[] {
  const set = new Set<"input" | "output">();
  for (const c of policy?.config?.checks || []) {
    if (c.direction === "input" || c.direction === "both") set.add("input");
    if (c.direction === "output" || c.direction === "both") set.add("output");
  }
  return (["input", "output"] as const).filter((d) => set.has(d));
}

export type OverallVerdict = "blocked" | "redacted" | "allowed";

/**
 * Test Policy headline (GRD-21): Blocked > Redacted > Allowed. There is no
 * "flagged" outcome any more (GRD-20).
 */
export function rollupVerdict(
  results: { verdict?: string; redacted?: unknown }[] | null | undefined,
): OverallVerdict {
  if (!results || results.length === 0) return "allowed";
  if (results.some((r) => r.verdict === "blocked")) return "blocked";
  if (results.some((r) => r.verdict === "redacted" || Boolean(r.redacted))) return "redacted";
  return "allowed";
}

/**
 * `POST /guardrails/test` takes `policy` as the profile config
 * (`{timeout_ms, checks}`). The page holds the full profile (`{name, config}`),
 * so the config keys are lifted to the top — sending only the wrapper would
 * test an empty check list. `config` is kept too so a backend that still reads
 * the wrapper works unchanged (extra keys are ignored either way).
 */
export function toTestPolicy(policy: GuardrailPolicy): Record<string, unknown> {
  const saved = toSavePayload(policy);
  return {
    name: saved.name,
    timeout_ms: saved.config.timeout_ms,
    checks: saved.config.checks,
    config: saved.config,
  };
}

/** `checks[2].config.entites` → 2. Null when the error isn't about one check. */
export function checkIndexFromField(field: string | null | undefined): number | null {
  const m = /(?:^|\.)checks\[(\d+)\]/.exec(field ?? "");
  return m ? Number(m[1]) : null;
}

export function parseList(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value.filter((v) => typeof v === "string" && v.trim() !== "");
  if (typeof value !== "string") return [];
  return value
    .split(/[,\n]+/)
    .map((v) => v.trim())
    .filter(Boolean);
}

export function renderList(value: string[] | string | undefined): string {
  if (Array.isArray(value)) return value.join("\n");
  if (typeof value === "string") return value;
  return "";
}

// ---------------------------------------------------------------------------
// structured_output: SchemaField rows ↔ JSON Schema (Change 4)
// ---------------------------------------------------------------------------

export function fieldsToSchema(fields: SchemaField[]): Record<string, unknown> {
  const properties: Record<string, { type: string }> = {};
  const required: string[] = [];
  for (const f of fields) {
    const name = (f.name || "").trim();
    if (!name) continue;
    properties[name] = { type: f.type };
    if (f.required) required.push(name);
  }
  const schema: Record<string, unknown> = { type: "object", properties };
  if (required.length) schema.required = required;
  return schema;
}

export function schemaToFields(schema: unknown): SchemaField[] {
  if (!schema || typeof schema !== "object") return [];
  const s = schema as Record<string, any>;
  const props = s.properties && typeof s.properties === "object" ? s.properties : {};
  const required: string[] = Array.isArray(s.required) ? s.required : [];
  return Object.entries(props).map(([name, def]: [string, any]) => ({
    name,
    type: (def?.type as SchemaField["type"]) || "string",
    required: required.includes(name),
  }));
}

// ---------------------------------------------------------------------------
// pii: PiiOperator rows ↔ presidio operators object (Change 5)
// ---------------------------------------------------------------------------

export function operatorsToPresidio(
  operators: PiiOperator[],
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const op of operators) {
    const entity = (op.entity || "").trim();
    if (!entity || !op.type) continue;
    const params: Record<string, unknown> = { type: op.type };
    if (op.type === "mask") {
      params.masking_char = op.masking_char ?? "*";
      params.chars_to_mask = op.chars_to_mask ?? 12;
      params.from_end = Boolean(op.from_end);
    } else if (op.type === "replace") {
      params.new_value = op.new_value ?? "";
    }
    out[entity] = params;
  }
  return out;
}

export function presidioToOperators(obj: unknown): PiiOperator[] {
  if (!obj || typeof obj !== "object") return [];
  return Object.entries(obj as Record<string, any>).map(([entity, params]) => {
    const p = params || {};
    return {
      entity,
      type: (p.type as PiiOperator["type"]) || "redact",
      masking_char: p.masking_char,
      chars_to_mask: p.chars_to_mask,
      from_end: p.from_end,
      new_value: p.new_value,
    };
  });
}

// Re-export CheckType so callers that used to import from here still compile
export type { CheckType };
