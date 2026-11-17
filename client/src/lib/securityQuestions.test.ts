/**
 * Unit tests — first-login security-questions checks (password-reset-security-questions).
 * Messages mirror the backend 400s verified live on 2026-10-07.
 * Run: npm run test:handover
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MIN_ANSWER_LENGTH, describeSetupProblem } from "./securityQuestions";

describe("HO-1: security-question setup checks", () => {
  it("passes two different questions with real answers", () => {
    assert.equal(describeSetupProblem("2", "4", "Chennai", "Acme Corp"), null);
  });

  it("requires both questions to be chosen", () => {
    assert.equal(describeSetupProblem("", "4", "Chennai", "Acme"), "Choose two security questions.");
    assert.equal(describeSetupProblem("2", "", "Chennai", "Acme"), "Choose two security questions.");
  });

  it("rejects the same question twice (backend: 'Choose two different security questions')", () => {
    assert.equal(describeSetupProblem("1", "1", "abc", "xyz"), "Choose two different security questions.");
  });

  it("measures answer length after trimming (backend: ' a ' is too short)", () => {
    assert.equal(MIN_ANSWER_LENGTH, 2);
    assert.equal(
      describeSetupProblem("1", "2", " a ", "xyz"),
      "Each answer must be at least 2 characters.",
    );
    assert.equal(describeSetupProblem("1", "2", "ab", "  "), "Each answer must be at least 2 characters.");
  });

  it("accepts a 2-character answer surrounded by spaces", () => {
    assert.equal(describeSetupProblem("1", "2", "  ab  ", "xy"), null);
  });
});
