/**
 * Unit tests — retrigger / recovery responses (retry-downstream-recovery).
 * Shapes captured live on 2026-10-07 (abhitest928_v1_d1, dry runs only).
 * Run: npm run test:handover
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { describeRetriggerError, sortByPipelineOrder } from "./retrigger";

describe("HO-2: retrigger error messages", () => {
  it("409 detail object → its message and reason, never '[object Object]'", () => {
    const body = {
      detail: {
        reason: "nothing_to_recover",
        message: "Document '2d3a…' at step 'ingest_step_1' is 'completed' — only failed or quarantined documents can be retriggered.",
      },
    };
    const out = describeRetriggerError(body, 409);
    assert.equal(out.reason, "nothing_to_recover");
    assert.match(out.message, /only failed or quarantined/);
    assert.ok(!out.message.includes("[object Object]"));
  });

  it("422 validation list → joined messages (e.g. the missing run_id)", () => {
    const body = { detail: [{ type: "missing", loc: ["body", "run_id"], msg: "Field required" }] };
    assert.deepEqual(describeRetriggerError(body, 422), { message: "Field required" });
  });

  it("string detail and message fallbacks", () => {
    assert.deepEqual(describeRetriggerError({ detail: "No deployment found" }, 404), { message: "No deployment found" });
    assert.deepEqual(describeRetriggerError({ message: "Backend unavailable" }, 503), { message: "Backend unavailable" });
    assert.deepEqual(describeRetriggerError({}, 500), { message: "Request failed (500)" });
    assert.deepEqual(describeRetriggerError(null, 502), { message: "Request failed (502)" });
  });
});

describe("HO-3: affected steps in pipeline order", () => {
  const pipeline = ["ingest_step_1", "parser_step_1", "textprocessing_step_1", "chunking_step_1", "vectorize_step_1", "export_step_1"];

  it("puts the backend's alphabetical affected_steps back into pipeline order", () => {
    const fromBackend = ["chunking_step_1", "export_step_1", "parser_step_1", "textprocessing_step_1", "vectorize_step_1"];
    assert.deepEqual(sortByPipelineOrder(fromBackend, pipeline), [
      "parser_step_1",
      "textprocessing_step_1",
      "chunking_step_1",
      "vectorize_step_1",
      "export_step_1",
    ]);
  });

  it("keeps unknown steps at the end and does not mutate the input", () => {
    const input = ["kg_export_step", "parser_step_1"];
    assert.deepEqual(sortByPipelineOrder(input, pipeline), ["parser_step_1", "kg_export_step"]);
    assert.deepEqual(input, ["kg_export_step", "parser_step_1"]);
  });
});
