/**
 * Unit tests — guardrail search outcomes (GRD-30..36).
 * Run: npm run test:guardrails
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  GUARDRAIL_MESSAGES,
  guardrailOutcomeText,
  readGuardrailOutcome,
} from "./guardrailResponse";

const invalid = {
  status: "guardrail_policy_invalid",
  detail: "profile uses retired check 'toxicity'",
  enforcement_point: "search.input",
};
const down = {
  status: "guardrail_service_unavailable",
  detail: "guardrails service timed out",
  enforcement_point: "search.output",
};

describe("readGuardrailOutcome — GRD-35 shared helper", () => {
  it("GRD-30: HTTP 200 + status blocked → blocked", () => {
    assert.equal(readGuardrailOutcome(200, { status: "blocked" }).kind, "blocked");
  });

  it("GRD-31: HTTP 503 + guardrail_policy_invalid → policy_invalid with detail", () => {
    assert.deepEqual(readGuardrailOutcome(503, invalid), {
      kind: "policy_invalid",
      detail: invalid.detail,
      enforcementPoint: "search.input",
    });
  });

  it("GRD-32: HTTP 503 + guardrail_service_unavailable → service_unavailable", () => {
    assert.equal(readGuardrailOutcome(503, down).kind, "service_unavailable");
  });

  it("reads the Manage APIs proxy envelope ({status, data})", () => {
    assert.equal(readGuardrailOutcome(200, { status: 200, data: { status: "blocked" } }).kind, "blocked");
    assert.equal(readGuardrailOutcome(503, { status: 503, data: invalid }).kind, "policy_invalid");
  });

  it("reads a FastAPI HTTPException body ({detail: {...}})", () => {
    assert.equal(readGuardrailOutcome(503, { status: 503, data: { detail: down } }).kind, "service_unavailable");
  });

  it("reads the Chat BFF envelope ({data: {message, detail: upstream}})", () => {
    const body = { status: 503, data: { message: "x", detail: { detail: invalid } } };
    assert.equal(readGuardrailOutcome(503, body).kind, "policy_invalid");
  });

  it("does not treat 'blocked' on an error status as a guardrail block", () => {
    assert.equal(readGuardrailOutcome(500, { data: { status: "blocked" } }).kind, "none");
  });

  it("ordinary results and unrelated errors → none", () => {
    assert.equal(readGuardrailOutcome(200, { data: { status: "ok", results: [] } }).kind, "none");
    assert.equal(readGuardrailOutcome(200, { data: { status: "no_results" } }).kind, "none");
    assert.equal(readGuardrailOutcome(500, { message: "boom" }).kind, "none");
    assert.equal(readGuardrailOutcome(200, null).kind, "none");
    assert.equal(readGuardrailOutcome(200, "plain text").kind, "none");
  });

  it("GRD-36: ignores the removed guardrails.output.flagged key", () => {
    const body = { status: "ok", guardrails: { output: { flagged: true } } };
    assert.equal(readGuardrailOutcome(200, body).kind, "none");
  });
});

describe("GUARDRAIL_MESSAGES", () => {
  it("GRD-33: the three titles and descriptions are all different", () => {
    const titles = Object.values(GUARDRAIL_MESSAGES).map((m) => m.title);
    const descriptions = Object.values(GUARDRAIL_MESSAGES).map((m) => m.description);
    assert.equal(new Set(titles).size, 3);
    assert.equal(new Set(descriptions).size, 3);
  });

  it("uses the wording from the requirements", () => {
    assert.equal(GUARDRAIL_MESSAGES.blocked.title, "Blocked by a guardrail");
    assert.equal(GUARDRAIL_MESSAGES.policy_invalid.title, "This guardrail needs attention");
    assert.equal(GUARDRAIL_MESSAGES.service_unavailable.title, "Screening temporarily unavailable");
  });

  it("an outage message never says 'blocked'", () => {
    assert.doesNotMatch(GUARDRAIL_MESSAGES.service_unavailable.title, /block/i);
    assert.doesNotMatch(GUARDRAIL_MESSAGES.service_unavailable.description, /block/i);
  });
});

describe("guardrailOutcomeText", () => {
  const outcome = readGuardrailOutcome(503, invalid);

  it("GRD-34: admins see the backend detail", () => {
    assert.match(guardrailOutcomeText(outcome, true), /retired check 'toxicity'/);
  });

  it("GQ3: other users get the short message only", () => {
    assert.doesNotMatch(guardrailOutcomeText(outcome, false), /toxicity/);
    assert.match(guardrailOutcomeText(outcome, false), /needs attention/);
  });

  it("returns empty text for none", () => {
    assert.equal(guardrailOutcomeText({ kind: "none" }, true), "");
  });
});
