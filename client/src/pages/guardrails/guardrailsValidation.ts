import type { GuardrailCheck, GuardrailPolicy } from "./types";

export interface CheckErrors {
  /** keyed by field name; `_` is a check-level (non-field) error */
  [field: string]: string;
}

export interface PolicyValidation {
  ok: boolean;
  name?: string;
  timeout?: string;
  checksGeneral?: string;
  /** per-check errors, keyed by check index */
  checks: Record<number, CheckErrors>;
  /** flat list for a summary banner */
  summary: string[];
}

export function isValidRegex(pattern: string): boolean {
  if (!pattern.trim()) return false;
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

/** Backend limit (GuardrailPolicy.timeout_ms, OpenAPI maximum). */
export const MAX_TIMEOUT_MS = 60000;

const NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9 _.-]*$/;

/** Validate a single check's config. Returns field→message map (empty if valid). */
export function validateCheck(check: GuardrailCheck): CheckErrors {
  const errors: CheckErrors = {};
  const cfg = check.config || {};
  const list = (k: string): string[] => (Array.isArray(cfg[k]) ? (cfg[k] as string[]) : []);
  const badRegex = (k: string) => list(k).filter((p) => !isValidRegex(p));

  switch (check.check_type) {
    case "pii": {
      const ops = Array.isArray(cfg.operators) ? (cfg.operators as any[]) : [];
      ops.forEach((op, i) => {
        if (!op?.entity?.trim()) errors[`operator_${i}`] = "Operator needs an entity (or DEFAULT).";
      });
      const thr = cfg.threshold;
      if (typeof thr === "number" && (thr < 0 || thr > 1)) errors.threshold = "Threshold must be 0–1.";
      break;
    }
    case "denylist": {
      if (list("terms").length === 0 && list("patterns").length === 0)
        errors._ = "Add at least one term or pattern.";
      if (badRegex("patterns").length) errors.patterns = "One or more patterns are not valid regex.";
      if (!(cfg.redaction_token as string)?.trim()) errors.redaction_token = "Redaction token is required.";
      break;
    }
    case "secrets": {
      if (badRegex("extra_patterns").length) errors.extra_patterns = "One or more patterns are not valid regex.";
      break;
    }
    case "allowlist": {
      if (list("allowed_terms").length === 0 && list("allowed_patterns").length === 0)
        errors._ = "Add at least one allowed term or pattern.";
      if (badRegex("allowed_patterns").length) errors.allowed_patterns = "One or more patterns are not valid regex.";
      break;
    }
    case "groundedness": {
      const thr = cfg.threshold;
      if (typeof thr !== "number" || thr < 0 || thr > 1) errors.threshold = "Threshold must be 0–1.";
      break;
    }
    case "structured_output": {
      const fields = Array.isArray(cfg.fields) ? (cfg.fields as any[]) : [];
      if (fields.length === 0) {
        errors._ = "Add at least one schema field.";
      } else {
        const names = new Set<string>();
        for (const f of fields) {
          const n = (f?.name || "").trim();
          if (!n) {
            errors.fields = "Every field needs a name.";
            break;
          }
          if (names.has(n)) {
            errors.fields = `Duplicate field name "${n}".`;
            break;
          }
          names.add(n);
        }
      }
      break;
    }
  }
  return errors;
}

/** Full policy validation for create/update/save. */
export function validatePolicy(
  policy: GuardrailPolicy,
  existingNames: Set<string>,
  isEditing: boolean,
): PolicyValidation {
  const result: PolicyValidation = { ok: true, checks: {}, summary: [] };
  const name = (policy.name ?? "").trim();

  if (!name) {
    result.name = "Policy name is required.";
  } else if (name.length < 2) {
    result.name = "Name must be at least 2 characters.";
  } else if (!NAME_RE.test(name)) {
    result.name = "Use letters, numbers, spaces, and . _ - only.";
  } else if (!isEditing && existingNames.has(name)) {
    result.name = `A policy named "${name}" already exists.`;
  }

  if (typeof policy.config.timeout_ms !== "number" || policy.config.timeout_ms <= 0) {
    result.timeout = "Timeout must be a number greater than 0.";
  } else if (policy.config.timeout_ms > MAX_TIMEOUT_MS) {
    result.timeout = `Timeout must be ${MAX_TIMEOUT_MS} ms or less.`;
  }

  if (!policy.config.checks || policy.config.checks.length === 0) {
    result.checksGeneral = "Add at least one check before saving.";
  } else {
    policy.config.checks.forEach((check, i) => {
      const errs = validateCheck(check);
      if (Object.keys(errs).length) result.checks[i] = errs;
    });
  }

  const summary: string[] = [];
  if (result.name) summary.push(result.name);
  if (result.timeout) summary.push(result.timeout);
  if (result.checksGeneral) summary.push(result.checksGeneral);
  for (const [i, errs] of Object.entries(result.checks)) {
    for (const msg of Object.values(errs)) summary.push(`Check #${Number(i) + 1}: ${msg}`);
  }
  result.summary = summary;
  result.ok = summary.length === 0;
  return result;
}
