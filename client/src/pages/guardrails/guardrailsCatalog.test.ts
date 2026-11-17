/**
 * Unit tests — policy editor / list / test helpers (GRD-10..21, GRD-50..51).
 * Run: npm run test:guardrails
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as catalog from "./guardrailsCatalog";
import {
  checkIndexFromField,
  defaultPolicy,
  findLegacyIssues,
  normalizeLoadedPolicy,
  policyDirections,
  policyStats,
  rollupVerdict,
  toSavePayload,
  toTestPolicy,
} from "./guardrailsCatalog";
import { CHECK_META } from "./checkMeta";
import { MAX_TIMEOUT_MS, validateCheck, validatePolicy } from "./guardrailsValidation";
import type { CatalogEngine, GuardrailCheck, GuardrailPolicy } from "./types";

const engines: CatalogEngine[] = [
  { check_type: "pii", modes: ["redact", "block"] },
  { check_type: "denylist", modes: ["redact", "block"] },
];
const check = (over: Partial<GuardrailCheck> & Record<string, unknown>): GuardrailCheck =>
  ({ check_type: "pii", direction: "input", mode: "redact", config: {}, ...over }) as GuardrailCheck;

describe("fail-closed policy shape (GRD-10..12, GRD-51)", () => {
  it("a new policy has no outage fields", () => {
    assert.deepEqual(Object.keys(defaultPolicy().config).sort(), ["checks", "timeout_ms"]);
  });

  it("GRD-11: save payload never sends fail_mode / fail_open_on_timeout", () => {
    const legacy = {
      name: "  p1  ",
      description: " d ",
      config: { fail_mode: "open", fail_open_on_timeout: true, timeout_ms: 4000, checks: [check({})] },
    } as unknown as GuardrailPolicy;
    const body = toSavePayload(legacy);
    assert.deepEqual(Object.keys(body.config).sort(), ["checks", "timeout_ms"]);
    assert.equal(body.name, "p1");
    assert.equal(body.description, "d");
  });

  it("strips unknown keys from each check", () => {
    const body = toSavePayload({ name: "p", config: { timeout_ms: 1, checks: [check({ extra: 1 })] } });
    assert.deepEqual(Object.keys(body.config.checks[0]).sort(), ["check_type", "config", "direction", "mode"]);
  });

  it("GRD-51: deriveFailMode is gone", () => {
    assert.equal((catalog as Record<string, unknown>).deriveFailMode, undefined);
    assert.equal((catalog as Record<string, unknown>).normalizePolicyForSave, undefined);
  });

  it("normalizeLoadedPolicy accepts wrapped and bare configs and drops legacy keys", () => {
    const wrapped = normalizeLoadedPolicy(
      { name: "a", description: "x", config: { fail_mode: "open", timeout_ms: 3000, checks: [check({})] } },
      "fallback",
    );
    assert.equal(wrapped.name, "a");
    assert.equal(wrapped.config.timeout_ms, 3000);
    assert.equal(wrapped.config.checks.length, 1);
    assert.equal("fail_mode" in wrapped.config, false);

    const bare = normalizeLoadedPolicy({ timeout_ms: 2000, checks: [] }, "fallback");
    assert.equal(bare.name, "fallback");
    assert.equal(bare.config.timeout_ms, 2000);

    const empty = normalizeLoadedPolicy(null, "n");
    assert.equal(empty.config.timeout_ms, 5000);
    assert.deepEqual(empty.config.checks, []);
  });
});

describe("legacy policies (GRD-15..17)", () => {
  it("GRD-15: a check saved in flag mode needs a new mode", () => {
    const issues = findLegacyIssues([check({ mode: "flag" as never })], engines);
    assert.deepEqual(issues[0], { kind: "mode", mode: "flag", allowed: ["redact", "block"] });
  });

  it("GRD-16: a retired check type is reported as retired", () => {
    const issues = findLegacyIssues([check({ check_type: "toxicity", mode: "block" })], engines);
    assert.deepEqual(issues[0], { kind: "retired", checkType: "toxicity" });
  });

  it("valid checks have no issue; the index matches the check position", () => {
    const issues = findLegacyIssues(
      [check({}), check({ check_type: "prompt_injection" }), check({ mode: "flag" as never })],
      engines,
    );
    assert.deepEqual(Object.keys(issues), ["1", "2"]);
  });

  it("no false alarms while the catalog is unavailable", () => {
    assert.deepEqual(findLegacyIssues([check({ check_type: "toxicity" })], []), {});
  });
});

describe("400 error placement (GRD-14)", () => {
  it("reads the check index from the field path", () => {
    assert.equal(checkIndexFromField("checks[2].check_type"), 2);
    assert.equal(checkIndexFromField("checks[0].config.entites"), 0);
    assert.equal(checkIndexFromField("config.checks[11].mode"), 11);
  });

  it("returns null for policy-level fields", () => {
    assert.equal(checkIndexFromField("name"), null);
    assert.equal(checkIndexFromField(null), null);
    assert.equal(checkIndexFromField("mychecks[1]"), null);
  });
});

describe("Test Policy (GRD-20/21)", () => {
  it("headline: Blocked > Redacted > Allowed", () => {
    assert.equal(rollupVerdict([{ verdict: "redacted" }, { verdict: "blocked" }]), "blocked");
    assert.equal(rollupVerdict([{ verdict: "allowed" }, { verdict: "redacted" }]), "redacted");
    assert.equal(rollupVerdict([{ verdict: "allowed", redacted: "x [REDACTED]" }]), "redacted");
    assert.equal(rollupVerdict([{ verdict: "allowed" }]), "allowed");
    assert.equal(rollupVerdict([]), "allowed");
    assert.equal(rollupVerdict(null), "allowed");
  });

  it("GRD-20: never answers 'flagged'", () => {
    assert.equal(rollupVerdict([{ verdict: "flagged" }]), "allowed");
  });

  it("the test payload carries checks at the top level (and keeps config)", () => {
    const p: GuardrailPolicy = { name: "p", config: { timeout_ms: 1000, checks: [check({})] } };
    const body = toTestPolicy(p) as Record<string, any>;
    assert.equal(body.timeout_ms, 1000);
    assert.equal(body.checks.length, 1);
    assert.equal(body.config.checks.length, 1);
    assert.equal("fail_mode" in body, false);
  });
});

describe("Policies list stats", () => {
  const p: GuardrailPolicy = {
    name: "p",
    config: {
      timeout_ms: 1,
      checks: [check({ direction: "input" }), check({ direction: "output" }), check({ direction: "both" })],
    },
  };

  it("a 'both' check counts as a request check and a response check", () => {
    assert.deepEqual(policyStats([p, undefined]), { total: 2, inputChecks: 2, outputChecks: 2 });
  });

  it("directions are listed once, request first", () => {
    assert.deepEqual(policyDirections(p), ["input", "output"]);
    assert.deepEqual(policyDirections({ name: "x", config: { timeout_ms: 1, checks: [check({ direction: "both" })] } }), [
      "input",
      "output",
    ]);
    assert.deepEqual(policyDirections(undefined), []);
  });
});

describe("clean-up (GRD-50) and validation", () => {
  it("retired checks are gone from CHECK_META; the 5 V1 checks remain", () => {
    for (const retired of ["prompt_injection", "toxicity", "jailbreak_selfcheck", "topic_control"]) {
      assert.equal(retired in CHECK_META, false, retired);
    }
    for (const v1 of ["allowlist", "denylist", "pii", "secrets", "structured_output"]) {
      assert.equal(v1 in CHECK_META, true, v1);
    }
  });

  it("retired check types have no validation rules any more", () => {
    assert.deepEqual(validateCheck(check({ check_type: "topic_control" })), {});
  });

  it("timeout limit matches the backend (60000 ms)", () => {
    const policy = (t: number): GuardrailPolicy => ({ name: "ok-name", config: { timeout_ms: t, checks: [check({})] } });
    assert.equal(MAX_TIMEOUT_MS, 60000);
    assert.equal(validatePolicy(policy(60000), new Set(), false).timeout, undefined);
    assert.match(validatePolicy(policy(60001), new Set(), false).timeout ?? "", /60000/);
    assert.ok(validatePolicy(policy(0), new Set(), false).timeout);
  });
});
